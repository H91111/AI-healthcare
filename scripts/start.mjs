import { createServer } from '../server/index.mjs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const port = Number(process.env.ZHIWEI_PORT || 4179)
const url = 'http://127.0.0.1:' + port
const service = createServer()
service.once('error', (err) => {
  console.error(
    err.code === 'EADDRINUSE'
      ? port + ' 端口正在使用。如果知痛·拾趣已启动，请使用原来的窗口。'
      : '启动失败，请检查本机端口。',
  )
  process.exitCode = 1
})
service.listen(port, '127.0.0.1', () => {
  console.log('知痛·拾趣 v0.6 已启动  ' + url)
  console.log('使用期间请保留此窗口。关闭窗口或按 Ctrl+C 停止服务。')
  if (
    process.platform === 'win32' &&
    !process.argv.includes('--no-browser') &&
    process.env.ZHIWEI_NO_BROWSER !== '1'
  ) {
    const browser = spawn('explorer.exe', [url], { windowsHide: true, stdio: 'ignore' })
    browser.on('error', () => console.log('请复制上面的网址到浏览器。'))
    browser.unref()
  }
})
process.once('SIGINT', () => service.close())
