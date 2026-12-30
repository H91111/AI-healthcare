import { createServer as httpServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApi, ClientError } from './api.mjs'
import { openStore } from './storage.mjs'

const limit = 8 * 1024 * 1024
const entry = fileURLToPath(import.meta.url)

// Keep the preview independent of the signed-in app and its API. Only a hash
// pointing at a known view can change the starting page inside the frame.
const preview = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>奶蛙——一款基于个人反馈与活动记录的 AI 健康陪伴工具 · 嵌入演示</title>
  <style>
    html, body, iframe { margin: 0; width: 100%; height: 100%; border: 0 }
    body { overflow: hidden; background: #f5f5f5 }
    iframe { display: block }
  </style>
</head>
<body>
  <iframe title="奶蛙 · 模拟档案" referrerpolicy="no-referrer"></iframe>
  <script>
    const routes = new Set([
      'journey', 'interests', 'care', 'visit', 'reasons', 'reasons/learning', 'study',
      'today', 'records', 'explore', 'safety', 'insights', 'watch', 'tracking'
    ])
    function openView() {
      const view = location.hash.slice(1)
      document.querySelector('iframe').src = '/frame#' + (routes.has(view) ? view : 'reasons/learning')
    }
    openView()
    window.addEventListener('hashchange', openView)
  </script>
</body>
</html>`

async function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? ''))
    throw new ClientError(415, '请提交 JSON 格式的数据。')
  const tooLarge = new ClientError(413, '单次提交不能超过 8 MiB。')
  if (Number(req.headers['content-length']) > limit) throw tooLarge
  const chunks = []
  let length = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > limit) throw tooLarge
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {}
  throw new ClientError(400, '请求内容必须是有效的 JSON 对象。')
}

function checkLocalOrigin(req) {
  const { host, origin } = req.headers
  const ports = [req.socket.localPort, 5173]
  const local = ports.some((port) => host === '127.0.0.1:' + port || host === 'localhost:' + port)
  if (
    !local ||
    (origin && origin !== 'http://' + host) ||
    req.headers['sec-fetch-site'] === 'cross-site'
  )
    throw new ClientError(403, '只允许本机应用访问。')
}

function json(res, status, result) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(result))
}

export function createServer({
  dbPath = process.env.ZHIWEI_DB || resolve('data/zhiwei.sqlite'),
  htmlPath = join(dirname(entry), '..', 'dist', 'index.html'),
} = {}) {
  const store = openStore(dbPath)
  const api = createApi(store)
  const server = httpServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    try {
      checkLocalOrigin(req)
      const path = req.url.split('?')[0]
      const read = req.method === 'GET' || req.method === 'HEAD'
      if (read && path === '/preview') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "frame-ancestors 'none'; frame-src 'self'; base-uri 'none'",
        })
        res.end(preview)
        return
      }
      if (read && (path === '/' || path === '/index.html' || path === '/frame')) {
        let data
        try {
          data = await readFile(htmlPath)
        } catch {
          throw new ClientError(503, '未找到页面文件，请先运行 npm run build。')
        }
        if (path === '/frame') {
          res.setHeader('X-Frame-Options', 'SAMEORIGIN')
          res.setHeader(
            'Content-Security-Policy',
            "frame-ancestors 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'",
          )
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(data)
        return
      }
      if (path === '/favicon.ico') {
        res.writeHead(204)
        res.end()
        return
      }
      if (!path.startsWith('/api/')) throw new ClientError(404, '页面不存在。')
      const body = req.method === 'GET' ? {} : await readBody(req)
      json(res, 200, await api(req.method + ' ' + path, body, req, res))
    } catch (error) {
      if (!req.complete) req.resume()
      res.removeHeader('Set-Cookie')
      if (error instanceof ClientError) json(res, error.status, { error: error.message })
      else {
        console.error('本机服务处理请求失败', error.code ?? error.name)
        json(res, 500, { error: '本机服务暂时无法完成操作，请检查数据库后重试。' })
      }
    }
  })
  server.once('close', store.close)
  return server
}

if (process.argv[1] && resolve(process.argv[1]) === entry) {
  const port = Number(process.env.ZHIWEI_PORT || 4177)
  const server = createServer()
  server.on('error', (error) => {
    console.error(
      error.code === 'EADDRINUSE' ? '端口已被占用，请检查是否已启动奶蛙。' : '服务启动失败。',
    )
    process.exitCode = 1
  })
  server.listen(port, '127.0.0.1', () => {
    console.log('奶蛙已启动 http://127.0.0.1:' + server.address().port)
  })
}
