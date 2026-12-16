import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dispatch } from '../src/workflow.mjs'
import { parse, saveJSON } from '../src/contract.mjs'

const examples = fileURLToPath(new URL('../examples/', import.meta.url))
const call = (cmd, ...args) => dispatch(cmd, args)
function fixture(t, task = 'percentage') {
  const original = process.cwd()
  const root = mkdtempSync(join(tmpdir(), 'delivery project '))
  t.after(() => {
    process.chdir(original)
    rmSync(root, { recursive: true, force: true })
  })
  process.chdir(root)
  cpSync(join(examples, task), 'exercise', { recursive: true })
  return {
    start: () => call('start', 'exercise/task.json', '--id', 'trial'),
    run: (command, ...args) => call(command, 'trial', ...args),
    configure(change) {
      const spec = parse('exercise/task.json')
      change(spec)
      saveJSON('exercise/task.json', spec)
    }
  }
}

function implement(action) {
  cpSync(join('exercise', 'solution', action.builderId), action.workspace, { recursive: true })
}

function finishBuild(run, view) {
  while (view.next[0]?.action === 'build') {
    for (const action of view.next) {
      implement(action)
      view = run('submit', action.builderId)
    }
  }
  return run('integrate')
}

function response(next, changes = {}) {
  saveJSON(next.responseFile, { ...next.reportTemplate, status: 'PASS',
    summary: '本地测试用的角色回执', ...changes })
  return next.responseFile
}

test('两个演练都在隔离副本中产生真实的基线和候选结果', t => {
  fixture(t)
  for (const [name, counts] of [['percentage', [6, 2, 8]], ['orders', [0, 10, 10]]]) {
    const view = call('demo', name)
    assert.equal(view.mode, 'demo')
    assert.equal(view.status, 'ACCEPTED')
    const [check] = view.checks
    assert.deepEqual([check.baseline.pass, check.baseline.fail, check.candidate.pass], counts)
    const log = parse(join('.devdelivery/runs', view.id, check.baseline.log))
    assert.equal(log.candidate, view.candidate)
    assert.ok(log.cases.filter(x => !x.pass).every(x => x.code === 'ERR_ASSERTION'))
    assert.ok(existsSync(view.report))
  }
})

test('名为 constructor 的 Builder 在提交后才算完成，集成使用其实际产物', t => {
  const { configure, start, run } = fixture(t)
  configure(spec => { spec.builders[0].id = 'constructor' })
  const initial = start()
  assert.equal(initial.builders[0].done, false)
  assert.deepEqual(initial.next.map(action => action.builderId), ['constructor'])
  assert.throws(() => run('integrate'), /全部实现/)
  const solution = 'exercise/solution/math/percentage.mjs'
  cpSync(solution, join(initial.next[0].workspace, 'percentage.mjs'))
  const submitted = run('submit', 'constructor')
  assert.equal(submitted.builders[0].done, true)
  assert.equal(submitted.next[0].action, 'integrate')
  const integrated = run('integrate')
  assert.equal(integrated.status, 'REVIEWING')
  assert.deepEqual(readFileSync(join(integrated.candidateDir, 'percentage.mjs')), readFileSync(solution))
})

test('两个就绪的 Builder 独立工作，只有两份不同角色的当轮报告能放行', t => {
  const { run, start } = fixture(t, 'orders')
  const { next } = start()
  assert.equal(next.length, 2)
  const api = parse(next[0].packet)
  assert.deepEqual(api.context.map(c => c.id), ['api'])
  assert.deepEqual(api.omitted, ['ui'])
  assert.ok(!existsSync(join(api.workspace, 'ui.mjs')))
  assert.throws(() => run('integrate'), /全部实现/)
  const ready = finishBuild(run, { next })
  assert.equal(ready.status, 'REVIEWING')
  assert.throws(() => run('export', 'copy'), /通过/)
  const [review, verify] = ready.next
  const r = response(review)
  assert.equal(run('report', r).status, 'REVIEWING')
  assert.equal(run('report', r).reports.length, 1)
  assert.throws(() => run('report', response(review, { summary: '另一结论' })), /已经提交/)
  assert.throws(() => run('report', response(verify, { unchecked: ['尚有缺口'] })), /未解决/)
  assert.throws(() => run('report', response(verify, { candidate: 'old' })), /不匹配/)
  assert.equal(run('report', response(verify)).status, 'ACCEPTED')
  run('export', 'copy')
  assert.deepEqual(readFileSync('copy/ui.mjs'), readFileSync('exercise/solution/ui/ui.mjs'))
  assert.throws(() => run('export', 'copy'), /已存在/)
  assert.deepEqual(readFileSync('exercise/source/ui.mjs'), readFileSync(join(examples, 'orders/source/ui.mjs')))
  appendFileSync(join(ready.candidateDir, 'api.mjs'), '\n// changed')
  assert.equal(run('status').status, 'STALE')
  assert.throws(() => run('export', 'other'), /变化/)
})

test('有上游依赖时只派发一个任务，提交后下游可以读取已固定的产物', t => {
  const { configure, start, run } = fixture(t, 'orders')
  configure(s => {
    s.builders[1].read.push('api.mjs')
    s.builders[1].dependsOn = ['api']
  })
  const view = start()
  assert.deepEqual(view.next.map(a => a.builderId), ['api'])
  assert.throws(() => run('submit', 'ui'), /未就绪/)
  implement(view.next[0])
  const ui = run('submit', 'api').next[0]
  assert.deepEqual(readFileSync(join(ui.workspace, 'api.mjs')), readFileSync('exercise/solution/api/api.mjs'))
  appendFileSync(join(ui.workspace, 'api.mjs'), '\n// changed')
  assert.throws(() => run('submit', 'ui'), /超出写入范围/)
})

test('原样提交失败，返工后可通过检查。审查退回后即使候选字节相同也要重审', t => {
  const { run, start } = fixture(t)
  start()
  run('submit', 'math')
  assert.equal(run('integrate').status, 'REWORK')
  const v2 = finishBuild(run, run('retry'))
  const [review, verify] = v2.next
  const old = response(verify)
  run('report', old)
  const objection = response(review, { status: 'CHANGES_REQUESTED', findings: ['复核精度'] })
  assert.equal(run('report', objection).status, 'REWORK')
  const fresh = run('retry')
  assert.equal(fresh.round, 3)
  assert.equal(parse(fresh.next[0].packet).feedback.reports.length, 2)
  const v3 = finishBuild(run, fresh)
  assert.equal(v3.candidate, v2.candidate)
  assert.equal(v3.reports.length, 0)
  assert.throws(() => run('report', old), /不匹配/)
  const [a, b] = v3.next
  run('report', response(a, { status: 'CHANGES_REQUESTED', findings: ['还需修改'] }))
  assert.equal(run('report', response(b)).status, 'BLOCKED')
  assert.throws(() => run('retry'), /无法继续/)
})

test('集成负责人可保留当前候选并要求返工，不冒充执行过测试', t => {
  const { start, run } = fixture(t)
  implement(start().next[0])
  run('submit', 'math')
  const failed = run('return', '接口约定需要核实')
  assert.equal(failed.status, 'REWORK')
  assert.equal(failed.checks[0].candidate, undefined)
  const retry = run('retry').next[0]
  assert.match(parse(retry.packet).feedback.reason, /接口约定/)
  assert.deepEqual(readFileSync(join(retry.workspace, 'percentage.mjs')), readFileSync('exercise/solution/math/percentage.mjs'))
})

test('只包含注释的测试文件即使退出码为零，也不能当成一次验收通过', t => {
  const { configure, start, run } = fixture(t)
  configure(spec => { spec.checks[0].regression = false })
  writeFileSync('exercise/source/percentage.test.mjs', '// still waiting for tests\n')
  const view = finishBuild(run, start())
  assert.equal(view.status, 'REWORK')
  const [check] = view.checks
  assert.equal(check.candidate.exitCode, 0)
  assert.equal(check.candidate.pass, 0)
  assert.equal(check.ok, false)
})

test('文件开头的真实测试可以和文件同名', t => {
  const { start, run } = fixture(t)
  writeFileSync('exercise/source/percentage.test.mjs', [
    "test('percentage.test.mjs', () => assert.equal(clampPercentage(-25), 0))",
    "import test from 'node:test'",
    "import assert from 'node:assert/strict'",
    "import { clampPercentage } from './percentage.mjs'"
  ].join('\n'))
  const view = finishBuild(run, start())
  assert.equal(view.status, 'REVIEWING')
  const [check] = view.checks
  assert.equal(check.baseline.fail, 1)
  assert.equal(check.candidate.pass, 1)
})

test('基线的模块加载失败不能充当回归证据', t => {
  const { start, run } = fixture(t)
  writeFileSync('exercise/source/percentage.mjs', 'throw new Error("missing")\n')
  const view = finishBuild(run, start())
  assert.equal(view.status, 'REWORK')
  assert.equal(view.checks[0].candidate.ok, true)
  assert.equal(view.checks[0].baseline.ok, false)
})

test('日志变化使后续验收失效', t => {
  const { start, run } = fixture(t)
  const view = finishBuild(run, start())
  appendFileSync(join('.devdelivery/runs/trial', view.checks[0].candidate.log), ' ')
  assert.equal(run('next').status, 'STALE')
})

test('存在活跃写入者时 resume 不抢锁，已提交的进度跨进程保留', t => {
  const { start, run } = fixture(t)
  start()
  const lock = '.devdelivery/runs/trial/writer.lock'
  writeFileSync(lock, String(process.pid))
  assert.throws(() => run('resume'), /活动进程/)
  writeFileSync(lock, '2147483647')
  const view = run('resume')
  assert.equal(view.status, 'BUILDING')
  assert.equal(view.round, 1)
  assert.equal(view.next[0].builderId, 'math')
})
