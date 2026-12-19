import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'

const read = path => readFile(path, 'utf8')
const market = JSON.parse(await read('.github/plugin/marketplace.json'))

test('Every install badge resolves through the marketplace to the portable team', async () => {
  for (const file of ['README.md', 'README.en.md', 'plugins/devdelivery/README.md']) {
    const links = (await read(file)).match(/https:\/\/vscode\.dev\/redirect\?url=[^\s)]+/g)
    assert.ok(links?.length, file)
    for (const href of links) {
      const route = new URL(new URL(href).searchParams.get('url'))
      assert.equal(route.protocol, 'vscode:')
      assert.equal(route.host + route.pathname, 'chat-plugin/install')
      assert.equal(route.searchParams.get('source'), 'xuleihive/devdelivery')
      const entry = market.plugins.find(p => p.name === route.searchParams.get('plugin'))
      assert.ok(entry, href)
      const manifest = JSON.parse(await read(join(entry.source, 'plugin.json')))
      assert.equal(manifest.name, entry.name)
      assert.equal(manifest.version, entry.version)
      const skill = await read(join(entry.source, 'skills', manifest.name, 'SKILL.md'))
      assert.doesNotMatch(skill, /^disable-model-invocation: true/m)
      const roles = await readdir(join(entry.source, 'agents'))
      assert.equal(roles.length, 6)
      for (const role of roles) {
        const agent = await read(join(entry.source, 'agents', role))
        const name = agent.match(/^name: (.+)$/m)[1]
        assert.ok(skill.includes(name), name)
        assert.equal(role, name + '.agent.md')
        assert.doesNotMatch(agent, /^disable-model-invocation: true/m)
      }
    }
  }
})

test('Plugin preview works in a temporary chat with no repository or installed dependencies', { timeout: 10000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'quick chat '))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const file of ['index.html', 'app.js', 'styles.css', 'notes.txt']) await writeFile(join(dir, file), '测试 ' + file)
  const helper = new URL('../plugins/devdelivery/skills/devdelivery/scripts/preview.mjs', import.meta.url)
  const child = spawn(process.execPath, [fileURLToPath(helper), dir], { cwd: dir })
  t.after(() => child.kill())
  const url = String((await once(child.stdout, 'data'))[0]).trim()
  assert.equal(new URL(url).hostname, '127.0.0.1')
  assert.equal(await (await fetch(url)).text(), '测试 index.html')
  assert.equal(await (await fetch(url + 'app.js?v=2')).text(), '测试 app.js')
  assert.equal((await fetch(url + 'notes.txt')).status, 404)
  await writeFile(join(dir, 'styles.css'), 'body {}')
  assert.equal(await (await fetch(url + 'styles.css')).text(), 'body {}')
})
