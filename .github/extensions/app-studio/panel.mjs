import { randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'

const panels = new Map()
const repo = fileURLToPath(new URL('../../../', import.meta.url))
const matches = (a, b) => a && b && a.runId === b.runId && a.candidate === b.candidate && a.nonce === b.nonce

function current(dir, input) {
  const file = join(dir, 'preview.json')
  if (!lstatSync(dir).isDirectory() || !lstatSync(file).isFile()) throw Error('预览请求无效')
  const record = JSON.parse(readFileSync(file, 'utf8'))
  if (record?.version !== 1 || typeof record.runId !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(record.runId) ||
      typeof record.candidate !== 'string' || !/^[a-f0-9]{64}$/.test(record.candidate) ||
      typeof record.nonce !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(record.nonce) ||
      typeof record.url !== 'string' || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/$/.test(record.url) ||
      !matches(input, record)) throw Error('请使用当前应用的预览信息')
  return record
}

async function verify(dir, input) {
  const record = current(dir, input)
  const response = await fetch(record.url + '__devdelivery', {
    redirect: 'error', signal: AbortSignal.timeout(2000)
  })
  if (!response.ok || !matches(record, await response.json()) || current(dir, record).url !== record.url) {
    throw Error('应用服务与预览请求不一致')
  }
  return record
}

// Only a visible canvas with a matching message from the embedded app can acknowledge it.
function render(url, nonce) {
  const frame = document.querySelector('iframe')
  let loaded = false
  function confirm() {
    if (!loaded || document.visibilityState !== 'visible' || !frame.clientWidth || !frame.clientHeight) return
    loaded = false
    fetch(location.pathname, { method: 'POST' }).catch(() => {})
  }
  window.addEventListener('message', event => {
    if (event.source === frame.contentWindow && event.origin === new URL(url).origin &&
        event.data?.type === 'devdelivery-ready' && event.data.nonce === nonce) {
      loaded = true
      requestAnimationFrame(confirm)
    }
  })
  document.addEventListener('visibilitychange', confirm)
  window.addEventListener('resize', confirm)
  frame.src = url
}

export function closePreview({ instanceId }) {
  const server = panels.get(instanceId)
  if (!server) return
  panels.delete(instanceId)
  server.close()
  server.closeAllConnections()
}

export async function openPreview({ workingDirectory = repo, instanceId, input }) {
  const dir = join(workingDirectory, '.devdelivery')
  const { runId, candidate, nonce, url } = await verify(dir, input)
  const path = '/' + randomUUID()
  const source = '(' + render.toString() + ')(' + JSON.stringify(url) + ',' + JSON.stringify(nonce) + ')'
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>App Studio</title><style>body{margin:0}iframe{display:block;border:0;width:100vw;height:100vh}</style></head>' +
    '<body><iframe title="App Studio"></iframe><script>' + source + '</script></body></html>'

  const server = createServer(async (req, res) => {
    const host = '127.0.0.1:' + req.socket.localPort
    if (req.headers.host !== host || req.url !== path) return res.writeHead(404).end()
    if (req.method === 'GET') {
      const csp = "default-src 'none'; frame-src " + new URL(url).origin +
        "; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'"
      return res.writeHead(200, { 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': csp, 'Referrer-Policy': 'no-referrer' }).end(html)
    }
    if (req.method !== 'POST' || req.headers.origin !== 'http://' + host) return res.writeHead(403).end()
    try {
      const record = await verify(dir, { runId, candidate, nonce })
      if (record.url !== url || panels.get(instanceId) !== server) return res.writeHead(409).end()
      const ack = join(dir, 'preview-ack.json')
      const temporary = ack + '.' + randomUUID()
      writeFileSync(temporary, JSON.stringify({ runId, candidate, nonce, shown: true, method: 'copilot-canvas' }), { flag: 'wx' })
      renameSync(temporary, ack)
      res.writeHead(204).end()
    } catch { res.writeHead(409).end() }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  closePreview({ instanceId })
  panels.set(instanceId, server)
  server.unref()
  // A host may retain a panel after its preview process has been replaced.
  const timer = setInterval(() => {
    try {
      if (current(dir, { runId, candidate, nonce }).url === url) return
    } catch { /* The worker may have stopped. */ }
    closePreview({ instanceId })
  }, 2500).unref()
  server.on('close', () => clearInterval(timer))
  return { title: 'App Studio · ' + runId, url: 'http://127.0.0.1:' + server.address().port + path }
}
