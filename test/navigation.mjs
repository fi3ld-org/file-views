import assert from 'node:assert/strict'

const button = (parent, name) => parent.getByRole('button', { name, exact: true })
const editor = (page, id) => page.locator('[data-editor="' + id + '"] textarea')
const route = page => new URLSearchParams(new URL(page.url()).hash.slice(1))

async function at(page, id, path) {
  await page.waitForFunction(([pane, file]) => {
    const active = document.querySelector('[data-focused] textarea')
    return active?.getAttribute('aria-label') === pane + ' · ' + file && active === document.activeElement
  }, [id, path])
}

export async function navigation(page, { capture, inspect }) {
  const a = editor(page, 'A'), b = editor(page, 'B')
  const historySize = () => page.evaluate(() => history.length)
  const baseline = await historySize()
  const original = await a.inputValue()
  await a.focus()
  await a.press('Control+Home')
  await a.pressSequentially('June itinerary ')
  await b.focus()
  assert.equal(await historySize(), baseline)
  assert.equal(route(page).get('active'), 'B')
  const top = await b.evaluate(el => el.scrollTop)
  await button(page, 'setup.md').click()
  await at(page, 'B', 'docs/setup.md')
  await a.focus()
  await button(page, 'review.md').click()
  await at(page, 'A', 'docs/review.md')
  assert.equal(await historySize(), baseline + 2)
  assert.equal(route(page).get('B'), 'docs/setup.md')
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify([location.href, history.state])), /June itinerary|Release notes/)
  await button(page, 'Back in pane B').click()
  await at(page, 'B', 'docs/notes.md')
  assert.equal(await b.inputValue(), 'June itinerary ' + original)
  assert.equal(await b.evaluate(el => el.scrollTop), top)
  assert.equal(await button(page, 'Back in pane B').isDisabled(), true)
  assert.equal(await button(page, 'Forward in pane B').isEnabled(), true)
  assert.equal(route(page).get('A'), 'docs/review.md')
  if (capture) await page.screenshot({ path: 'docs/navigation.png' })
  await inspect(page)
  await page.goBack()
  await at(page, 'B', 'docs/setup.md')
  assert.equal(await button(page, 'Forward in pane B').isDisabled(), true)
  assert.equal(route(page).get('B'), 'docs/setup.md')
  await page.goForward()
  await at(page, 'B', 'docs/notes.md')
  assert.equal(await b.inputValue(), 'June itinerary ' + original)
  await button(page, 'Four panes').click()
  await editor(page, 'D').focus()
  await button(page, 'setup.md').click()
  await at(page, 'D', 'docs/setup.md')
  const shared = page.url()
  await button(page, 'Two panes').click()
  await page.goBack()
  await at(page, 'D', 'docs/setup.md')
  assert.equal(await page.locator('[data-editor]').count(), 4)
  assert.equal(await b.inputValue(), 'June itinerary ' + original)
  await page.goForward()
  await at(page, 'B', 'docs/notes.md')
  assert.equal(await page.locator('[data-editor]').count(), 2)
  const fresh = await page.context().newPage()
  await fresh.goto(shared)
  await fresh.locator('[data-focused] [data-editor=D] textarea').waitFor({ timeout: 5000 })
  assert.equal(await editor(fresh, 'B').inputValue(), original)
  assert.equal(await button(fresh, 'Back in pane D').count(), 0)
  await button(fresh, 'review.md').click()
  await at(fresh, 'D', 'docs/review.md')
  await fresh.reload()
  await button(fresh, 'Back in pane D').click({ timeout: 5000 })
  await at(fresh, 'D', 'docs/setup.md')
  await fresh.close()
  await page.context().close()
}

export async function embedded(page) {
  // The local Git server disallows framing its documents. Mount the same
  // static client as the portfolio in a same-origin fixture instead.
  await page.evaluate(() => {
    const frame = document.createElement('iframe')
    frame.width = '1000'
    frame.height = '650'
    frame.srcdoc = '<link rel="stylesheet" href="/app.css"><div id="root"></div><script type="module" src="/app.js"></script>'
    document.body.replaceChildren(frame)
  })
  const child = page.frameLocator('iframe')
  await editor(child, 'B').waitFor()
  const before = await page.evaluate(() => history.length)
  await button(child, 'setup.md').click()
  await button(child, 'Back in pane A').click()
  await button(child, 'Forward in pane A').click()
  assert.match(await editor(child, 'A').inputValue(), /^# Local setup/)
  assert.equal(await page.evaluate(() => history.length), before)
  await page.context().close()
}

export async function touchNavigation(page, { inspect }) {
  await button(page, 'Four panes').tap()
  await editor(page, 'C').tap()
  await button(page, 'Map').tap()
  await button(page.getByRole('dialog'), 'review.md').tap()
  await at(page, 'C', 'docs/review.md')
  await button(page, 'Back in pane C').tap()
  await at(page, 'C', 'docs/setup.md')
  await button(page, 'Forward in pane C').tap()
  await at(page, 'C', 'docs/review.md')
  await inspect(page)
  await page.context().close()
}
