package com.we1bschatten.nearby

import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattServer
import android.bluetooth.BluetoothGattServerCallback
import android.bluetooth.BluetoothGattService
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.ParcelUuid
import android.os.SystemClock
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

// The same numbers as in NearbyModule.swift.
private val SERVICE = UUID.fromString("7d1c5a52-3f0e-4b7e-9a5c-57e1550c1c1e")
private val CODE = UUID.fromString("7d1c5a53-3f0e-4b7e-9a5c-57e1550c1c1e")
private const val TAG = "Nearby"

/** Finds a Circle by Bluetooth. The script asks for the permissions before it calls anything here. */
@SuppressLint("MissingPermission")
class NearbyModule : Module() {
  private val context: Context get() = requireNotNull(appContext.reactContext)
  private val bluetooth get() = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
  private var server: BluetoothGattServer? = null
  private var advertising = false
  private var scanning = false
  private val asked = ConcurrentHashMap<String, Long>()

  override fun definition() = ModuleDefinition {
    Name("Nearby")
    Events("found")
    Function("advertise") { code: String? -> quietly { advertise(code) } }
    Function("scan") { on: Boolean -> quietly { scan(on) } }
    OnDestroy {
      quietly { advertise(null) }
      quietly { scan(false) }
    }
  }

  /** Bluetooth may be off, missing or forbidden: the code and the link still work, so nothing is thrown. */
  private fun quietly(work: () -> Unit) {
    try {
      work()
    } catch (e: SecurityException) {
      Log.w(TAG, "not allowed", e)
    } catch (e: IllegalStateException) {
      Log.w(TAG, "Bluetooth is off", e)
    }
  }

  private val shown = object : AdvertiseCallback() {
    override fun onStartFailure(errorCode: Int) {
      Log.w(TAG, "advertising failed: $errorCode")
    }
  }

  private fun advertise(code: String?) {
    val advertiser = bluetooth?.adapter?.bluetoothLeAdvertiser
    if (advertising) advertiser?.stopAdvertising(shown)
    advertising = false
    server?.close()
    server = null
    if (code == null || advertiser == null) return
    val value = code.toByteArray()
    server = bluetooth?.openGattServer(context, object : BluetoothGattServerCallback() {
      override fun onCharacteristicReadRequest(device: BluetoothDevice, requestId: Int, offset: Int, characteristic: BluetoothGattCharacteristic) {
        val rest = if (offset <= value.size) value.copyOfRange(offset, value.size) else ByteArray(0)
        quietly { server?.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, rest) }
      }
    })
    val service = BluetoothGattService(SERVICE, BluetoothGattService.SERVICE_TYPE_PRIMARY)
    service.addCharacteristic(BluetoothGattCharacteristic(CODE, BluetoothGattCharacteristic.PROPERTY_READ, BluetoothGattCharacteristic.PERMISSION_READ))
    server?.addService(service)
    val settings = AdvertiseSettings.Builder().setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_BALANCED).setConnectable(true).setTimeout(0).build()
    val data = AdvertiseData.Builder().addServiceUuid(ParcelUuid(SERVICE)).setIncludeDeviceName(false).build()
    advertiser.startAdvertising(settings, data, shown)
    advertising = true
  }

  private val seen = object : ScanCallback() {
    override fun onScanResult(callbackType: Int, result: ScanResult) {
      val now = SystemClock.elapsedRealtime()
      val last = asked[result.device.address]
      // Asks the same phone again after half a minute: it may have begun another Circle.
      if (last != null && now - last < 30_000) return
      asked[result.device.address] = now
      quietly { result.device.connectGatt(context, false, reader, BluetoothDevice.TRANSPORT_LE) }
    }
  }

  private val reader = object : BluetoothGattCallback() {
    override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) = quietly {
      if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) gatt.discoverServices() else gatt.close()
    }

    override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) = quietly {
      val value = gatt.getService(SERVICE)?.getCharacteristic(CODE)
      if (value == null || !gatt.readCharacteristic(value)) gatt.disconnect()
    }

    @Deprecated("Called by Android 12 and older")
    @Suppress("DEPRECATION")
    override fun onCharacteristicRead(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) = take(gatt, characteristic.value, status)

    override fun onCharacteristicRead(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, value: ByteArray, status: Int) = take(gatt, value, status)
  }

  private fun take(gatt: BluetoothGatt, value: ByteArray?, status: Int) {
    if (status == BluetoothGatt.GATT_SUCCESS && value != null && value.size <= 16) sendEvent("found", mapOf("code" to String(value)))
    quietly { gatt.disconnect() }
  }

  private fun scan(on: Boolean) {
    val scanner = bluetooth?.adapter?.bluetoothLeScanner
    if (scanning) scanner?.stopScan(seen)
    scanning = false
    asked.clear()
    if (!on || scanner == null) return
    val filter = ScanFilter.Builder().setServiceUuid(ParcelUuid(SERVICE)).build()
    scanner.startScan(listOf(filter), ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_BALANCED).build(), seen)
    scanning = true
  }
}
