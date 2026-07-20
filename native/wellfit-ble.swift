import CoreBluetooth
import Foundation

private let fitnessMachineService = CBUUID(string: "1826")
private let treadmillDataCharacteristic = CBUUID(string: "2ACD")
private let trainingStatusCharacteristic = CBUUID(string: "2AD3")
private let controlPointCharacteristic = CBUUID(string: "2AD9")

private enum Operation {
    case status
    case start(Double)
    case speed(Double)
    case pause
    case stop
}

private struct Result: Encodable {
    let success: Bool
    var connected: Bool?
    var speedKmh: Double?
    var distanceKm: Double?
    var calories: Double?
    var elapsedSeconds: Double?
    var trainingStatus: Int?
    var error: String?
}

private struct PendingWrite {
    let data: Data
    let delayAfter: TimeInterval
}

private func log(_ message: String) {
    guard let data = (message + "\n").data(using: .utf8) else { return }
    FileHandle.standardError.write(data)
}

private func parseOperation() throws -> Operation {
    let arguments = Array(CommandLine.arguments.dropFirst())
    guard let command = arguments.first else {
        throw NSError(domain: "WELLFIT", code: 2, userInfo: [NSLocalizedDescriptionKey: "Missing command"])
    }

    switch command {
    case "status":
        return .status
    case "pause":
        return .pause
    case "stop":
        return .stop
    case "start", "speed":
        guard arguments.count == 2, let speed = Double(arguments[1]), speed > 0, speed <= 6.11 else {
            throw NSError(
                domain: "WELLFIT",
                code: 2,
                userInfo: [NSLocalizedDescriptionKey: "Speed must be between 0 and 6.11 km/h"]
            )
        }
        return command == "start" ? .start(speed) : .speed(speed)
    default:
        throw NSError(domain: "WELLFIT", code: 2, userInfo: [NSLocalizedDescriptionKey: "Unknown command: \(command)"])
    }
}

private func speedCommand(_ speedKmh: Double) -> Data {
    let raw = UInt16((speedKmh * 100).rounded())
    return Data([0x02, UInt8(raw & 0xFF), UInt8(raw >> 8)])
}

private final class WellfitController: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    private let operation: Operation
    private var central: CBCentralManager!
    private var peripheral: CBPeripheral?
    private var controlPoint: CBCharacteristic?
    private var treadmillData: CBCharacteristic?
    private var trainingStatus: CBCharacteristic?
    private var writes: [PendingWrite] = []
    private var expectedFinalOpcode: UInt8?
    private var result = Result(success: true, connected: nil)
    private var completed = false
    private var statusFallback: DispatchWorkItem?

    init(operation: Operation) {
        self.operation = operation
        super.init()
        central = CBCentralManager(delegate: self, queue: .main)
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in
            self?.fail("Timed out while connecting to WELLFIT TM Linker")
        }
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        switch central.state {
        case .poweredOn:
            central.scanForPeripherals(withServices: [fitnessMachineService])
        case .unauthorized:
            fail("Bluetooth permission is not enabled for Raycast")
        case .poweredOff:
            fail("Bluetooth is turned off")
        case .unsupported:
            fail("Bluetooth Low Energy is unavailable")
        case .resetting, .unknown:
            break
        @unknown default:
            fail("Unexpected Bluetooth state")
        }
    }

    func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi RSSI: NSNumber
    ) {
        guard peripheral.name?.uppercased().hasPrefix("WELLFIT TM") == true else { return }
        self.peripheral = peripheral
        central.stopScan()
        central.connect(peripheral)
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        result.connected = true
        peripheral.delegate = self
        peripheral.discoverServices([fitnessMachineService])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        fail(error?.localizedDescription ?? "Could not connect to the walking pad")
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        guard !completed else { return }
        fail(error?.localizedDescription ?? "The walking pad disconnected")
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        if let error {
            fail("Service discovery failed: \(error.localizedDescription)")
            return
        }
        guard let service = peripheral.services?.first(where: { $0.uuid == fitnessMachineService }) else {
            fail("Fitness Machine Service was not found")
            return
        }
        peripheral.discoverCharacteristics(
            [treadmillDataCharacteristic, trainingStatusCharacteristic, controlPointCharacteristic],
            for: service
        )
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        if let error {
            fail("Characteristic discovery failed: \(error.localizedDescription)")
            return
        }

        for characteristic in service.characteristics ?? [] {
            switch characteristic.uuid {
            case treadmillDataCharacteristic:
                treadmillData = characteristic
            case trainingStatusCharacteristic:
                trainingStatus = characteristic
            case controlPointCharacteristic:
                controlPoint = characteristic
            default:
                break
            }
        }

        switch operation {
        case .status:
            guard let treadmillData else {
                fail("Treadmill telemetry characteristic was not found")
                return
            }
            peripheral.setNotifyValue(true, for: treadmillData)
            if let trainingStatus {
                peripheral.readValue(for: trainingStatus)
            }
            let fallback = DispatchWorkItem { [weak self] in self?.finish() }
            statusFallback = fallback
            DispatchQueue.main.asyncAfter(deadline: .now() + 3, execute: fallback)
        case .start, .speed, .pause, .stop:
            guard let controlPoint else {
                fail("Fitness Machine Control Point was not found")
                return
            }
            peripheral.setNotifyValue(true, for: controlPoint)
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        if let error {
            fail("Could not enable \(characteristic.uuid.uuidString) updates: \(error.localizedDescription)")
            return
        }
        guard characteristic.uuid == controlPointCharacteristic, characteristic.isNotifying else { return }
        prepareControlWrites()
        sendNextWrite()
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        if let error {
            fail("Could not read \(characteristic.uuid.uuidString): \(error.localizedDescription)")
            return
        }
        guard let data = characteristic.value else { return }

        if characteristic.uuid == treadmillDataCharacteristic {
            parseTreadmillData(data)
            statusFallback?.cancel()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in self?.finish() }
        } else if characteristic.uuid == trainingStatusCharacteristic {
            if data.count >= 2 { result.trainingStatus = Int(data[1]) }
        } else if characteristic.uuid == controlPointCharacteristic {
            handleControlPointResponse(data)
        }
    }

    private func prepareControlWrites() {
        writes = [
            PendingWrite(data: Data([0x00]), delayAfter: 0.5),
            PendingWrite(data: Data([0x00]), delayAfter: 0.35),
        ]

        switch operation {
        case let .start(speed):
            writes.append(PendingWrite(data: Data([0x07]), delayAfter: 0.5))
            writes.append(PendingWrite(data: speedCommand(speed), delayAfter: 0))
            expectedFinalOpcode = 0x02
        case let .speed(speed):
            writes.append(PendingWrite(data: speedCommand(speed), delayAfter: 0))
            expectedFinalOpcode = 0x02
        case .pause:
            writes.append(PendingWrite(data: Data([0x08, 0x02]), delayAfter: 0))
            expectedFinalOpcode = 0x08
        case .stop:
            writes.append(PendingWrite(data: Data([0x08, 0x01]), delayAfter: 0))
            expectedFinalOpcode = 0x08
        case .status:
            break
        }
    }

    private func sendNextWrite() {
        guard let peripheral, let controlPoint else {
            fail("Walking pad connection is incomplete")
            return
        }
        guard !writes.isEmpty else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
                self?.fail("The walking pad did not acknowledge the command")
            }
            return
        }

        let write = writes.removeFirst()
        peripheral.writeValue(write.data, for: controlPoint, type: .withoutResponse)
        DispatchQueue.main.asyncAfter(deadline: .now() + write.delayAfter) { [weak self] in
            self?.sendNextWrite()
        }
    }

    private func handleControlPointResponse(_ data: Data) {
        guard data.count >= 3, data[0] == 0x80 else { return }
        let requestedOpcode = data[1]
        let resultCode = data[2]
        log(String(format: "FTMS response opcode=0x%02X result=0x%02X", requestedOpcode, resultCode))

        guard requestedOpcode == expectedFinalOpcode else { return }
        if resultCode == 0x01 {
            finish()
        } else {
            fail(String(format: "Walking pad rejected command 0x%02X with result 0x%02X", requestedOpcode, resultCode))
        }
    }

    private func parseTreadmillData(_ data: Data) {
        guard data.count >= 2 else { return }
        let flags = UInt16(data[0]) | (UInt16(data[1]) << 8)
        var index = 2

        func has(_ count: Int) -> Bool { index + count <= data.count }
        func uint16() -> UInt16 {
            defer { index += 2 }
            return UInt16(data[index]) | (UInt16(data[index + 1]) << 8)
        }
        func uint24() -> UInt32 {
            defer { index += 3 }
            return UInt32(data[index]) | (UInt32(data[index + 1]) << 8) | (UInt32(data[index + 2]) << 16)
        }
        func skip(_ count: Int) { index += count }

        if flags & 0x0001 == 0, has(2) { result.speedKmh = Double(uint16()) / 100 }
        if flags & 0x0002 != 0, has(2) { skip(2) }
        if flags & 0x0004 != 0, has(3) { result.distanceKm = Double(uint24()) / 1000 }
        if flags & 0x0008 != 0, has(4) { skip(4) }
        if flags & 0x0010 != 0, has(4) { skip(4) }
        if flags & 0x0020 != 0, has(1) { skip(1) }
        if flags & 0x0040 != 0, has(1) { skip(1) }
        if flags & 0x0080 != 0, has(5) {
            result.calories = Double(uint16())
            skip(3)
        }
        if flags & 0x0100 != 0, has(1) { skip(1) }
        if flags & 0x0200 != 0, has(1) { skip(1) }
        if flags & 0x0400 != 0, has(2) { result.elapsedSeconds = Double(uint16()) }
    }

    private func finish() {
        guard !completed else { return }
        completed = true
        output(result)
    }

    private func fail(_ message: String) {
        guard !completed else { return }
        completed = true
        result = Result(success: false, connected: result.connected, error: message)
        output(result, exitCode: EXIT_FAILURE)
    }

    private func output(_ result: Result, exitCode: Int32 = EXIT_SUCCESS) {
        do {
            let encoder = JSONEncoder()
            encoder.outputFormatting = [.sortedKeys]
            let data = try encoder.encode(result)
            FileHandle.standardOutput.write(data)
            FileHandle.standardOutput.write(Data([0x0A]))
        } catch {
            log("Could not encode result: \(error.localizedDescription)")
        }
        exit(exitCode)
    }
}

do {
    let operation = try parseOperation()
    let controller = WellfitController(operation: operation)
    withExtendedLifetime(controller) {
        RunLoop.main.run()
    }
} catch {
    let result = Result(success: false, connected: nil, error: error.localizedDescription)
    let encoder = JSONEncoder()
    if let data = try? encoder.encode(result) {
        FileHandle.standardOutput.write(data)
        FileHandle.standardOutput.write(Data([0x0A]))
    }
    exit(EXIT_FAILURE)
}
