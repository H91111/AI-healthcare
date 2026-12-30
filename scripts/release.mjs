import { execFileSync } from 'node:child_process'
import { mkdir, copyFile, writeFile, readFile, readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dailyCSV } from '../src/importer.ts'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
if (
  process.platform !== 'win32' ||
  process.arch !== 'x64' ||
  process.versions.node.split('.')[0] !== '24'
)
  throw new Error('请在 Windows x64 上使用 Node.js 24 构建便携版。')

const output = resolve('outputs')
const base = '奶蛙-v0.9.1'
const portable = join(output, base + '-Windows')
const start = '启动奶蛙.cmd'
const common = [
  'dist/index.html',
  'package.json',
  'scripts/start.mjs',
  'docs/wrist-samples.md',
  'docs/model-v06.md',
  'docs/model-v07.md',
  'docs/model-v08.md',
  'docs/model-v09.md',
  'docs/eval-v09.md',
  'docs/trial-guide.md',
  'server/index.mjs',
  'server/storage.mjs',
  'server/api.mjs',
  'server/schema.ts',
  'src/journey/types.ts',
  start,
  '使用说明.txt',
]
const winFiles = [...common, 'runtime/node.exe', 'runtime/LICENSE', '身体数据模板.csv']

// Only explicitly selected release assets are bundled. The data/ folder is never scanned.
for (const file of common) {
  const path = join(portable, file)
  await mkdir(dirname(path), { recursive: true })
  if (file === start || file.endsWith('.txt')) {
    const content = (await readFile(file, 'utf8')).replace(/\r?\n/g, '\r\n')
    await writeFile(path, file.endsWith('.txt') ? '\ufeff' + content : content)
  } else await copyFile(file, path)
}
await mkdir(join(portable, 'runtime'), { recursive: true })
await copyFile(process.execPath, join(portable, 'runtime/node.exe'))
await copyFile(join(dirname(process.execPath), 'LICENSE'), join(portable, 'runtime/LICENSE'))
await writeFile(join(portable, '身体数据模板.csv'), dailyCSV([]))

const src = new Set([
  ...common,
  'src/art/naiwa.png',
  'docs/naiwa-learning.png',
  '.gitignore',
  'README.md',
  'index.html',
  'vite.config.ts',
  'tsconfig.json',
  'package-lock.json',
])
for (const dir of ['scripts', 'docs', 'src', 'server', 'tests']) {
  for (const file of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || !/\.(ts|tsx|css|mjs|md)$/.test(file.name)) continue
    src.add(join(file.parentPath, file.name).replaceAll('\\', '/'))
  }
}
function pack(root, archive, files) {
  const env = {
    ...process.env,
    ZW_ROOT: root,
    ZW_ARCHIVE: archive,
    ZW_FILES: JSON.stringify([...files]),
  }
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', zipProgram], {
    env,
    windowsHide: true,
    stdio: 'inherit',
  })
  console.log('已校验', archive, files.length ?? files.size, '项')
}
const zipProgram = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$members = ConvertFrom-Json -InputObject $env:ZW_FILES
$zip = [IO.Compression.ZipArchive]::new([IO.File]::Open($env:ZW_ARCHIVE,[IO.FileMode]::Create),[IO.Compression.ZipArchiveMode]::Create,$false,[Text.Encoding]::UTF8)
try {
 foreach ($name in $members) {
   if ($name -match '(^/|^[A-Za-z]:|(^|/)[.][.](/|$)|(^|/)data/|[.]sqlite)') { throw $name }
   $file = Join-Path $env:ZW_ROOT $name
   [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file,$name)
 }
} finally { $zip.Dispose() }
$check = [IO.Compression.ZipFile]::OpenRead($env:ZW_ARCHIVE)
try {
 if ($check.Entries.Count -ne $members.Count) { throw 'File count mismatch' }
 foreach ($name in $members) {
  $entry = $check.GetEntry($name)
  $algorithm = [Security.Cryptography.SHA256]::Create()
  $stream = $entry.Open()
  $source = [IO.File]::OpenRead((Join-Path $env:ZW_ROOT $name))
  try {
    $hash = [Convert]::ToBase64String($algorithm.ComputeHash($stream))
    $expected = [Convert]::ToBase64String($algorithm.ComputeHash($source))
    if ($hash -ne $expected) { throw $name }
  } finally { $stream.Dispose(); $source.Dispose(); $algorithm.Dispose() }
 }
} finally { $check.Dispose() }
`

pack(portable, join(output, base + '-Windows.zip'), winFiles)
pack(process.cwd(), join(output, base + '-源码.zip'), src)
