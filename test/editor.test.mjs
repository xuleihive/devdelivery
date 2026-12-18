import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdir, mkdtemp, rm, writeFile, readdir } from 'node:fs/promises'
import {
  validRequest, frameHTML, readRequest, acknowledge, verify, shown
} from '../editor/bridge.cjs'

const record = () => ({
  version: 1, runId: 'grocery-list', nonce: randomUUID(),
  candidate: 'f'.repeat(64), url: 'http://127.0.0.1:49152/'
})

test('只接受本机根地址和明确的运行标识，不能通过地址植入额外内容', () => {
  assert.ok(validRequest(record()))
  for (const url of ['https://127.0.0.1:3000/', 'http://127.0.0.1:3000@example.org/',
    'http://localhost:3000/', 'http://127.0.0.1:65536/', 'http://127.0.0.1:3000/private',
    'http://127.0.0.1:3000/?query', 'http://127.0.0.1:3000/#fragment']) {
    assert.throws(() => frameHTML({ ...record(), url }))
  }
  assert.throws(() => frameHTML({ ...record(), nonce: '</script>' }))
  assert.equal(validRequest({ ...record(), runId: '../run' }), false)
})

test('服务确认、候选编号和可见编辑器全部匹配后才能回执', async t => {
  const root = await mkdtemp(join(tmpdir(), 'studio-preview-'))
  const dir = join(root, '.devdelivery')
  await mkdir(dir)
  t.after(() => rm(root, { recursive: true, force: true }))
  const request = record()
  let response = { ...request, candidate: 'b'.repeat(64) }
  const server = createServer((req, res) => {
    if (response === 'redirect') return res.writeHead(302, { Location: '/next' }).end()
    res.writeHead(req.url === '/__devdelivery' ? 200 : 404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(response))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  request.url = 'http://127.0.0.1:' + server.address().port + '/'
  const publish = item => writeFile(join(dir, 'preview.json'), JSON.stringify(item))
  await publish(request)
  assert.deepEqual(await readRequest(root), request)
  await assert.rejects(acknowledge(root, request, () => true), /不匹配/)
  response = 'redirect'
  await assert.rejects(verify(request))
  response = request
  assert.equal(await acknowledge(root, request, () => false), false)
  assert.equal(await shown(root, request), false)
  assert.equal(await acknowledge(root, request, () => true), true)
  assert.equal(await shown(root, request), true)

  const replacement = { ...request, nonce: randomUUID() }
  await publish(replacement)
  assert.equal(await shown(root, replacement), false)
  assert.equal(await acknowledge(root, request, () => true), false)
  assert.deepEqual((await readdir(dir)).sort(), ['preview-ack.json', 'preview.json'])
})
