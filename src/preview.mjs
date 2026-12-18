import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parse, requireThat, saveJSON, sha, slug, snapshot } from './contract.mjs'
import { mimeFor, startServer } from './preview-worker.mjs'

const previewFile = () => resolve('.devdelivery', 'preview.json')
const idle = () => ({ running: false, shown: false })

function readRecord(path) {
  try {
    if (lstatSync(path).isFile()) return parse(path)
  } catch { /* The writer may have closed or replaced the request. */ }
  return null
}

function request() {
  const record = readRecord(previewFile())
  if (record?.version !== 1 || !slug(record.runId) || !/^[a-f0-9]{64}$/.test(record.candidate) ||
      !/^[a-f0-9-]{36}$/.test(record.nonce) || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/$/.test(record.url)) return null
  const { version, runId, candidate, nonce, url } = record
  return { version, runId, candidate, nonce, url }
}

function matches(view, other) {
  return other?.nonce === view.nonce && other.runId === view.runId && other.candidate === view.candidate
}

async function live(view) {
  if (!view) return false
  try {
    const result = await fetch(view.url + '__devdelivery', {
      redirect: 'error', signal: AbortSignal.timeout(1000)
    })
    return result.ok && matches(view, await result.json())
  } catch { return false }
}

function delivery(view) {
  const ack = readRecord(resolve('.devdelivery', 'preview-ack.json'))
  const shown = matches(view, ack) && ack.shown === true && typeof ack.method === 'string' && !!ack.method.trim()
  return { ...view, running: true, shown, ...(shown && { method: ack.method }) }
}

export async function previewStatus() {
  const view = request()
  return await live(view) && matches(view, request()) ? delivery(view) : idle()
}

// Serialize preview changes. An abandoned writer can be removed after its PID exits.
// Stopping the worker is done through the request file, never by killing a stored PID.
async function change(operation) {
  const dir = resolve('.devdelivery')
  mkdirSync(dir, { recursive: true })
  requireThat(lstatSync(dir).isDirectory(), '预览目录必须为本地普通目录')
  const lock = join(dir, 'preview.lock')
  if (existsSync(lock)) {
    const pid = readRecord(lock)?.pid
    if (Number.isSafeInteger(pid) && pid > 0) {
      try { process.kill(pid, 0) }
      catch (error) { if (error.code === 'ESRCH') rmSync(lock, { force: true }) }
    }
  }
  try { writeFileSync(lock, JSON.stringify({ pid: process.pid }), { flag: 'wx' }) }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('正在更新本地预览，请稍后再试')
    throw error
  }
  try { return await operation() } finally { rmSync(lock, { force: true }) }
}

async function release(view) {
  const wasLive = await live(view)
  rmSync(previewFile(), { force: true })
  rmSync(resolve('.devdelivery', 'preview-ack.json'), { force: true })
  if (wasLive) {
    const deadline = Date.now() + 3500
    do {
      await delay(80)
      if (!await live(view)) return true
    } while (Date.now() < deadline)
    throw new Error('原有预览未停止，请稍后再试')
  }
  return false
}

export function stopPreview() {
  return change(async () => ({ ...idle(), stopped: await release(request()) }))
}

// Serve an immutable copy of the web bundle. There is no URL-to-disk lookup.
function assets(directory) {
  requireThat(isAbsolute(directory), '预览需要绝对目录')
  const files = snapshot(directory)
  requireThat(files['index.html'], '缺少应用首页 index.html')
  const pages = new Map()
  for (const [name, digest] of Object.entries(files)) {
    if (!mimeFor(name)) continue
    const bytes = readFileSync(join(directory, name))
    requireThat(sha(bytes) === digest, '读取期间预览文件发生变化')
    pages.set('/' + name, bytes)
  }
  return pages
}

// Browser checks exercise the same server without touching the user's active preview.
export async function serveFixture(directory) {
  const view = { runId: 'fixture', candidate: '0'.repeat(64), nonce: randomUUID() }
  return startServer({ view, files: assets(resolve(directory)) })
}

async function start(view, files, port) {
  const child = fork(new URL('./preview-worker.mjs', import.meta.url), [], {
    detached: true, execArgv: [], serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    env: { SYSTEMROOT: process.env.SYSTEMROOT }
  })
  try {
    const address = await new Promise((resolveStart, reject) => {
      const timeout = setTimeout(() => reject(new Error('本地应用启动超时')), 10000)
      timeout.unref()
      child.once('exit', () => reject(new Error('本地预览进程意外退出')))
      child.once('error', reject)
      child.once('message', result => {
        clearTimeout(timeout)
        if (result.error) reject(new Error(result.error))
        else resolveStart(result.url)
      })
      child.send({ view, files, port })
    })
    const record = { version: 1, ...view, url: address }
    requireThat(await live(record), '应用未通过本地预览启动检查')
    saveJSON(previewFile(), record)
    return record
  } catch (error) {
    child.kill()
    throw error
  } finally {
    if (child.connected) child.disconnect()
    child.unref()
  }
}

export async function launchPreview({ runId, candidate, directory, waitMs = 8000 }) {
  requireThat(slug(runId) && /^[a-f0-9]{64}$/.test(candidate), '预览需要有效的运行编号和候选指纹')
  requireThat(Number.isSafeInteger(waitMs) && waitMs >= 0, '预览等待时间应为非负整数')
  const files = assets(directory)
  const view = await change(async () => {
    const old = request()
    await release(old)
    return start({ runId, candidate, nonce: randomUUID() }, files, old ? Number(new URL(old.url).port) : 0)
  })
  const end = Date.now() + waitMs
  while (Date.now() < end && !delivery(view).shown && matches(view, request())) {
    await delay(Math.min(100, end - Date.now()))
  }
  const status = await previewStatus()
  requireThat(matches(view, status), '应用预览已停止或被新任务替换')
  return status
}
