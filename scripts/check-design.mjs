// Run after npm run build. JT_SHOTS optionally captures each viewport for visual review.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from '../server/index.mjs'

const views = [
  'journey',
  'reasons',
  'reasons/learning',
  'interests',
  'visit',
  'study',
  'care',
  'today',
  'insights',
  'tracking',
  'watch',
  'explore',
  'safety',
  'records',
  'profile',
  'preview',
]
const shots = process.env.JT_SHOTS
if (shots) await mkdir(shots, { recursive: true })

// Inspect computed paint, including generated decorations, gradients and SVG.
// Focus rings and native control accents can follow system preferences.
function inspect() {
  const issues = new Set()
  const root = document.documentElement
  if (root.scrollWidth > innerWidth + 1) issues.add('横向溢出 ' + root.scrollWidth + 'px')
  if (!document.title.includes('奶蛙')) issues.add('标题不含品牌名 ' + document.title)
  function check(node, style, pseudo = '') {
    if (style.display === 'none' || style.visibility !== 'visible' || +style.opacity === 0) return
    const properties = ['color', 'backgroundColor', 'backgroundImage', 'boxShadow', 'textShadow']
    for (const side of ['Left', 'Right', 'Top', 'Bottom']) {
      if (parseFloat(style['border' + side + 'Width'])) properties.push('border' + side + 'Color')
    }
    if (node instanceof SVGElement) {
      if (+style.fillOpacity) properties.push('fill')
      if (+style.strokeOpacity && parseFloat(style.strokeWidth)) properties.push('stroke')
      if (node.localName === 'stop' && +style.stopOpacity) properties.push('stopColor')
    }
    for (const prop of properties) {
      for (const match of style[prop].matchAll(/rgba?\(([^)]+)\)/g)) {
        const [r, g, b, a = 1] = match[1].split(',').map(Number)
        if (!a || (r === g && g === b)) continue
        const name = node.getAttribute('class') || node.parentElement?.getAttribute('class')
        issues.add([name || node.localName, pseudo, prop, match[0]].filter(Boolean).join(' '))
      }
    }
  }
  for (const node of document.querySelectorAll('*')) {
    // A gradient stop doesn't have a box of its own. Check its visible owner.
    const owner = node.localName === 'stop' ? node.ownerSVGElement : node
    if (!owner?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    check(node, getComputedStyle(node))
    if (node instanceof SVGElement) continue
    for (const pseudo of ['::before', '::after']) {
      const style = getComputedStyle(node, pseudo)
      if (!['none', 'normal'].includes(style.content)) check(node, style, pseudo)
    }
  }
  return [...issues]
}

const server = createServer({ dbPath: ':memory:' })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
let browser
const failures = []
try {
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  )
  const context = await browser.newContext({ locale: 'zh-CN', reducedMotion: 'reduce' })
  for (const view of views) {
    const preview = view === 'preview'
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    const report = (issue) => failures.push(view + ' · ' + issue)
    page.on('pageerror', (e) => report(e.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') report(msg.text())
    })
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.protocol === 'data:') return route.continue()
      if (url.origin !== base || (preview && url.pathname.startsWith('/api/'))) {
        report('意外请求 ' + url.pathname)
        return route.abort()
      }
      return route.continue()
    })
    try {
      await page.goto(base + (preview ? '/preview' : '/#' + view))
      const frame = () => page.frame({ url: base + '/frame#reasons/learning' })
      const target = preview ? frame() : page
      assert.ok(target, '预览未加载同源持续学习页面')
      await target.locator('.appRoot main').waitFor()
      if (view === 'reasons/learning' || preview) await target.locator('.cl-next h3').waitFor()
      if (!preview) {
        await target
          .locator('.nw-logo')
          .first()
          .evaluate(async (img) => {
            await img.decode()
            if (!img.naturalWidth || !img.src.startsWith('data:image/')) throw Error('本机标志缺失')
          })
      }
      for (const width of [1366, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 988 })
        await target.evaluate(async () => {
          await document.fonts.ready
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        })
        for (const doc of preview ? [page, target] : [target]) {
          for (const issue of await doc.evaluate(inspect)) report(width + 'px · ' + issue)
        }
        if (shots) {
          const path = join(shots, 'mono-' + view.replace('/', '-') + '-' + width + '.png')
          await page.screenshot({ path, animations: 'disabled' })
        }
      }
      if (view === 'watch') {
        const stroke = await target.locator('.wr-mini path').evaluate((el) => getComputedStyle(el).stroke)
        assert.equal(stroke, 'rgb(255, 255, 255)', '深色表盘的心率线应为白色')
      }
      if (view === 'journey') {
        const motion = page.getByRole('checkbox', { name: /背景动效/ })
        await page.getByRole('button', { name: '偏好与数据' }).click()
        assert.equal(await motion.isDisabled(), true)
        assert.equal(await motion.isChecked(), false)
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await page.getByText('控制粒子和线条的缓慢流动，更改立即生效').waitFor()
        assert.equal(await motion.isChecked(), true)
        await motion.uncheck()
        assert.equal(await page.evaluate(() => localStorage.getItem('naiwa.motion')), 'off')
        await page.reload()
        await page.getByRole('button', { name: '偏好与数据' }).click()
        assert.equal(await motion.isChecked(), false)
        await motion.check()
      }
      if (preview) {
        const before = await target.locator('.cl-next h3').innerText()
        const no = target.getByRole('button', { name: '没影响', exact: true })
        for (let i = 0; i < 3; i++) await no.click()
        assert.notEqual(await target.locator('.cl-next h3').innerText(), before, '模拟提示没有更新')
        await page.reload()
        assert.equal(await frame().locator('.cl-next h3').innerText(), before, '模拟提示未重置')
        assert.equal(await page.evaluate(() => localStorage.getItem('zhiwei.v4.demo')), null)
      }
    } catch (err) {
      report(err.message)
    } finally {
      await page.close()
    }
  }
  if (failures.length) throw new Error(failures.join('\n'))
  console.log('通过 · 15 个视图和同源预览，390 / 1366 像素宽度、黑白灰、品牌与嵌入隔离')
} finally {
  await browser?.close()
  server.close()
}
