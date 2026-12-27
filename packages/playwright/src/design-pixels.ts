import type { Page } from '@playwright/test'
import { Buffer } from 'node:buffer'

export interface PixelResult {
  /** The part of the pixels that differ, from 0 to 1. */
  ratio: number
  design: Buffer
  actual: Buffer
  /** The screen in grey, with each pixel that differs in magenta. */
  diff: Buffer
}

/**
 * Compares two PNG screenshots in the browser that took them, so the package
 * needs no image library. Two images of different sizes are compared on the
 * larger size: a pixel that only one of them has is a difference.
 *
 * A pixel differs when the YIQ distance of its colour is over 10% of the
 * largest distance: the method of pixelmatch, without its anti-alias pass. The
 * design and the screen render in the same browser, so their edges agree.
 */
export async function comparePixels(
  page: Page,
  design: Buffer,
  actual: Buffer,
): Promise<PixelResult> {
  const out = await page.evaluate(
    async ([a, b]) => {
      const load = async (base64: string) => {
        const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob()
        return createImageBitmap(blob)
      }
      const [one, two] = await Promise.all([load(a), load(b)])
      const width = Math.max(one.width, two.width)
      const height = Math.max(one.height, two.height)
      const read = (image: ImageBitmap) => {
        const canvas = new OffscreenCanvas(width, height)
        const context = canvas.getContext('2d')!
        context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, width, height).data
      }
      const p = read(one)
      const q = read(two)
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d')!
      const diff = context.createImageData(width, height)
      const inOne = (x: number, y: number) => x < one.width && y < one.height
      const inTwo = (x: number, y: number) => x < two.width && y < two.height
      const limit = 35215 * 0.1 * 0.1
      let count = 0
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4
          let differs = inOne(x, y) !== inTwo(x, y)
          if (!differs) {
            const r = p[i]! - q[i]!
            const g = p[i + 1]! - q[i + 1]!
            const bl = p[i + 2]! - q[i + 2]!
            const yy = r * 0.29889531 + g * 0.58662247 + bl * 0.11448223
            const ii = r * 0.59597799 - g * 0.2741761 - bl * 0.32180189
            const qq = r * 0.21147017 - g * 0.52261711 + bl * 0.31114694
            differs = 0.5053 * yy * yy + 0.299 * ii * ii + 0.1957 * qq * qq > limit
          }
          if (differs) {
            count++
            diff.data.set([255, 0, 160, 255], i)
          } else {
            const grey = 255 - (255 - (q[i]! * 0.3 + q[i + 1]! * 0.59 + q[i + 2]! * 0.11)) * 0.25
            diff.data.set([grey, grey, grey, 255], i)
          }
        }
      }
      context.putImageData(diff, 0, 0)
      const blob = await canvas.convertToBlob({ type: 'image/png' })
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (let k = 0; k < bytes.length; k += 0x8000)
        binary += String.fromCharCode(...bytes.subarray(k, k + 0x8000))
      return { ratio: width * height === 0 ? 0 : count / (width * height), diff: btoa(binary) }
    },
    [design.toString('base64'), actual.toString('base64')] as const,
  )
  return { ratio: out.ratio, design, actual, diff: Buffer.from(out.diff, 'base64') }
}
