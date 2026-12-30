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
  await page.goto(base + '/#reasons')
  await q('.ra-item').first().waitFor()
  await snap('reasons')
  await widths('reasons')
  assert.equal(await q('.ra-item').count(), 4)
  await q('.ra-bars button').filter({ hasText: '时间冲突' }).click()
  assert.equal(await q('.ra-item').count(), 2)
  await act('清除筛选')
  await act('模拟推演')
  const prior = await q('[data-testid=prior]').innerText()
  assert.match(await q('[data-testid=parsed]').innerText(), /当时不适、时间冲突/)
  await act('担心再痛')
  assert.match(await q('[data-testid=parsed]').innerText(), /担心再痛/)
  assert.doesNotMatch(await q('[data-testid=parsed]').innerText(), /当时不适/)
  await act('事后才疼')
  assert.doesNotMatch(await q('[data-testid=parsed]').innerText(), /当时不适/)
  await act('兴趣变化')
  assert.match(await q('[data-testid=parsed]').innerText(), /兴趣变化/)
  assert.equal(await q('[data-testid=prior]').innerText(), prior)
  await act('暂时未知')
  assert.match(await q('[data-testid=parsed]').innerText(), /未识别/)
  await page.getByLabel('加入 95 条合成历史，试用个人模型').check()
  await q('.ra-box summary').click()
  assert.equal(await q('.ra-score').count(), 6)
  await act('混合因素')
  await snap('sandbox')
  await widths('sandbox')
  await act('我的回顾')
  assert.equal(await q('.ra-item').count(), 4)
  console.log('通过 · 原因分析、桌面与小屏、独立合成推演和询问前后隔离')
  await act('登录 / 注册')
  await act('还没有账户？立即注册')
  const password = randomUUID()
  for (const [key, val] of Object.entries({ username: '核对用户', password, repeat: password }))
    await q('[name=' + key + ']').fill(val)
  await act('注册并登录')
  await q('.jt-return a').click()
  await q('.jt-copy button.jt-main').click()
  await q('[name=activity]').fill('篮球')
  await q('[name=start]').fill('00:00')
  await q('[name=conflict]').check()
  await act('没去')
  await act('下一步')
  await q('[name=note]').fill('今天膝盖疼，还要赶实验。')
  await act('当时不适')
  await act('时间冲突')
  await act('之前或当时')
  await q('[name=primary]').selectOption('时间冲突')
  await q('.ra-toggle').click()
  await act('排除担心再痛')
  await snap('confirm6')
  await widths('confirm6')
  await act('保存记录')
  await q('dialog').waitFor({ state: 'hidden' })
  const e = (await get()).episodes[0]
  assert.deepEqual(e.reasons, ['当时不适', '时间冲突'])
  assert.deepEqual(e.denied, ['担心再痛'])
  assert.equal(e.primary, '时间冲突')
  assert.equal(e.answers.onset, '之前或当时')
  assert.deepEqual(e.snapshot.hints, ['时间冲突'])
  assert.equal(e.snapshot.first, true)
  assert.equal(e.snapshot.features.length, 20)
  await q('.jt-row').first().click()
  await q('dialog a[href^="#reasons/"]').click()
  await act('核对原因')
  await act('下一步')
  await act('之后才有')
  assert.equal(await page.getByRole('button', { name: '当时不适', exact: true }).isDisabled(), true)
  await act('保存记录')
  await q('dialog').waitFor({ state: 'hidden' })
  const edited = (await get()).episodes[0]
  assert.deepEqual(edited.reasons, ['时间冲突'])
  assert.deepEqual(edited.snapshot, e.snapshot)
  await page.goto(base + '/#visit')
  await q('.jt-paper').waitFor()
  assert.doesNotMatch(
    await q('.jt-paper').innerText(),
    /赶实验|个人模型|担心再痛（主因|排除担心再痛|当时不适/,
  )
  await page.goto(base + '/#reasons')
  await act('核对原因')
  await act('下一步')
  await page.getByLabel('暂时说不清原因').check()
  await act('保存记录')
  await q('dialog').waitFor({ state: 'hidden' })
  await page.reload()
  await q('.ra-unknown').waitFor()
  assert.match(await q('.ra-unknown').innerText(), /说不清 1 次/)
  assert.deepEqual((await get()).episodes[0].reasons, [])
  assert.deepEqual(errors, [])
  console.log('通过 · 明确排除、混合原因和主因、时间顺序、纠正与未知、SQLite 回读、摘要不泄露模型候选')
} finally {
  await browser?.close()
  server.close()
}
