import { navigation, embedded, touchNavigation } from './navigation.mjs'
import assert from 'node:assert/strict'
import { branches, workspace } from './workspace.mjs'
import { chromium, webkit } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { start } from '../.build/server.mjs'

const app = await start()
const browser = await (process.argv.includes('--webkit') ? webkit : chromium).launch()
const capture = process.argv.includes('--screenshot')
const errors = []
const button = (page, name) => page.getByRole('button', { name, exact: true })
const editor = (page, id) => page.locator(`[data-editor="${id}"] textarea`)
const pos = el => el.evaluate(node => ({ top: node.scrollTop, start: node.selectionStart, end: node.selectionEnd }))

async function visit(mobile = false) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 824 } : { width: 1296, height: 732 },
    hasTouch: mobile, isMobile: mobile,
  })
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error' && !e.text().includes('409')) errors.push(e.text()) })
  page.setDefaultTimeout(5000)
  await page.goto(app.url)
  await editor(page, 'B').waitFor()
  await page.evaluate(() => document.fonts.ready)
  return page
}

async function inspect(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  assert.deepEqual(report.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])]), [])
}

async function drag(page, from, to) {
  const a = await from.boundingBox(), b = await to.boundingBox()
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 })
  await page.locator('[data-editor=B][data-drop]').waitFor()
}

async function commit(page, message) {
  await page.getByRole('button', { name: /^Commit/ }).click()
  const modal = page.getByRole('dialog')
  assert.equal(await modal.getByRole('listitem').count(), 1)
  await modal.getByLabel('Commit message').fill(message)
  await button(modal, 'Commit to main').click()
}

async function desktop(page) {
  const a = editor(page, 'A'), b = editor(page, 'B')
  const original = await a.inputValue()
  const right = await pos(b)
  assert.equal(right.top, 22 * 24)
  assert.equal((await pos(a)).top, 0)
  assert.equal(await b.inputValue(), original)
  await inspect(page)
  if (capture) await page.screenshot({ path: 'docs/preview.png' })
  const separator = page.getByRole('separator')
  await separator.press('ArrowRight')
  assert.equal(await separator.getAttribute('aria-valuenow'), '55')
  await separator.press('ArrowLeft')
  const saved = await b.elementHandle()
  await b.focus()
  await b.evaluate(el => {
    const index = el.value.indexOf('publishing')
    el.setSelectionRange(index, index + 10, 'backward')
    el.scrollTop = 264
  })
  await page.waitForFunction(() => document.querySelector('[data-editor=B] .gutter pre').style.transform.includes('-264px'))
  await a.focus()
  await a.press('Control+Home')
  await a.press('ArrowRight')
  await a.press('ArrowRight')
  await a.pressSequentially('June ')
  assert.equal(await b.inputValue(), original.replace('# Release', '# June Release'))
  assert.equal((await pos(b)).top, 264)
  const selected = await b.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd))
  assert.equal(selected, 'publishing')
  assert.equal(await saved.evaluate(el => el.isConnected), true)
  assert.equal(await page.getByRole('status').textContent(), '1 changed file')
  const other = button(page, 'setup.md')
  await drag(page, other, b)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  assert.equal(await b.inputValue(), original.replace('# Release', '# June Release'))
  assert.equal(await page.locator('[data-drop], .drag-label').count(), 0)
  await drag(page, other, b)
  await page.mouse.up()
  assert.match(await b.inputValue(), /^# Local setup/)
  assert.equal(await a.inputValue(), original.replace('# Release', '# June Release'))
  await button(page, 'docs').click()
  assert.equal(await other.count(), 0)
  await button(page, 'docs').press('Enter')
  await page.getByRole('button', { name: /^notes[.]md/ }).press('Enter')
  assert.equal(await b.inputValue(), await a.inputValue())
  assert.equal((await pos(b)).top, 264)
  assert.equal(await b.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), 'publishing')
  console.log('Desktop: linked typing, inactive selection, independent scroll, resizing, reveal, Escape and drop')
  const stale = await visit()
  await commit(page, 'Update the first line')
  await page.getByRole('status').filter({ hasText: 'Committed' }).waitFor()
  await button(page, 'History').click()
  await page.waitForFunction(() => document.querySelector('dialog textarea')?.value.startsWith('# June '))
  await inspect(page)
  if (capture) await page.screenshot({ path: 'docs/history.png' })
  await page.getByLabel('Revision').selectOption({ index: 1 })
  await page.waitForFunction(() => document.querySelector('dialog textarea')?.value.startsWith('# Release'))
  assert.equal(await page.locator('dialog textarea').inputValue(), original)
  await page.keyboard.press('Escape')
  await page.reload()
  await a.waitFor()
  assert.equal(await a.inputValue(), original.replace('# Release', '# June Release'))
  await editor(stale, 'A').fill('Do not lose this draft')
  await commit(stale, 'Stale writer')
  await stale.getByRole('alert').filter({ hasText: 'Another tab saved first' }).waitFor()
  assert.equal(await editor(stale, 'B').inputValue(), 'Do not lose this draft')
  const input = (await (await page.request.get(app.url + '/api/project')).json())
  assert.equal(input.history.length, 2)
  assert.equal(input.files[0].text, original.replace('# Release', '# June Release'))
  console.log('Git: one file saved, reload, old revision, stale writer blocked with its edits intact')
}

async function phone(page) {
  const a = editor(page, 'A'), b = editor(page, 'B')
  await inspect(page)
  if (capture) await page.screenshot({ path: 'docs/mobile.png' })
  assert.equal(await page.getByRole('separator').getAttribute('aria-orientation'), 'horizontal')
  await a.tap()
  await button(page, 'Toggle files').tap()
  await button(page, 'setup.md').tap()
  assert.match(await a.inputValue(), /^# Local setup/)
  assert.match(await b.inputValue(), /^# Release/)
  await button(page.locator('[data-editor=A]'), 'Open in both panes').tap()
  assert.equal(await a.inputValue(), await b.inputValue())
  await b.fill('Touch editor')
  assert.equal(await a.inputValue(), 'Touch editor')
  await page.setViewportSize({ width: 980, height: 640 })
  await page.waitForFunction(() => document.querySelector('[role=separator]').ariaOrientation === 'vertical')
  assert.equal(await a.inputValue(), 'Touch editor')
  assert.equal(await b.inputValue(), 'Touch editor')
  console.log('Mobile: stacked editors, tap-only switching, mirror, edits and orientation change')
}

try {
  await navigation(await visit(), { capture, inspect })
  await embedded(await visit())
  await touchNavigation(await visit(true), { inspect })
  console.log('Navigation: independent trails, Back and Forward, grid, shared link, reload, isolation in an iframe')
  for (const mobile of [false, true]) {
    const page = await visit(mobile)
    await workspace(page, { mobile, capture, inspect })
    await page.context().close()
  }
  await branches(await visit(), app, { capture, inspect })
  console.log('Workspace: four panes, map, branch isolation, dirty drafts, concurrent creation and reload')
  const mobile = await visit(true)
  await phone(mobile)
  await desktop(await visit())
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
}
