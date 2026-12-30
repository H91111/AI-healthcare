import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'
import { createServer } from '../server/index.mjs'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { parseBackup } from '../src/importer.ts'

const srv = createServer({ dbPath: ':memory:' })
srv.listen(0, '127.0.0.1')
await once(srv, 'listening')
const base = 'http://127.0.0.1:' + srv.address().port
let browser
try {
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  )
  const context = await browser.newContext({ viewport: { width: 1366, height: 915 }, locale: 'zh-CN' })
  const page = await context.newPage()
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await context.route('**/*', (r) => {
    if (new URL(r.request().url()).origin === base || r.request().url().startsWith('data:'))
      return r.continue()
    errors.push('Unexpected request: ' + r.request().url())
    return r.abort()
  })
  const q = (s) => page.locator(s)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const nav = (name) => page.getByRole('link', { name, exact: true }).click()
  const fill = (name, value) => q('dialog [name=' + name + ']').fill(value)
  const closed = () => q('dialog').waitFor({ state: 'hidden' })
  const snap = async (name) => {
    if (process.env.JT_SHOTS) await page.screenshot({ path: join(process.env.JT_SHOTS, name + '.png') })
  }
  const compact = async (name) => {
    for (const width of [390, 320, 768]) {
      await page.setViewportSize({ width, height: 842 })
      if (width === 390) await snap(name + 'M')
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth + 1 &&
            [...document.querySelectorAll('dialog')].every((d) => d.scrollWidth <= d.clientWidth + 1),
        ),
        name + ' overflow ' + width,
      )
    }
    await page.setViewportSize({ width: 1366, height: 915 })
  }
  const session = async () => (await (await context.request.get(base + '/api/session')).json()).profile
  await page.goto(base)
  await q('.jt-row').first().waitFor()
  await snap('home')
  await compact('home')
  assert.equal(await q('.jt-row').count(), 7)
  assert.equal(await q('.jt-ring b').innerText(), '5')
  await q('.jt-row').filter({ hasText: '提前结束' }).click()
  await q('.jt-compare').waitFor()
  await snap('compare')
  assert.match(await q('dialog').innerText(), /0.33/)
  await click('试试和队友在线挑照片')
  assert.equal(await q('dialog [name=activity]').inputValue(), '摄影')
  await click('关闭')
  await q('.jt-row').filter({ hasText: '时间冲突' }).last().click()
  await click('换个时间，另建一条计划')
  assert.equal(await q('dialog [name=activity]').inputValue(), '篮球')
  await click('关闭')
  await click('模拟手表')
  await click('记不适')
  await click('撤销标记')
  await click('记不适')
  await click('模拟提前结束，补充记录')
  await click('下一步')
  await fill('site', '右膝')
  await click('当时不适')
  await click('保存记录')
  await closed()
  assert.equal(await q('.jt-row').count(), 8)
  page.on('dialog', (d) => d.accept())
  await click('重置示例')
  await page.getByText('演示案例已恢复', { exact: true }).waitFor()
  assert.equal(await q('.jt-row').count(), 7)
  await nav('兴趣档案')
  await compact('interests')
  await click('添加兴趣')
  await fill('name', '阅读')
  await fill('goal', '和同学聊聊喜欢的书')
  await click('保存兴趣')
  await closed()
  await q('.jt-interestGrid').getByText('阅读', { exact: true }).waitFor()
  await nav('康复安排')
  await compact('care')
  await click('选择 20:00')
  await button('暂停并反馈').waitFor()
  await nav('就诊摘要')
  await compact('visit')
  await snap('visit')
  assert.match(await q('.jt-paper').innerText(), /4 次变化中，有 3 次/)
  assert.doesNotMatch(await q('.jt-paper').innerText(), /事后补记|临时补课|和同学聊聊/)
  await page.getByLabel('不适详情原文').check()
  assert.match(await q('.jt-paper').innerText(), /事后补记/)
  await page.emulateMedia({ media: 'print' })
  assert.equal(await q('.jt-controls').isVisible(), false)
  assert.ok((await page.pdf({ format: 'A4' })).length > 2000)
  await page.emulateMedia({ media: 'screen' })
  console.log('通过 · 七场球、相似场次、模拟手表、兴趣、康复和脱敏打印')
  await click('登录 / 注册')
  await click('还没有账户？立即注册')
  const pwd = randomUUID()
  for (const [k, v] of Object.entries({ username: '手记体验账户', password: pwd, repeat: pwd }))
    await q('[name=' + k + ']').fill(v)
  await click('注册并登录')
  await button('编辑基础资料').waitFor()
  await q('.jt-return a').click()
  await q('.jt-empty').waitFor()
  await button('记录活动').first().click()
  await compact('plan')
  await fill('activity', '篮球')
  await fill('start', '00:00')
  await fill('minutes', '50')
  await click('保存计划')
  await closed()
  await q('.jt-row').click()
  await click('更新进展')
  await click('缩短')
  await click('下一步')
  await fill('actual', '20')
  await click('不适')
  await fill('site', '右膝')
  await fill('intensity', '3')
  await fill('note', '赶实验，膝盖也不舒服')
  await compact('form')
  await snap('editor')
  await click('时间冲突')
  await click('当时不适')
  await click('保存记录')
  await closed()
  await page.reload()
  await q('.jt-row').waitFor()
  const before = await session()
  const rows = before.journey.episodes
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0].reasons, ['时间冲突', '当时不适'])
  assert.equal(rows[0].pain.intensity, 3)
  assert.deepEqual(rows[0].snapshot.hints, [])
  await click('模拟手表')
  await click('记不适')
  assert.equal(await button('模拟提前结束，补充记录').count(), 0)
  await click('关闭')
  await nav('健康中心')
  await nav('我的档案')
  await click('导出备份')
  const downloading = page.waitForEvent('download')
  await page.getByText('完整备份 · JSON').click()
  const download = await downloading
  const backup = parseBackup(await readFile(await download.path(), 'utf8'))
  assert.deepEqual(backup.journey, before.journey)
  await click('关闭')
  await q('.jt-return a').click()
  await q('.jt-row').click()
  await click('删除')
  await q('.jt-empty').waitFor()
  assert.equal((await session()).journey.episodes.length, 0)
  assert.deepEqual(errors, [])
  console.log('通过 · 注册隔离、编辑、重启回读、原因确认、备份和删除')
} finally {
  await browser?.close()
  srv.close()
}
