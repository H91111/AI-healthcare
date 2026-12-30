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
  await q('.st-report').waitFor()
  await act('模拟评测')
  await q('.st-picker button').filter({ hasText: '担心再痛' }).click()
  assert.match(await q('.st-report').innerText(), /合成样本/)
  assert.match(await q('.st-stats').innerText(), /0\.473/)
  await snap('study')
  await widths('study')
  await act('我的试用')
  assert.equal(await q('.st-check').count(), 0)
  await act('登录后开始试用')
  await act('还没有账户？立即注册')
  const password = randomUUID()
  for (const [key, val] of Object.entries({ username: '试用测试', password, repeat: password }))
    await q('[name=' + key + ']').fill(val)
  await act('注册并登录')
  await q('.jt-return a').click()
  const study = () => q('.jt-nav a[href="#study"]').click()
  await study()
  assert.ok(await page.getByRole('button', { name: '开启试用' }).isDisabled())
  await q('.st-check input').check()
  await act('开启试用')
  await q('.st-banner a').click()
  const add = async () => {
    await q('.jt-copy button.jt-main').click()
    await q('[name=activity]').fill('私人篮球')
    await q('[name=start]').fill('00:00')
    await q('[name=conflict]').check()
    await act('没去')
    await act('下一步')
  }
  await add()
  await q('.trial-capture').waitFor()
  assert.equal(await q('[name=note]').count(), 0)
  await act('时间冲突 有影响')
  await act('当时不适 没影响')
  await snap('blind')
  await widths('blind')
  await act('确认并继续')
  await q('[name=note]').fill('不应分享的测试备注')
  await act('保存记录')
  await q('dialog').waitFor({ state: 'hidden' })
  const trial = (await get()).episodes[0].trial
  assert.deepEqual(trial.yes, ['时间冲突'])
  assert.deepEqual(trial.no, ['当时不适'])
  await study()
  await page.reload()
  await q('.st-export').waitFor()
  await snap('study-account')
  await act('预览试用文件')
  const body = await q('pre').innerText()
  assert.doesNotMatch(body, /私人篮球|测试备注|试用测试|updatedAt|createdAt|day|时刻/)
  const payload = JSON.parse(body)
  assert.equal(payload.samples.length, 1)
  assert.equal(payload.samples[0].features.length, 20)
  const dl = page.waitForEvent('download')
  await act('确认下载试用 JSON')
  const downloaded = await dl
  assert.ok(downloaded.suggestedFilename().startsWith('trial-'))
  await act('团队验证')
  const imp = q('[type=file]')
  await imp.setInputFiles(await downloaded.path())
  await q('.st-report').waitFor()
  assert.match(await q('.st-stats').innerText(), /1 个编号/)
  await imp.setInputFiles(await downloaded.path())
  await q('.st-warning').waitFor()
  assert.match(await q('.st-warning').innerText(), /重复/)
  await widths('team')
  await act('清空')
  assert.equal(await q('.st-report').count(), 0)
  await act('我的试用')
  await act('暂停采集')
  await q('.st-banner').filter({ hasText: '试用已暂停' }).waitFor()
  await q('.jt-nav a[href="#journey"]').click()
  await add()
  await q('[name=note]').waitFor()
  assert.equal(await q('.trial-capture').count(), 0)
  await act('保存记录')
  await q('dialog').waitFor({ state: 'hidden' })
  await study()
  await act('恢复试用')
  await q('.st-banner a').waitFor()
  page.once('dialog', (d) => d.accept())
  await act('退出试用')
  await q('.st-check').waitFor()
  const data = await get()
  assert.equal(data.study, undefined)
  assert.equal(data.episodes.length, 2)
  assert.ok(data.episodes.every((e) => !e.trial))
  assert.ok(data.episodes.some((e) => e.reasons.includes('时间冲突')))
  assert.deepEqual(errors, [])
  console.log('通过 · 合成数据隔离、试用需主动同意、提示前独立作答、最小化导出与重复拦截、暂停与撤回')
} finally {
  await browser?.close()
  server.close()
}
