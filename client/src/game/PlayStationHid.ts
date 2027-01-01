import { clamp } from '@frontenis/shared';

interface HidReportInfo {
  reportId?: number;
}

interface HidCollectionInfo {
  outputReports?: HidReportInfo[];
}

interface HidDeviceLike {
  vendorId: number;
  productId: number;
  productName?: string;
  opened: boolean;
  collections?: HidCollectionInfo[];
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
}

interface HidConnectionEventLike {
  device: HidDeviceLike;
}

interface NavigatorHidLike {
  getDevices(): Promise<HidDeviceLike[]>;
  requestDevice(options: {
    filters: Array<{ vendorId: number; productId?: number }>;
  }): Promise<HidDeviceLike[]>;
  addEventListener(type: 'connect' | 'disconnect', listener: (e: HidConnectionEventLike) => void): void;
  removeEventListener(type: 'connect' | 'disconnect', listener: (e: HidConnectionEventLike) => void): void;
}

const SONY_VENDOR_ID = 0x054c;
const DUALSENSE_PIDS = new Set([0x0ce6, 0x0df2]); // DualSense, DualSense Edge
const DUALSHOCK4_PIDS = new Set([0x05c4, 0x09cc]); // DS4 v1, DS4 v2

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function getNavigatorHid(): NavigatorHidLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { hid?: NavigatorHidLike };
  if (!nav.hid || typeof nav.hid.requestDevice !== 'function') return null;
  return nav.hid;
}

function hasOutputReport(device: HidDeviceLike, reportId: number): boolean {
  const cols = device.collections;
  if (!cols || cols.length === 0) return false;
  for (const col of cols) {
    if (col.outputReports?.some((r) => r.reportId === reportId)) {
      return true;
    }
  }
  return false;
}

function isSupportedSonyDevice(device: HidDeviceLike): boolean {
  return (
    device.vendorId === SONY_VENDOR_ID &&
    (DUALSENSE_PIDS.has(device.productId) || DUALSHOCK4_PIDS.has(device.productId))
  );
}

/**
 * Fallback WebHID para vibración en DualSense (PS5 / Edge) y DualShock 4 (PS4)
 * tanto por USB como por Bluetooth en navegadores Chromium (Chrome, Edge, Brave, Opera).
 * Necesita una sola autorización del usuario (requestDevice); luego se reconecta solo.
 */
export class PlayStationHidRumble {
  private device: HidDeviceLike | null = null;
  private isBluetooth = false;
  private isDualSense = true;
  private btSeq = 0;
  private stopTimer: number | null = null;
  private listening = false;
  private listeners = new Set<(connected: boolean) => void>();

  private onConnectBound = (e: HidConnectionEventLike) => {
    if (isSupportedSonyDevice(e.device)) {
      void this.attachDevice(e.device);
    }
  };

  private onDisconnectBound = (e: HidConnectionEventLike) => {
    if (this.device && e.device === this.device) {
      this.clearStopTimer();
      this.device = null;
      this.notify();
    }
  };

  public isSupported(): boolean {
    return getNavigatorHid() !== null;
  }

  public isConnected(): boolean {
    return this.device !== null && this.device.opened;
  }

  public getDeviceName(): string | null {
    if (!this.device) return null;
    if (this.device.productId === 0x0df2) return 'DualSense Edge';
    if (DUALSENSE_PIDS.has(this.device.productId)) {
      return this.isBluetooth ? 'DualSense (BT)' : 'DualSense (USB)';
    }
    if (DUALSHOCK4_PIDS.has(this.device.productId)) {
      return this.isBluetooth ? 'DualShock 4 (BT)' : 'DualShock 4 (USB)';
    }
    return this.device.productName ?? 'PlayStation';
  }

  public subscribe(listener: (connected: boolean) => void): () => void {
    this.ensureInit();
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const connected = this.isConnected();
    for (const cb of this.listeners) {
      cb(connected);
    }
  }

  private ensureInit(): void {
    if (this.listening) return;
    const hid = getNavigatorHid();
    if (!hid) return;
    this.listening = true;
    hid.addEventListener('connect', this.onConnectBound);
    hid.addEventListener('disconnect', this.onDisconnectBound);
    void this.tryReconnectAuthorized();
  }

  public async tryReconnectAuthorized(): Promise<boolean> {
    const hid = getNavigatorHid();
    if (!hid) return false;
    try {
      const devices = await hid.getDevices();
      const target = devices.find(isSupportedSonyDevice);
      if (target) {
        return await this.attachDevice(target);
      }
    } catch {
      // Navegador bloqueó getDevices o no hay dispositivos autorizados
    }
    return false;
  }

  public async requestConnect(): Promise<{ ok: boolean; error?: string }> {
    this.ensureInit();
    const hid = getNavigatorHid();
    if (!hid) {
      return { ok: false, error: 'Tu navegador no soporta WebHID (usa Chrome o Edge).' };
    }
    try {
      const devices = await hid.requestDevice({
        filters: [
          { vendorId: SONY_VENDOR_ID, productId: 0x0ce6 }, // DualSense
          { vendorId: SONY_VENDOR_ID, productId: 0x0df2 }, // DualSense Edge
          { vendorId: SONY_VENDOR_ID, productId: 0x05c4 }, // DualShock 4 v1
          { vendorId: SONY_VENDOR_ID, productId: 0x09cc }, // DualShock 4 v2
        ],
      });
      const chosen = devices[0];
      if (!chosen) return { ok: false, error: 'No se seleccionó ningún mando.' };
      const attached = await this.attachDevice(chosen);
      if (!attached) {
        return { ok: false, error: 'No se pudo abrir el canal de vibración.' };
      }
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al conectar WebHID.';
      return { ok: false, error: msg };
    }
  }

  private async attachDevice(device: HidDeviceLike): Promise<boolean> {
    try {
      if (!device.opened) {
        await device.open();
      }
      this.device = device;
      this.isDualSense = DUALSENSE_PIDS.has(device.productId);
      // Detectar transporte exacto a partir de los report IDs expuestos por el descriptor HID
      if (this.isDualSense) {
        this.isBluetooth = hasOutputReport(device, 0x31) && !hasOutputReport(device, 0x02);
      } else {
        this.isBluetooth = hasOutputReport(device, 0x11) && !hasOutputReport(device, 0x05);
      }
      this.notify();
      return true;
    } catch {
      return false;
    }
  }

  private clearStopTimer(): void {
    if (this.stopTimer !== null) {
      window.clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
  }

  private async writeMotors(strongByte: number, weakByte: number): Promise<boolean> {
    const dev = this.device;
    if (!dev || !dev.opened) return false;

    try {
      if (this.isDualSense) {
        if (this.isBluetooth) {
          // Bluetooth Report 0x31: 77 bytes de payload (seq_tag + tag 0x10 + common + CRC32)
          const buf = new Uint8Array(77);
          buf[0] = (this.btSeq << 4) & 0xf0;
          this.btSeq = (this.btSeq + 1) & 0x0f;
          buf[1] = 0x10; // DS_OUTPUT_TAG
          buf[2] = 0x03; // COMPATIBLE_VIBRATION | HAPTICS_SELECT
          buf[4] = weakByte; // motor_right (alta frecuencia / táctil)
          buf[5] = strongByte; // motor_left (baja frecuencia / grave)

          const crcInput = new Uint8Array(2 + 73);
          crcInput[0] = 0xa2;
          crcInput[1] = 0x31;
          crcInput.set(buf.subarray(0, 73), 2);
          const checksum = crc32(crcInput);
          new DataView(buf.buffer).setUint32(73, checksum, true);
          await dev.sendReport(0x31, buf);
        } else {
          // USB Report 0x02: 47 bytes de payload (common)
          const buf = new Uint8Array(47);
          buf[0] = 0x03; // COMPATIBLE_VIBRATION | HAPTICS_SELECT
          buf[2] = weakByte; // motor_right
          buf[3] = strongByte; // motor_left
          await dev.sendReport(0x02, buf);
        }
      } else {
        // DualShock 4
        if (this.isBluetooth) {
          const buf = new Uint8Array(77);
          buf[0] = 0xc0; // flags + report rate
          buf[1] = 0x00;
          buf[2] = 0x01; // enable rumble
          buf[5] = weakByte;
          buf[6] = strongByte;

          const crcInput = new Uint8Array(2 + 73);
          crcInput[0] = 0xa2;
          crcInput[1] = 0x11;
          crcInput.set(buf.subarray(0, 73), 2);
          const checksum = crc32(crcInput);
          new DataView(buf.buffer).setUint32(73, checksum, true);
          await dev.sendReport(0x11, buf);
        } else {
          const buf = new Uint8Array(31);
          buf[0] = 0x01; // enable rumble
          buf[3] = weakByte;
          buf[4] = strongByte;
          await dev.sendReport(0x05, buf);
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  public sendRumble(strong: number, weak: number, durationMs: number): boolean {
    if (!this.isConnected()) return false;
    const strongByte = Math.round(clamp(strong, 0, 1) * 255);
    const weakByte = Math.round(clamp(weak, 0, 1) * 255);
    const dur = Math.round(clamp(durationMs, 18, 450));

    this.clearStopTimer();
    void this.writeMotors(strongByte, weakByte);

    if (strongByte > 0 || weakByte > 0) {
      this.stopTimer = window.setTimeout(() => {
        this.stopTimer = null;
        void this.writeMotors(0, 0);
      }, dur);
    }
    return true;
  }

  public stop(): void {
    this.clearStopTimer();
    if (this.isConnected()) {
      void this.writeMotors(0, 0);
    }
  }
}

export const playStationHid = new PlayStationHidRumble();
