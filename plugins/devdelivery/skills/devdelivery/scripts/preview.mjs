// Optional session-local preview for the three files in the delivery contract.
import { createServer } from 'node:http'
import { lstatSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

if (process.argv.length !== 3) throw new Error('Expected one app directory')
const root = resolve(process.argv[2])
if (!lstatSync(root).isDirectory()) throw new Error('Expected a directory')
const files = new Map()
for (const [name, mime] of Object.entries({
  'index.html': 'text/html', 'styles.css': 'text/css', 'app.js': 'text/javascript'
})) {
  const path = join(root, name)
  if (!lstatSync(path).isFile()) throw new Error('Expected a regular file: ' + name)
  files.set('/' + name, { mime, path })
}
const server = createServer((req, res) => {
  const path = req.url.split('?')[0]
  const file = files.get(path === '/' ? '/index.html' : path)
  if (!file || !['GET', 'HEAD'].includes(req.method) || req.headers.host !== address) {
    res.writeHead(404).end()
    return
  }
  try {
    if (!lstatSync(file.path).isFile()) throw new Error('Missing app file')
    const contents = readFileSync(file.path)
    res.writeHead(200, { 'Content-Type': file.mime + '; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(contents)
    idle.refresh()
  } catch {
    res.writeHead(404).end()
  }
})
let address
const idle = setTimeout(() => server.close(), 2 * 60 * 60 * 1000).unref()
server.listen(0, '127.0.0.1', () => {
  address = '127.0.0.1:' + server.address().port
  console.log('http://' + address + '/')
})
