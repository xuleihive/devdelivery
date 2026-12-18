import { createServer } from 'node:http'
import { extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, requireThat, safeName } from './contract.mjs'

const types = new Map(Object.entries({
  html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  webmanifest: 'application/manifest+json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon', svg: 'image/svg+xml', avif: 'image/avif',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp3: 'audio/mpeg',
  wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', wasm: 'application/wasm'
}))

export function mimeFor(name) {
  if (/(?:^|\/)(?:test|tests|logs|packets|responses|submitted|coverage)\//i.test(name) ||
      /(?:^|\/)(?:task|state|view|package(?:-lock)?|tsconfig)\.json$/i.test(name) ||
      /(?:^|\/)report\.html$|\.(?:test|spec)\.[cm]?js$/i.test(name)) return
  return types.get(extname(name).slice(1).toLowerCase())
}

// This function is served in the iframe as an external script.
function announce(nonce) {
  if (window.parent === window) return
  window.addEventListener('load', () => {
    const end = Date.now() + 30000
    function check() {
      const visible = Array.from(document.querySelectorAll('body, body *')).some(el => {
        if (!el.getClientRects().length || el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false) return false
        const { height, width, top, left, right, bottom } = el.getBoundingClientRect()
        if (!width || !height || bottom <= 0 || right <= 0 || top >= innerHeight || left >= innerWidth) return false
        return el.matches('img,svg,canvas,video,input,select,textarea,button') ||
          Array.from(el.childNodes).some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim())
      })
      if (visible) {
        window.parent.postMessage({ type: 'devdelivery-ready', nonce }, '*')
      } else if (Date.now() < end) {
        setTimeout(check, 100)
      }
    }
    check()
  }, { once: true })
}

function assetPath(url) {
  const pathname = decodeURIComponent(url.split('?')[0])
  requireThat(pathname.startsWith('/'), '无效的请求路径')
  const path = pathname.endsWith('/') ? pathname + 'index.html' : pathname
  return '/' + safeName(path.slice(1))
}

export async function startServer({ view, files, port = 0, onAsset }) {
  const health = '/__devdelivery'
  const handshake = '/__devdelivery-ready.js'
  for (const [name, data] of files) {
    if (mimeFor(name) !== 'text/html') continue
    const js = '<script defer src="' + handshake + '"></script>'
    const html = data.toString('utf8')
    files.set(name, Buffer.from(/<\/head\s*>/i.test(html)
      ? html.replace(/<\/head\s*>/i, js + '$&') : html + js))
  }
  files.set(handshake, Buffer.from('(' + announce.toString() + ')(' + JSON.stringify(view.nonce) + ')'))
  files.set(health, Buffer.from(JSON.stringify(view)))
  const server = createServer((req, res) => {
    const send = (status, data, type = 'text/plain') => {
      res.writeHead(status, {
        // The runner can block on browser tests longer than keep-alive lasts.
        // Do not reuse an old health connection after a build or port handoff.
        ...(req.url === health ? { Connection: 'close' } : {}),
        'Content-Type': /^(text\/|application\/json)/.test(type) ? type + '; charset=utf-8' : type,
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer', 'Content-Length': Buffer.byteLength(data)
      })
      res.end(req.method === 'HEAD' ? undefined : data)
    }
    if (req.headers.host !== '127.0.0.1:' + req.socket.localPort) return send(400, 'Invalid host')
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method not allowed')
    let path
    try { path = assetPath(req.url) } catch { return send(404, 'Not found') }
    if (!files.has(path) && !extname(path) && req.headers.accept?.includes('text/html')) path = '/index.html'
    if (!files.has(path)) return send(404, 'Not found')
    if (path !== health) onAsset?.()
    send(200, files.get(path), path === health ? 'application/json' : mimeFor(path))
  })

  await new Promise((resolveListen, reject) => {
    server.on('error', error => {
      if (port && error.code === 'EADDRINUSE') {
        port = 0
        server.listen(port, '127.0.0.1')
      } else reject(error)
    })
    server.once('listening', resolveListen)
    server.listen(port, '127.0.0.1')
  })
  const url = 'http://127.0.0.1:' + server.address().port + '/'
  let stopping
  function close() {
    return stopping ??= new Promise(done => {
      server.close(() => done())
      server.closeAllConnections()
    })
  }
  return { url, close }
}

async function serve({ view, files, port }) {
  let lastUse = Date.now()
  const { url, close } = await startServer({ view, files, port, onAsset() { lastUse = Date.now() } })
  if (!process.connected) return close()
  const marker = resolve('.devdelivery', 'preview.json')
  const idleLimit = 2 * 60 * 60 * 1000
  setInterval(() => {
    if (process.connected) return
    try {
      if (parse(marker).nonce === view.nonce && Date.now() - lastUse < idleLimit) return
    } catch { /* Removing the request ends this preview. */ }
    close()
  }, 250).unref()
  process.on('SIGTERM', close)
  process.on('SIGINT', close)
  process.send({ url })
}

if (process.send && process.argv[1] === fileURLToPath(import.meta.url)) {
  process.once('message', input => serve(input).catch(error => {
    if (process.connected) process.send({ error: error.message })
  }))
}
