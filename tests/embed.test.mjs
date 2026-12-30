import assert from 'node:assert/strict'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createServer } from '../server/index.mjs'

// Supply a fixed HTML fixture so these header checks can run before npm run build.
async function start(t, file = '../index.html') {
  const server = createServer({
    dbPath: ':memory:',
    htmlPath: fileURLToPath(new URL(file, import.meta.url)),
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = 'http://127.0.0.1:' + server.address().port
  return (path, options) => fetch(base + path, options)
}

test('仅专用演示页允许同源嵌入，首页、预览容器和账户接口仍拒绝嵌入', async (t) => {
  const get = await start(t)
  for (const path of ['/', '/index.html', '/?frame=1', '/api/session', '/preview']) {
    const response = await get(path)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('x-frame-options'), 'DENY')
  }
  const preview = await get('/preview')
  assert.match(preview.headers.get('content-security-policy'), /frame-src 'self'/)
  const html = await preview.text()
  assert.match(html, /奶蛙——一款基于个人反馈与活动记录的 AI 健康陪伴工具 · 嵌入演示/)
  assert.match(html, /<iframe title="奶蛙 · 模拟档案"/)
  assert.match(html, /\/frame#/)
  assert.match(html, /reasons\/learning/)
  for (const method of ['GET', 'HEAD']) {
    const response = await get('/frame', { method })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN')
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin')
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const policy = response.headers.get('content-security-policy')
    assert.match(policy, /frame-ancestors 'self';/)
    assert.match(policy, /connect-src 'none';/)
    assert.match(policy, /form-action 'none';/)
    assert.equal(await response.text(), method === 'HEAD' ? '' : await (await get('/')).text())
  }
})

test('预览和演示入口沿用本机来源检查，非读取请求和缺失页面不放宽嵌入限制', async (t) => {
  const get = await start(t, '../missing-frame-fixture.html')
  for (const path of ['/preview', '/frame']) {
    const denied = await get(path, { headers: { origin: 'https://example.org' } })
    assert.equal(denied.status, 403)
    assert.equal(denied.headers.get('x-frame-options'), 'DENY')
    const post = await get(path, { method: 'POST' })
    assert.equal(post.status, 404)
    assert.equal(post.headers.get('x-frame-options'), 'DENY')
  }
  const missing = await get('/frame')
  assert.equal(missing.status, 503)
  assert.equal(missing.headers.get('x-frame-options'), 'DENY')
})
