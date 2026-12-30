import CoreBluetooth
import ExpoModulesCore

// The same numbers as in NearbyModule.kt.
private let service = CBUUID(string: "7d1c5a52-3f0e-4b7e-9a5c-57e1550c1c1e")
private let characteristic = CBUUID(string: "7d1c5a53-3f0e-4b7e-9a5c-57e1550c1c1e")

public class NearbyModule: Module {
  private lazy var host = Host()
  private lazy var guest = Guest { [weak self] code in self?.sendEvent("found", ["code": code]) }

  public func definition() -> ModuleDefinition {
    Name("Nearby")
    Events("found")
    Function("advertise") { (code: String?) in
      DispatchQueue.main.async { self.host.show(code) }
    }
    Function("scan") { (on: Bool) in
      DispatchQueue.main.async { self.guest.look(on) }
    }
    OnDestroy {
      DispatchQueue.main.async {
        self.host.show(nil)
        self.guest.look(false)
      }
    }
  }
}

/// Shows that a Circle is here. With the screen locked only other iPhones see it: iOS hides the mark from Android.
private final class Host: NSObject, CBPeripheralManagerDelegate {
  private var manager: CBPeripheralManager?
  private var code: String?

  func show(_ next: String?) {
    code = next
    guard next != nil else {
      manager?.stopAdvertising()
      manager?.removeAllServices()
      return
    }
    // Creating the manager is what makes iOS ask for the permission.
    if let manager { start(manager) } else { manager = CBPeripheralManager(delegate: self, queue: .main) }
  }

  func peripheralManagerDidUpdateState(_ manager: CBPeripheralManager) { start(manager) }

  private func start(_ manager: CBPeripheralManager) {
    guard manager.state == .poweredOn, let code else { return }
    manager.stopAdvertising()
    manager.removeAllServices()
    let value = CBMutableCharacteristic(type: characteristic, properties: .read, value: Data(code.utf8), permissions: .readable)
    let offer = CBMutableService(type: service, primary: true)
    offer.characteristics = [value]
    manager.add(offer)
    manager.startAdvertising([CBAdvertisementDataServiceUUIDsKey: [service]])
  }
}

/// Looks for a Circle while the app is open.
private final class Guest: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
  private let found: (String) -> Void
  private var manager: CBCentralManager?
  private var on = false
  private var asked: [UUID: (peripheral: CBPeripheral, at: Date)] = [:]

  init(found: @escaping (String) -> Void) { self.found = found }

  func look(_ next: Bool) {
    on = next
    guard next else {
      if manager?.state == .poweredOn { manager?.stopScan() }
      asked.values.forEach { manager?.cancelPeripheralConnection($0.peripheral) }
      asked = [:]
      return
    }
    if let manager { centralManagerDidUpdateState(manager) } else { manager = CBCentralManager(delegate: self, queue: .main) }
  }

  func centralManagerDidUpdateState(_ manager: CBCentralManager) {
    if on, manager.state == .poweredOn {
      manager.scanForPeripherals(withServices: [service], options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
    }
  }

  func centralManager(_ manager: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber) {
    // Asks the same phone again after half a minute: it may have begun another Circle.
    if let last = asked[peripheral.identifier], Date().timeIntervalSince(last.at) < 30 { return }
    asked[peripheral.identifier] = (peripheral, Date())
    peripheral.delegate = self
    manager.connect(peripheral)
  }

  func centralManager(_ manager: CBCentralManager, didConnect peripheral: CBPeripheral) { peripheral.discoverServices([service]) }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    guard let offer = peripheral.services?.first(where: { $0.uuid == service }) else { return leave(peripheral) }
    peripheral.discoverCharacteristics([characteristic], for: offer)
  }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    guard let value = service.characteristics?.first(where: { $0.uuid == characteristic }) else { return leave(peripheral) }
    peripheral.readValue(for: value)
  }

  func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
    if let data = characteristic.value, data.count <= 16, let code = String(data: data, encoding: .utf8) { found(code) }
    leave(peripheral)
  }

  private func leave(_ peripheral: CBPeripheral) { manager?.cancelPeripheralConnection(peripheral) }
}
