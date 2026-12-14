/**
 * Reads the QR and barcode of a badge from a camera frame with ZXing C++ (compiled to WebAssembly):
 * the same engine on iPad, Android and computers, and it copes with a badge held tilted or turned.
 * The .wasm file ships with the app, so it also works without internet.
 */
import { prepareZXingModule, readBarcodes, type ReadInputBarcodeFormat } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

export type ScanKind = 'qr' | 'barcode'

const FORMATS: Record<ScanKind, ReadInputBarcodeFormat[]> = {
  qr: ['QRCode'],
  barcode: ['Code128', 'Code39', 'EAN13', 'EAN8', 'UPCA', 'ITF'],
}

let ready: Promise<unknown> | undefined

/** Loads the engine once. Safe to call early, so the first badge does not wait for it. */
export function prepareCodeReader(): Promise<unknown> {
  ready ??= prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
    fireImmediately: true,
  }).catch((error: unknown) => {
    ready = undefined
    throw error
  })
  return ready
}

export async function readCode(image: ImageData, kind: ScanKind): Promise<string | null> {
  const [found] = await readBarcodes(image, { formats: FORMATS[kind], tryHarder: true, maxNumberOfSymbols: 1 })
  return found?.isValid && found.text ? found.text : null
}
