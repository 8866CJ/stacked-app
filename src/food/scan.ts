import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasm from 'zxing-wasm/reader/zxing_reader.wasm?url'

// Safari has no barcode reader of its own. Loaded only when a photo is taken; served by us, not a CDN.
prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm : prefix + path) } })

/** The product barcode in a photo, or null. */
export async function scan(photo: Blob) {
  const img = await createImageBitmap(photo)
  for (const max of [1600, 3000]) { // small first: faster, and phone photos are huge
    const k = Math.min(1, max / Math.max(img.width, img.height))
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) })
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const found = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true })
    const code = found.find((x) => x.isValid && /^\d{8,14}$/.test(x.text))
    if (code) return code.text
  }
  return null
}
