const fs = require('node:fs/promises')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')

function validRequest(value) {
  return value?.version === 1 &&
    typeof value.runId === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(value.runId) &&
    typeof value.candidate === 'string' && /^[a-f0-9]{64}$/.test(value.candidate) &&
    typeof value.nonce === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value.nonce) &&
    typeof value.url === 'string' && /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/$/.test(value.url) &&
    Number(value.url.slice(value.url.lastIndexOf(':') + 1, -1)) <= 65535
}

function sameRequest(request, other) {
  return !!request && other?.nonce === request.nonce && other.runId === request.runId &&
    other.candidate === request.candidate
}

async function readJSON(folder, name) {
  const dir = join(folder, '.devdelivery')
  const path = join(dir, name)
  try {
    const stat = await fs.lstat(path)
    if (!(await fs.lstat(dir)).isDirectory() || !stat.isFile() || stat.size > 8192) {
      throw new Error('预览记录必须是本地普通文件。')
    }
    return JSON.parse(await fs.readFile(path, 'utf8'))
  } catch (err) {
    if (err.code === 'ENOENT') return undefined
    throw err
  }
}

async function readRequest(folder) {
  const request = await readJSON(folder, 'preview.json')
  if (request && !validRequest(request)) throw new Error('预览地址或版本标识无效。')
  return request
}

async function shown(folder, request) {
  const previous = await readJSON(folder, 'preview-ack.json')
  return previous?.shown === true && sameRequest(request, previous)
}

async function verify(request) {
  if (!validRequest(request)) throw new Error('预览地址或版本标识无效。')
  const response = await fetch(request.url + '__devdelivery', {
    redirect: 'error', signal: AbortSignal.timeout(2500)
  })
  if (!response.ok || !sameRequest(request, await response.json())) {
    throw new Error('本地服务与当前候选不匹配。')
  }
}

async function isCurrent(folder, request) {
  const latest = await readRequest(folder)
  return sameRequest(request, latest) && latest.url === request.url
}

async function acknowledge(folder, request, visible) {
  // The serving process may have been replaced while the editor was opening.
  if (!visible() || !await isCurrent(folder, request)) return false
  await verify(request)
  const file = join(folder, '.devdelivery', 'preview-ack.json')
  const tmp = file + '.' + randomUUID() + '.tmp'
  const { runId, candidate, nonce } = request
  const ack = { runId, candidate, nonce, shown: true, method: 'vscode-webview' }
  await fs.writeFile(tmp, JSON.stringify(ack) + '\n', { flag: 'wx' })
  try {
    if (!await isCurrent(folder, request) || !visible()) return false
    await fs.rename(tmp, file)
    return true
  } finally {
    await fs.rm(tmp, { force: true })
  }
}

function frameHTML(request) {
  if (!validRequest(request)) throw new Error('无效的预览地址。')
  const token = randomUUID()
  const origin = new URL(request.url).origin
  // Do not expose the VS Code API to the app. Only an app from this exact
  // origin, in this particular frame, can acknowledge the request.
  return `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${origin}; script-src 'nonce-${token}'; style-src 'nonce-${token}'">
<style nonce="${token}">html,body,iframe{display:block;border:0;width:100%;height:100%;margin:0;padding:0;overflow:hidden}</style>
</head><body>
<iframe title="App Studio" sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-modals"></iframe>
<script nonce="${token}">
(() => {
  const host = acquireVsCodeApi()
  const app = document.querySelector('iframe')
  window.addEventListener('message', event => {
    if (event.origin !== '${origin}' || event.source !== app.contentWindow) return
    if (event.data?.type !== 'devdelivery-ready' || event.data.nonce !== '${request.nonce}') return
    host.postMessage({type: 'shown', nonce: '${request.nonce}'})
  })
  app.src = '${request.url}'
})()
</script></body></html>`
}

module.exports = { validRequest, sameRequest, readRequest, shown, verify, isCurrent, acknowledge, frameHTML }
