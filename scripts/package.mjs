import { readFile, writeFile, mkdir } from 'node:fs/promises'

const html = await readFile('dist/index.html', 'utf8')
const licenses = await readFile('dist/.vite/license.md', 'utf8')
const notice =
  '<script type="text/plain" id="open-source-licenses">\n' +
  licenses.replaceAll('</script', '<\\/script') +
  '\n</script>'
const result = html.replace('</body>', () => notice + '\n</body>')
await mkdir('outputs', { recursive: true })
await writeFile('outputs/知微守护.html', result)
await writeFile('dist/index.html', result)
