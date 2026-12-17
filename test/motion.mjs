import { writeFile } from 'node:fs/promises'
import gif from 'gifenc'
import { PNG } from 'pngjs'
import { chromium } from 'playwright'
import { start } from '../.build/server.mjs'

const app = await start()
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1184, height: 660 } })
  await page.goto(app.url)
  const left = page.locator('[data-editor=A] textarea')
  const right = page.locator('[data-editor=B] textarea')
  await left.waitFor()
  await page.evaluate(() => document.fonts.ready)
  const encoder = gif.GIFEncoder()
  let palette
  let previous

  async function frame(delay) {
    const { data, width, height } = PNG.sync.read(await page.screenshot())
    palette ??= gif.quantize(data, 127)
    const pixels = gif.applyPalette(data, palette)
    const delta = pixels.slice()
    // Leave unchanged pixels transparent so the previous frame stays visible.
    if (previous) {
      for (let i = 0; i < pixels.length; i++) {
        if (pixels[i] === previous[i]) delta[i] = palette.length
      }
    }
    encoder.writeFrame(delta, width, height, {
      palette: previous ? undefined : [...palette, [0, 0, 0]],
      delay,
      dispose: 1,
      transparent: true,
      transparentIndex: palette.length,
    })
    previous = pixels
  }

  async function drop(name) {
    const source = await page.getByRole('button', { name, exact: true }).boundingBox()
    const dest = await right.boundingBox()
    const x = source.x + 68, y = source.y + 13
    await page.mouse.move(x, y)
    await frame(310)
    await page.mouse.down()
    for (let i = 1; i <= 14; i++) {
      const t = (1 - Math.cos(Math.PI * i / 14)) / 2
      await page.mouse.move(x + (dest.x + 132 - x) * t, y + (dest.y + 80 - y) * t)
      await frame(i === 14 ? 460 : 65)
    }
    await page.mouse.up()
    await frame(1150)
  }

  await frame(1100)
  await drop('setup.md')
  const back = page.getByRole('button', { name: 'Back in pane B' })
  await back.hover()
  await frame(600)
  await back.click()
  await frame(1100)
  await right.hover()
  for (let i = 0; i < 11; i++) {
    await page.mouse.wheel(0, -48)
    await page.waitForFunction(top => document.querySelector('[data-editor=B] textarea').scrollTop <= top, 480 - i * 48)
    await frame(70)
  }
  await frame(470)
  await left.focus()
  await left.press('Control+Home')
  await left.press('ArrowRight')
  await left.press('ArrowRight')
  for (const letter of 'June ') {
    await page.keyboard.type(letter)
    await frame(140)
  }
  await frame(1400)
  await page.getByRole('button', { name: /^Commit/ }).click()
  await page.getByRole('textbox', { name: 'Commit message' }).fill('Update the June notes')
  await frame(1300)
  await page.getByRole('button', { name: 'Commit to main' }).click()
  await page.getByRole('status').filter({ hasText: 'Committed' }).waitFor()
  await frame(1550)
  encoder.finish()
  await writeFile('docs/linked.gif', encoder.bytes())
} finally {
  await browser.close()
  await app.close()
}
