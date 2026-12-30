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

  const route = base + '/#reasons/learning'
  await page.goto(route)
  const prediction = () => q('.cl-next h3').innerText()
  assert.match(await prediction(), /^下次提示核对/)
  await act('不确定')
  assert.match(await q('.cl-next').innerText(), /不更新这项判断/)
  await act('撤销一次')
  for (let i = 0; i < 3; i++) await act('没影响')
  assert.match(await prediction(), /不主动提示/)
  assert.match(await q('.cl-next p').innerText(), /近 3 次中，0 次有影响、3 次没影响/)
  await widths('learning9')
  await snap('learning9')
  await act('撤销一次')
  assert.match(await prediction(), /^下次提示核对/)
  await act('重置')
  assert.match(await q('.cl-actions').innerText(), /0 \/ 20/)
  await act('模拟推演')
  await act('持续学习')
  assert.equal(page.url(), route)
  assert.equal(await q('.cl-items button').count(), 6)
  await act('登录 / 注册')
  await act('还没有账户？立即注册')
  const password = randomUUID()
  for (const [key, val] of Object.entries({ username: '反馈更正', password, repeat: password }))
    await q('[name=' + key + ']').fill(val)
  await act('注册并登录')
  await q('.jt-return a').click()
  await q('.jt-copy button.jt-main').click()
  await q('[name=activity]').fill('羽毛球')
  await q('[name=start]').fill('00:00')
  await q('[name=conflict]').check()
  await act('没去')
  await act('下一步')
  await act('担心再痛')
  await act('保存记录')
  await q('dialog').waitFor({ state: 'hidden' })
  const saved = (await get()).episodes[0]
  assert.deepEqual(saved.snapshot.reference, ['时间冲突'])
  assert.deepEqual(saved.snapshot.hints, ['时间冲突'])
  await page.goto(route)
  assert.match(await q('.cl-entry').innerText(), /漏报/)
  const record = () => q('.cl-entry').innerText()
  const counts = () => q('.cl-counts b').allTextContents()
  assert.deepEqual(await counts(), ['1', '0'])
  assert.match(await q('.cl-metrics table').innerText(), /100.0%/)
  await q('.cl-metrics input').check()
  assert.equal(await q('.cl-metrics table').count(), 0)
  await q('.cl-metrics input').uncheck()
  await act('时间冲突')
  assert.deepEqual(await counts(), ['0', '0'])
  await act('担心再痛')
  await widths('feedback9')
  await snap('feedback9')
  await act('排除整条')
  await q('.cl-entry').getByText('已排除整条').waitFor()
  await page.reload()
  assert.match(await record(), /已排除整条/)
  assert.equal((await get()).episodes[0].skipLearning, true)
  assert.deepEqual(await counts(), ['0', '0'])
  await act('恢复学习')
  await q('.cl-entry').getByText('漏报').waitFor()
  await act('更正')
  await act('下一步')
  await q('dialog').getByRole('button', { name: '担心再痛', exact: true }).click()
  await q('.ra-toggle').filter({ hasText: '明确没影响' }).click()
  await act('排除担心再痛')
  await q('dialog').getByRole('button', { name: '时间冲突', exact: true }).click()
  await act('保存记录')
  await q('dialog').waitFor({ state: 'hidden' })
  await page.reload()
  await page.goto(route)
  assert.match(await record(), /正确未提示/)
  assert.deepEqual(await counts(), ['0', '1'])
  const updated = (await get()).episodes[0]
  assert.deepEqual(updated.snapshot, saved.snapshot)
  assert.equal(updated.skipLearning, undefined)
  assert.deepEqual(updated.denied, ['担心再痛'])
  assert.deepEqual(errors, [])
  console.log('通过 · 独立模拟反转、撤销、未知反馈、六种视宽、个人误报漏报、排除恢复与更正后保留原预测')
} finally {
  await browser?.close()
  server.close()
}
