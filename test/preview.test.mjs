import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync, symlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { launchPreview, previewStatus, serveFixture, stopPreview } from '../src/preview.mjs'
import { parse, saveJSON } from '../src/contract.mjs'

const launcher = new URL('../src/preview.mjs', import.meta.url)
const request = '.devdelivery/preview.json'
const receipt = '.devdelivery/preview-ack.json'
const candidate = 'a'.repeat(64)
function fixture(t) {
  const previous = process.cwd()
  const root = mkdtempSync(join(tmpdir(), 'dd preview '))
  process.chdir(root)
  t.after(async () => {
    try { await stopPreview() } finally {
      process.chdir(previous)
      rmSync(root, { recursive: true, force: true })
    }
  })
  mkdirSync('web/assets', { recursive: true })
  writeFileSync('web/index.html', '<html><head></head><body><h1>Workshop</h1></body></html>')
  writeFileSync('web/assets/theme.css', 'h1 { color: navy }')
  return { runId: 'workshop', candidate, directory: resolve('web'), waitMs: 0 }
}

test('浏览器验收使用独立端口，保留用户当前预览与进程信号处理', async t => {
  const input = fixture(t)
  const origin = process.cwd()
  const signals = process.listenerCount('SIGTERM')
  const site = await serveFixture(input.directory)
  t.after(site.close)
  assert.equal(process.cwd(), origin)
  assert.equal(process.listenerCount('SIGTERM'), signals)
  assert.equal(existsSync('.devdelivery'), false)
  const user = await launchPreview(input)
  assert.notEqual(site.url, user.url)
  assert.equal(await (await fetch(site.url)).text(), await (await fetch(user.url)).text())
  await site.close()
  await assert.rejects(fetch(site.url))
  assert.deepEqual(await previewStatus(), user)
})

test('命令结束后仍可访问已冻结的应用，停止后原地址不再响应', async t => {
  const input = fixture(t)
  writeFileSync('web/cli.test.mjs', '// unrelated')
  writeFileSync('web/task.json', '{}')
  writeFileSync('web/build.log', 'not a web asset')
  const result = spawnSync(process.execPath, ['--input-type=module', '-e',
    'import { launchPreview } from ' + JSON.stringify(launcher.href) +
    '\nconsole.log(JSON.stringify(await launchPreview(' + JSON.stringify(input) + ')))'
  ], { encoding: 'utf8', timeout: 10000 })
  assert.equal(result.status, 0, result.stderr)
  const view = JSON.parse(result.stdout)
  assert.match(view.url, /^http:\/\/127\.0\.0\.1:\d+\/$/)
  assert.equal(view.shown, false)
  assert.deepEqual(await previewStatus(), view)
  assert.deepEqual(await (await fetch(view.url + '__devdelivery')).json(),
    { runId: input.runId, nonce: view.nonce, candidate })
  writeFileSync('web/index.html', '<h1>next edit</h1>')
  const html = await (await fetch(view.url)).text()
  assert.match(html, /<h1>Workshop<\/h1>/)
  assert.match(html, /src="\/__devdelivery-ready\.js"/)
  const script = await (await fetch(view.url + '__devdelivery-ready.js')).text()
  assert.ok(script.includes(view.nonce))
  const css = await fetch(view.url + 'assets/theme.css?v=1')
  assert.match(css.headers.get('content-type'), /^text\/css/)
  assert.match(await css.text(), /navy/)
  const route = await fetch(view.url + 'items/1', { headers: { accept: 'text/html' } })
  assert.equal(await route.text(), html)
  for (const name of ['cli.test.mjs', 'task.json', 'build.log', '.devdelivery/preview.json', 'missing.js']) {
    assert.equal((await fetch(view.url + name)).status, 404, name)
  }
  assert.equal((await stopPreview()).stopped, true)
  assert.equal((await previewStatus()).running, false)
  await assert.rejects(fetch(view.url))
  assert.equal((await stopPreview()).stopped, false)
})

test('旧版和错误版本的回执不能确认新窗口，新候选优先沿用原地址', async t => {
  const input = fixture(t)
  const first = await launchPreview(input)
  const second = await launchPreview({ ...input, candidate: 'b'.repeat(64), waitMs: 20 })
  assert.equal(first.url, second.url)
  assert.notEqual(first.nonce, second.nonce)
  const ack = { ...second, shown: true, method: 'test-view' }
  for (const bad of [{ nonce: first.nonce }, { candidate: first.candidate }, { runId: 'other' }, { shown: false }]) {
    saveJSON(receipt, { ...ack, ...bad })
    assert.equal((await previewStatus()).shown, false)
  }
  saveJSON(receipt, ack)
  assert.deepEqual(await previewStatus(), ack)
})

test('等待匹配的视图回执，无效发布不能中断已展示的应用', async t => {
  const input = fixture(t)
  const show = launchPreview({ ...input, waitMs: 5000 })
  const deadline = Date.now() + 4000
  while (!(await previewStatus()).running && Date.now() < deadline) await delay(50)
  saveJSON(receipt, { ...parse(request), shown: true, method: 'test-view' })
  const displayed = await show
  assert.equal(displayed.shown, true)
  assert.equal(displayed.method, 'test-view')
  await assert.rejects(launchPreview({ ...input, directory: resolve('web/assets') }), /index\.html/)
  if (process.platform !== 'win32') {
    symlinkSync(resolve('web/index.html'), 'web/assets/link.html')
    await assert.rejects(launchPreview(input), /普通文件/)
  }
  assert.deepEqual(await previewStatus(), displayed)
})
