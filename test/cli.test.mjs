import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from '../src/contract.mjs'

const cli = fileURLToPath(new URL('../bin/dd.mjs', import.meta.url))
test('从有空格的目录启动，跨进程继续协作，报告不完整时阻塞', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'dd workshop '))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  function invoke(code, ...args) {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' })
    assert.equal(result.status, code, result.stderr)
    return result.stdout && JSON.parse(result.stdout)
  }
  const start = invoke(0, 'start', 'percentage', '--id', 'lab')
  assert.equal(start.mode, 'copilot')
  invoke(1, 'start', 'percentage', '--id', 'lab')
  const [item] = invoke(0, 'next', 'lab').next
  const packet = parse(join(cwd, item.packet))
  writeFileSync(join(cwd, item.workspace, packet.write[0]),
    'export function clampPercentage(n) {return Math.min(100, Math.max(0, n))}\n')
  invoke(0, 'submit', 'lab', item.builderId)
  const ready = invoke(0, 'integrate', 'lab')
  const [review] = ready.next
  assert.deepEqual(review.reportTemplate, parse(join(cwd, review.packet)).reportTemplate)
  writeFileSync(join(cwd, review.responseFile), JSON.stringify({
    ...review.reportTemplate, status: 'BLOCKED', summary: '需要进一步核实', unchecked: ['业务条件待确定']
  }))
  assert.equal(invoke(2, 'report', 'lab', review.responseFile).status, 'BLOCKED')
  const final = invoke(0, 'status', 'lab')
  assert.equal(final.reports.length, 1)
  assert.equal(final.next.length, 0)
  assert.ok(existsSync(join(cwd, final.report)))
  assert.match(readFileSync(join(cwd, final.report), 'utf8'), /业务条件待确定/)
  invoke(1, 'export', 'lab', 'unaccepted')
  assert.equal(existsSync(join(cwd, 'unaccepted')), false)
})
