import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, cpSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, delimiter } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'
import { browserPath } from '../src/studio-browser.mjs'
import { launchPreview, previewStatus, stopPreview } from '../src/preview.mjs'
import { closePreview, openPreview } from '../.github/extensions/app-studio/panel.mjs'

async function fixture(t) {
  const original = process.cwd()
  const root = mkdtempSync(join(tmpdir(), 'studio canvas '))
  const workingDirectory = join(root, 'repo')
  mkdirSync(join(workingDirectory, 'web'), { recursive: true })
  process.chdir(workingDirectory)
  t.after(async () => {
    try { await stopPreview() } finally {
      process.chdir(original)
      rmSync(root, { recursive: true, force: true })
    }
  })
  writeFileSync('web/index.html', '<!doctype html><html><body>' +
    '<button onclick="this.textContent=42">Count</button></body></html>')
  const { runId, candidate, nonce, url } = await launchPreview({
    runId: 'studio', candidate: 'b'.repeat(64), directory: resolve('web'), waitMs: 0
  })
  const context = { workingDirectory, instanceId: nonce, input: { runId, candidate, nonce } }
  return { root, context, record: { version: 1, runId, candidate, nonce, url } }
}

async function interact(url) {
  assert.equal((await previewStatus()).shown, false)
  const browser = await chromium.launch({ executablePath: await browserPath(), headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 420, height: 650 } })
    page.setDefaultTimeout(5000)
    const [receipt] = await Promise.all([
      page.waitForResponse(r => r.url() === url && r.request().method() === 'POST'),
      page.goto(url)
    ])
    assert.equal(receipt.status(), 204)
    const button = page.frameLocator('iframe').getByRole('button')
    await button.click()
    assert.equal(await button.innerText(), '42')
    const status = await previewStatus()
    assert.equal(status.shown, true)
    assert.equal(status.method, 'copilot-canvas')
  } finally { await browser.close() }
}

test('Canvas 打开请求不会生成回执，可见应用加载后能操作，关闭后释放面板', async t => {
  const { context } = await fixture(t)
  const view = await openPreview(context)
  t.after(() => closePreview(context))
  assert.equal((await fetch(view.url, { method: 'POST' })).status, 403)
  await interact(view.url)
  closePreview(context)
  await assert.rejects(fetch(view.url, { signal: AbortSignal.timeout(1000) }))
})

test('Canvas 拒绝过期候选、外部地址和通过重定向返回的服务', async t => {
  const { context, record } = await fixture(t)
  const set = changes => writeFileSync('.devdelivery/preview.json', JSON.stringify({ ...record, ...changes }))
  const stale = { ...context.input, nonce: randomUUID() }
  await assert.rejects(openPreview({ ...context, input: stale }), /当前应用/)
  set({ url: 'https://example.invalid/' })
  await assert.rejects(openPreview(context), /当前应用/)
  const redirect = createServer((req, res) => res.writeHead(302, { Location: record.url + '__devdelivery' }).end())
  redirect.listen(0, '127.0.0.1')
  await once(redirect, 'listening')
  t.after(() => { redirect.close(); redirect.closeAllConnections() })
  try {
    set({ url: 'http://127.0.0.1:' + redirect.address().port + '/' })
    await assert.rejects(openPreview(context), /fetch failed/i)
  } finally { set({}) }
})

// Optional desktop SDK integration check. No prompt is sent and no user agent directory is used.
const sdkPath = process.env.APP_STUDIO_COPILOT_SDK
if (sdkPath) test('Copilot SDK 发现两个入口并通过原生 Canvas 协议展示应用', { timeout: 45000 }, async t => {
  const { CopilotClient, RuntimeConnection } = await import(pathToFileURL(join(sdkPath, 'index.js')).href)
  const { root, context } = await fixture(t)
  const { workingDirectory, instanceId, input } = context
  const baseDirectory = join(root, 'state')
  mkdirSync(baseDirectory)
  execFileSync('git', ['init', '--quiet', workingDirectory])
  for (const dir of ['agents', 'extensions/app-studio']) {
    cpSync(new URL('../.github/' + dir, import.meta.url), join(workingDirectory, '.github', dir), { recursive: true })
  }
  const cli = process.env.APP_STUDIO_COPILOT_CLI || process.env.PATH.split(delimiter)
    .map(dir => join(dir, process.platform === 'win32' ? 'copilot.exe' : 'copilot')).find(existsSync)
  assert.ok(cli, '请通过 APP_STUDIO_COPILOT_CLI 指定 Copilot CLI 的完整路径')
  const client = new CopilotClient({
    mode: 'coding-agent',
    runtime: RuntimeConnection.forSpawnedStdio({
      path: cli, workingDirectory, baseDirectory,
      env: { PATH: process.env.PATH, TMPDIR: tmpdir(), SYSTEMROOT: process.env.SYSTEMROOT,
        COPILOT_AUTO_UPDATE: 'false', COPILOT_TELEMETRY_DISABLED: 'true' }
    }),
    github: { useLoggedInUser: false }
  })
  let session
  try {
    await client.start()
    const { agents } = await client.rpc.agents.discover({ projectPaths: [workingDirectory], excludeHostAgents: true })
    const visible = agents.filter(a => a.source === 'project' && a.userInvocable !== false).map(a => a.displayName)
    assert.ok(visible.includes('DevDelivery') && visible.includes('App Studio'))
    session = await client.createSession({
      workingDirectory, configDirectory: baseDirectory, enableConfigDiscovery: true,
      filesystem: { trustWorkingDirectory: 'session' }, extensions: { enabled: true, sdkPath },
      extensionSources: { project: true, user: false, plugins: false, session: false },
      canvases: { requestRenderer: true }, execution: { maxToolTurns: 0 },
      experiments: { enableExperimentalMode: true }
    })
    await session.rpc.tools.initializeAndValidate()
    const { tools } = await session.rpc.tools.getCurrentMetadata()
    for (const name of ['list_canvas_capabilities', 'open_canvas']) assert.ok(tools.some(tool => tool.name === name))
    // Tool discovery can finish before the project extension joins the session.
    const deadline = Date.now() + 10000
    let selected
    while (!selected && Date.now() < deadline) {
      const { canvases } = await session.rpc.canvas.list()
      selected = canvases.find(c => c.canvasId === 'app-studio-preview')
      if (!selected) await delay(100)
    }
    assert.ok(selected, 'App Studio Preview did not register with the Copilot runtime')
    const { canvasId, extensionId } = selected
    const view = await session.rpc.canvas.open({ canvasId, extensionId, instanceId, input })
    await interact(view.url)
    await session.rpc.canvas.close({ instanceId, canvasId, extensionId })
    assert.equal((await session.rpc.canvas.listOpen()).openCanvases.length, 0)
  } finally {
    await session?.disconnect()
    await client.stop()
  }
})
