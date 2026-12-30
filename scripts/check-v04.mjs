// Browser regression suite. Run against a local build and a disposable in-memory DB.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'
import { createServer } from '../server/index.mjs'

const server = createServer({ dbPath: ':memory:' })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  )
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === base || url.protocol === 'data:') return route.continue()
    errors.push('Unexpected external request to ' + url.origin)
    return route.abort()
  })
  page.setDefaultTimeout(10000)
  const find = (selector) => page.locator(selector)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const link = (name) => page.getByRole('link', { name, exact: true }).click()
  const fill = (name, value) => find('[name=' + name + ']').fill(value)
  const saved = () => find('dialog').waitFor({ state: 'hidden' })
  const session = async () => (await context.request.get(base + '/api/session')).json()
  const narrow = async () => {
    await page.setViewportSize({ width: 320, height: 844 })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      page.url(),
    )
    await page.setViewportSize({ width: 1280, height: 900 })
  }
  await page.goto(base + '/#tracking')
  await find('.ft-candidates button').last().click()
  await click('设置提醒')
  await click('保存提醒')
  await saved()
  await link('今日概览')
  await find('.ft-notice').click()
  await button('管理提醒').waitFor()
  for (const condition of ['相近条件', '条件不同']) {
    await click('记录复测')
    await fill('rhr', '70')
    await find('[name=condition]').selectOption(condition)
    await click('保存复测')
    await saved()
  }
  await button('设置提醒').waitFor()
  assert.match(await find('.ft-result').innerText(), /不判断变化方向/)
  assert.equal(await find('.ft-plot line').count(), 1)
  await find('.ft-trend select').selectOption('sleep')
  assert.equal(await find('.ft-absent').count(), 2)
  await narrow()
  await click('结束跟踪')
  await find('[name=outcome]').selectOption('已完成核对')
  await click('确认结束')
  await saved()
  await page.reload()
  assert.match(await find('.ft-result').innerText(), /已完成核对/)
  console.log('通过 · 首测、提醒、条件差异、趋势与归档')

  await link('我的档案')
  await click('还没有账户？立即注册')
  const password = randomUUID()
  await fill('username', '临时测试用户')
  await fill('password', password)
  await fill('repeat', password)
  await click('注册并登录')
  await button('编辑基础资料').waitFor()
  await link('状态分析')
  await click('录入数据')
  await fill('rhr', '83')
  await click('保存数据')
  await saved()
  await click('开始跟踪')
  await click('记录复测')
  await fill('rhr', '69')
  await click('保存复测')
  await saved()
  const before = await session()
  assert.equal(before.profile.days[0].rhr, 83)
  assert.equal(before.profile.followUps.length, 1)
  assert.equal(before.profile.followUps[0].retests[0].values.rhr, 69)
  await link('模拟手表')
  await click('多项偏离')
  await click('模拟复测')
  for (const [choice, expected] of [
    ['读数回落', /68/],
    ['仍有偏离', /83/],
    ['信号不稳', /未获得有效/],
  ]) {
    await click(choice)
    await click('快进到结果')
    await button('重新复测').waitFor()
    assert.match(await find('.wt-panel').innerText(), expected)
  }
  await narrow()
  assert.deepEqual(await session(), before)
  console.log('通过 · 个人记录、演示隔离和三段模拟手表复测')

  await link('进入安全演练')
  await page.getByLabel('模拟接收端离线').check()
  await click('模拟 SOS')
  await click('恢复连接并重试')
  await click('模拟未响应')
  await click('改用备用联系人')
  await click('模拟联系人确认')
  await click('模拟通话接通')
  await narrow()
  await click('结束模拟通话')
  await find('.sf-log').first().filter({ hasText: '模拟通话已结束' }).waitFor()
  const after = await session()
  assert.deepEqual(after.profile.followUps, before.profile.followUps)
  const events = after.profile.events.map((e) => e.title)
  assert.ok(events.some((x) => x.includes('未送达')))
  assert.ok(events.some((x) => x.includes('备用联系人已确认')))
  assert.ok(events.some((x) => x.includes('备用联系人的模拟通话已接通')))
  assert.deepEqual(errors, [])
  console.log('通过 · 模拟离线、重试、备用联系人、确认及模拟通话，全程无外部请求')
} finally {
  await browser?.close()
  server.close()
}
