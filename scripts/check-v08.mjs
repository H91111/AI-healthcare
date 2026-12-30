import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'
import { createServer } from '../server/index.mjs'
import { join } from 'node:path'
const server = createServer({ dbPath: ':memory:' })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  )
  const context = await browser.newContext({ viewport: { width: 1366, height: 988 }, locale: 'zh-CN' })
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await context.route('**/*', (r) => {
    if (new URL(r.request().url()).origin === base || r.request().url().startsWith('data:'))
      return r.continue()
    errors.push('Unexpected connection')
    return r.abort()
  })
  const q = (s) => page.locator(s)
  const act = (text) => page.getByRole('button', { name: text, exact: true }).click()
  const snap = async (name) => {
    if (process.env.JT_SHOTS) await page.screenshot({ path: join(process.env.JT_SHOTS, name + '.png') })
  }
  const widths = async (name) => {
    for (const w of [320, 390, 768, 820, 1024, 1366]) {
      await page.setViewportSize({ width: w, height: w > 1100 ? 988 : 844 })
      if (w === 390) await snap(name + '-small')
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth + 1 &&
            [...document.querySelectorAll('dialog')].every((d) => d.scrollWidth <= d.clientWidth + 1),
        ),
        name + ' width ' + w,
      )
    }
  }
  const get = async () =>
    (await (await context.request.get(base + '/api/session')).json()).profile.journey

  await page.goto(base + '/#study')
  await q('.st-worry').waitFor()
  assert.deepEqual(await q('.st-worry strong').allTextContents(), ['10 → 4', '2 → 2'])
  await q('.st-proof').first().locator('summary').click()
  assert.match(await q('.st-proof').first().innerText(), /换方式/)
  assert.match(await q('.st-proof').first().innerText(), /待核实/)
  await widths('study8')
  await snap('study8')
  await page.goto(base + '/#reasons')
  await act('模拟推演')
  const before = await q('[data-testid=prior]').innerText()
  for (const name of ['有顾虑没影响', '别人担心']) {
    await act(name)
    assert.doesNotMatch(await q('[data-testid=parsed]').innerText(), /担心再痛/)
    assert.equal(before, await q('[data-testid=prior]').innerText())
  }
  await act('担心再痛')
  assert.match(await q('[data-testid=parsed]').innerText(), /担心再痛/)
  await act('登录 / 注册')
  await act('还没有账户？立即注册')
  const password = randomUUID()
  for (const [key, val] of Object.entries({ username: '核对顾虑', password, repeat: password }))
    await q('[name=' + key + ']').fill(val)
  await act('注册并登录')
  await q('.jt-return a').click()
  await q('.jt-copy button.jt-main').click()
  await q('[name=activity]').fill('羽毛球')
  await q('[name=start]').fill('00:00')
  await q('[name=conflict]').check()
  await act('没去')
  await act('下一步')
  await q('[name=note]').fill('我当时还挺担心再疼的，但也要考试。')
  await act('时间冲突')
  await act('担心再痛')
  await q('[name=primary]').selectOption('担心再痛')
  await act('有顾虑但没影响')
  const reason = page.getByRole('button', { name: '担心再痛', exact: true })
  assert.ok(await reason.isDisabled())
  assert.equal(await reason.getAttribute('aria-pressed'), 'false')
  assert.equal(await q('[name=primary]').count(), 0)
  await act('影响了选择')
  assert.equal(await reason.getAttribute('aria-pressed'), 'false')
  await act('有顾虑但没影响')
  await widths('impact8')
  await snap('impact8')
  await act('保存记录')
  await q('dialog').waitFor({ state: 'hidden' })
  await page.reload()
  await q('.jt-row').first().waitFor()
  const saved = (await get()).episodes[0]
  assert.equal(saved.answers.impact, '有顾虑但没影响')
  assert.equal(saved.snapshot.policy, 'adaptive-v3')
  assert.deepEqual(saved.snapshot.reference, ['时间冲突'])
  assert.deepEqual(saved.reasons, ['时间冲突'])
  assert.deepEqual(saved.denied ?? [], [])
  assert.deepEqual(saved.snapshot.hints, ['时间冲突'])
  await page.goto(base + '/#visit')
  await q('.jt-paper').waitFor()
  const summary = await q('.jt-paper').innerText()
  assert.match(summary, /有 0 次提到不适或担心再痛/)
  assert.match(summary, /羽毛球 · 没去\s+时间冲突/)
  assert.doesNotMatch(
    summary.replace('有 0 次提到不适或担心再痛', ''),
    /担心再痛|顾虑但没影响|我当时还挺/,
  )
  assert.deepEqual(errors, [])
  console.log('通过 · 顾虑误报与漏报对比、他人顾虑、否认影响、主因联动、刷新回读和摘要隔离')
} finally {
  await browser?.close()
  server.close()
}
