import { existsSync, mkdirSync, readFileSync, renameSync, lstatSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, dirname, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { atomic, copyFiles, fingerprint, isText, order, parse, requireThat, saveJSON,
  sha, slug, snapshot, texts, validate } from './contract.mjs'
import { runCheck } from './checks.mjs'
import { renderReport } from './report.mjs'

const bundled = fileURLToPath(new URL('../examples/', import.meta.url))
const roles = ['reviewer', 'verifier']
const now = () => new Date().toISOString()
const rootFor = id => {
  requireThat(slug(id), '运行编号以小写字母开头，只含小写字母、数字和连字符，最多 64 位')
  return resolve('.devdelivery', 'runs', id)
}
const local = path => relative(process.cwd(), path).split(sep).join('/')
const roundRoot = s => join(rootFor(s.id), 'rounds', String(s.round))
const base = s => join(rootFor(s.id), 'baseline')
const candidateDir = s => join(roundRoot(s), 'candidate')
const work = (s, id) => join(roundRoot(s), 'work', id)
const output = (s, id) => join(roundRoot(s), 'submitted', id)
const packet = (s, id) => join(roundRoot(s), 'packets', id + '.json')
const done = (s, id) => Object.hasOwn(s.submitted, id)
const ready = s => s.spec.builders.filter(b => !done(s, b.id) && b.dependsOn.every(dep => done(s, dep)))
const inputs = b => order(new Set([...b.read, ...b.write]))
const event = (s, type, message) => s.events.push({ at: now(), round: s.round, type, message })
const engine = () => fingerprint([process.version, process.platform, process.arch,
  ...['workflow', 'contract', 'checks', 'results'].map(name =>
    sha(readFileSync(new URL('./' + name + '.mjs', import.meta.url))))])

function persist(s) {
  saveJSON(join(rootFor(s.id), 'state.json'), { state: s, digest: fingerprint(s) })
}

// A single local writer owns each state transition. A dead writer requires explicit recovery.
function locked(id, action, recover = false) {
  const root = rootFor(id)
  requireThat(lstatSync(dirname(root)).isDirectory() && lstatSync(dirname(dirname(root))).isDirectory(), '运行路径不可为链接')
  requireThat(lstatSync(root).isDirectory(), '找不到运行目录')
  const lock = join(root, 'writer.lock')
  if (recover && existsSync(lock)) {
    const pid = Number(readFileSync(lock, 'utf8'))
    requireThat(Number.isSafeInteger(pid) && pid > 0, '写入锁不完整，请先核实进程状态')
    try {
      process.kill(pid, 0)
      throw new Error('仍有活动进程 ' + pid + '，请等待该命令完成')
    } catch (error) {
      if (error.code !== 'ESRCH') throw error
    }
    // Sole operator only. A shared/network filesystem needs a transactional lock service.
    rmSync(lock)
  }
  try { writeFileSync(lock, String(process.pid), { flag: 'wx' }) }
  catch (e) {
    if (e.code === 'EEXIST') throw new Error('运行已锁定，请等当前命令结束。进程中断后可执行 resume ' + id)
    throw e
  }
  try { return action() } finally { rmSync(lock, { force: true }) }
}

function checkIntegrity(s) {
  const same = (value, expected, name) => requireThat(value === expected, name + ' 已变化')
  same(engine(), s.engine, 'Node 环境或运行器')
  same(fingerprint(snapshot(base(s))), s.baseline, '起始文件')
  if (s.round > 1) {
    same(candidateId(s, snapshot(join(roundRoot(s), 'seed'))), s.feedback.candidate, '返工起点')
  }
  for (const [id, digest] of Object.entries(s.submitted)) {
    same(fingerprint(snapshot(output(s, id))), digest, '已提交产物 ' + id)
  }
  if (s.candidate) {
    same(candidateId(s, snapshot(candidateDir(s))), s.candidate, '候选版本')
  }
  for (const check of s.checks) {
    for (const entry of [check.baseline, check.candidate].filter(Boolean)) {
      same(sha(readFileSync(join(rootFor(s.id), entry.log))), entry.digest, '运行日志')
    }
  }
  for (const [id, hash] of Object.entries(s.packets)) {
    same(sha(readFileSync(packet(s, id))), hash, '任务包 ' + id)
  }
}

function openState(id) {
  const { state: s, digest } = parse(join(rootFor(id), 'state.json'))
  requireThat(s.id === id && digest === fingerprint(s), '状态文件校验失败，请从可信输入新建任务')
  if (s.status !== 'STALE') {
    try { checkIntegrity(s) }
    catch (err) {
      s.status = 'STALE'
      s.reason = err.message + '。请基于已核实的输入重新开始。'
      event(s, 'STALE', s.reason)
      persist(s)
      present(s)
    }
  }
  return s
}

function candidateId(s, files) {
  return fingerprint({ engine: s.engine, contract: s.spec, files })
}

function savePacket(s, id, data) {
  const file = packet(s, id)
  saveJSON(file, { runId: s.id, round: s.round, goal: s.spec.goal,
    acceptance: s.spec.acceptance, rules: s.spec.rules, ...data })
  s.packets[id] = sha(readFileSync(file))
}

function inputDir(s, file) {
  for (const b of s.spec.builders) {
    if (done(s, b.id) && b.write.includes(file)) return output(s, b.id)
  }
  return s.round === 1 ? base(s) : join(roundRoot(s), 'seed')
}

function prepare(s) {
  for (const b of ready(s)) {
    const key = 'build-' + b.id
    if (s.packets[key]) continue
    const dir = work(s, b.id)
    // Construct new packets privately before exposing any future assignments.
    const staging = join(roundRoot(s), 'pending', randomUUID())
    mkdirSync(staging, { recursive: true })
    for (const f of inputs(b)) {
      const from = inputDir(s, f)
      if (existsSync(join(from, f))) copyFiles(from, staging, [f])
    }
    const context = s.spec.context.filter(c => b.context.includes(c.id))
      .map(c => ({ ...c, source: 'task.json#context/' + c.id, digest: fingerprint(c) }))
    const file = packet(s, key)
    mkdirSync(dirname(dir), { recursive: true })
    // If the process stopped between a prepared packet and the state commit,
    // keep those unissued files for inspection without trusting or destroying them.
    if (existsSync(dir)) renameSync(dir, dir + '.unissued-' + randomUUID())
    if (existsSync(file)) renameSync(file, file + '.unissued-' + randomUUID())
    renameSync(staging, dir)
    savePacket(s, key, { role: 'builder', builder: b.id, objective: b.goal, dependsOn: b.dependsOn,
      workspace: local(dir), pathBase: 'read 与 write 均相对于 workspace', read: inputs(b),
      write: b.write, original: snapshot(dir), context, omitted: s.spec.context
        .filter(c => !b.context.includes(c.id)).map(c => c.id),
      maxRounds: s.spec.maxRounds, feedback: s.feedback })
    event(s, 'READY', '已生成 ' + b.id + ' 的任务包和独立工作目录')
  }
}

function submit(s, id) {
  const b = ready(s).find(x => x.id === id)
  requireThat(s.status === 'BUILDING' && b, '该 Builder 尚未就绪或已经提交')
  const dir = work(s, id)
  const { original } = parse(packet(s, 'build-' + id))
  const current = snapshot(dir)
  for (const file of new Set([...Object.keys(original), ...Object.keys(current)])) {
    requireThat(b.write.includes(file) || original[file] === current[file], '超出写入范围 ' + file)
  }
  const expected = Object.fromEntries(order(b.write).map(f => [f, current[f]]))
  requireThat(b.write.every(f => Object.hasOwn(current, f)), '缺少约定的交付文件')
  copyFiles(dir, output(s, id), b.write)
  const digest = fingerprint(snapshot(output(s, id)))
  requireThat(digest === fingerprint(expected), '提交期间产物发生变化')
  s.submitted[id] = digest
  event(s, 'SUBMIT', id + ' 的产物已固定')
  prepare(s)
}

function handoff(s) {
  for (const role of roles) {
    savePacket(s, role, {
      role, candidate: s.candidate, workspace: local(candidateDir(s)), readOnly: true,
      baseline: local(base(s)), context: s.spec.context, checks: s.checks,
      logRoot: local(rootFor(s.id)), feedback: s.feedback,
      responseFile: local(join(roundRoot(s), 'responses', role + '.json')),
      reportTemplate: { runId: s.id, round: s.round, candidate: s.candidate, role,
        status: '', summary: '', findings: [], unchecked: [] }
    })
  }
  mkdirSync(join(roundRoot(s), 'responses'), { recursive: true })
}

function rework(s, reason) {
  s.status = s.round >= s.spec.maxRounds ? 'BLOCKED' : 'REWORK'
  s.reason = reason + (s.status === 'BLOCKED' ? ' 已用完约定轮次。' : '')
  event(s, s.status, s.reason)
}

function integrate(s, objection) {
  requireThat(s.status === 'BUILDING' && s.spec.builders.every(b => done(s, b.id)),
    '请先提交全部实现任务')
  const dir = candidateDir(s)
  const files = snapshot(base(s))
  copyFiles(base(s), dir, Object.keys(files))
  for (const b of s.spec.builders) {
    const patch = snapshot(output(s, b.id))
    copyFiles(output(s, b.id), dir, b.write)
    Object.assign(files, patch)
  }
  const actual = snapshot(dir)
  requireThat(Object.keys(files).length === Object.keys(actual).length &&
    Object.keys(files).every(f => actual[f] === files[f]), '集成目录与已提交产物不一致')
  s.candidate = candidateId(s, actual)
  event(s, 'CANDIDATE', '已固定候选 ' + s.candidate.slice(0, 12))
  if (objection !== undefined) {
    requireThat(isText(objection), '请说明退回原因')
    rework(s, '集成前退回。' + objection)
    return
  }
  s.status = 'CHECKING'
  persist(s)
  present(s)
  for (const check of s.spec.checks) {
    const record = runCheck(rootFor(s.id), s, check)
    s.checks.push(record)
    event(s, 'CHECK', check.id + ' ' + record.reason)
    persist(s)
    checkIntegrity(s)
  }
  const failed = s.checks.filter(c => !c.ok)
  if (failed.length) {
    rework(s, failed.map(c => c.id + ' ' + c.reason).join('。'))
    return
  }
  handoff(s)
  s.status = 'REVIEWING'
  event(s, 'REVIEWING', '两份只读任务包都指向同一候选')
}

function acceptReport(s, data) {
  requireThat(data && data.runId === s.id && data.round === s.round && s.candidate &&
    data.candidate === s.candidate && roles.includes(data.role), '报告与当前任务、角色、轮次或候选不匹配')
  const { runId, role, round, candidate, status, summary, findings, unchecked } = data
  requireThat(['PASS', 'BLOCKED', 'CHANGES_REQUESTED'].includes(status) &&
    isText(summary) && texts(findings) && texts(unchecked), '报告字段不完整')
  requireThat(status !== 'PASS' || (!findings.length && !unchecked.length), 'PASS 不能包含未解决项')
  requireThat(status !== 'CHANGES_REQUESTED' || findings.length, '需要给出具体修改意见')
  requireThat(status !== 'BLOCKED' || unchecked.length, '请在 unchecked 中列出无法核实的内容')
  const report = { runId, role, round, candidate, status, summary, findings, unchecked }
  const received = s.reports.find(r => r.role === role)
  if (received) {
    requireThat(fingerprint(received) === fingerprint(report), '相同角色在本轮已经提交了不同的结论')
    return
  }
  requireThat(s.status === 'REVIEWING', '当前状态不接受报告')
  s.reports.push(report)
  event(s, 'ACK', role + ' 的报告已入账，结论为 ' + status)
  if (status === 'BLOCKED') {
    s.status = 'BLOCKED'
    s.reason = summary
    event(s, 'BLOCKED', summary)
  } else if (s.reports.length === roles.length) {
    const objections = s.reports.filter(r => r.status !== 'PASS')
    if (objections.length) rework(s, objections.map(r => r.summary).join('。'))
    else {
      requireThat(s.checks.length === s.spec.checks.length && s.checks.every(c => c.ok),
        '缺少必需的执行证据')
      s.status = 'ACCEPTED'
      event(s, 'ACCEPTED', '本地检查与两项结论齐全，保留候选供查看')
    }
  }
}

function retry(s) {
  requireThat(s.status === 'REWORK' && s.round < s.spec.maxRounds, '本次运行无法继续返工')
  const previous = candidateDir(s)
  s.feedback = { round: s.round, reason: s.reason, reports: s.reports, checks: s.checks,
    logRoot: local(rootFor(s.id)), candidate: s.candidate }
  saveJSON(join(roundRoot(s), 'outcome.json'), s.feedback)
  s.round++
  const seed = join(roundRoot(s), 'seed')
  if (existsSync(seed)) renameSync(seed, seed + '.unissued-' + randomUUID())
  copyFiles(previous, seed, Object.keys(snapshot(previous)))
  requireThat(candidateId(s, snapshot(seed)) === s.candidate, '上一轮候选已变化')
  Object.assign(s, { status: 'BUILDING', candidate: null, submitted: {}, packets: {},
    reports: [], checks: [], reason: '' })
  event(s, 'RETRY', '沿用上一轮候选重新派发。此前的审查结论不适用于本轮。')
  prepare(s)
}

function exportSnapshot(s, dest) {
  requireThat(s.status === 'ACCEPTED', '只允许导出本地验收通过的候选')
  const target = resolve(dest)
  requireThat(!existsSync(target), '导出目录已存在，请指定新目录')
  const rel = relative(resolve('.devdelivery'), target)
  requireThat(rel === '..' || rel.startsWith('..' + sep), '请导出到运行记录之外的目录')
  mkdirSync(dirname(target), { recursive: true })
  mkdirSync(target)
  copyFiles(candidateDir(s), target, Object.keys(snapshot(candidateDir(s))))
  requireThat(candidateId(s, snapshot(target)) === s.candidate, '导出结果与候选不一致，请勿使用')
  event(s, 'EXPORT', '导出副本已与候选逐文件核对')
}

function pending(s) {
  if (s.status === 'BUILDING') {
    const tasks = ready(s)
    if (tasks.length) return tasks.map(b => ({ action: 'build', builderId: b.id,
      packet: local(packet(s, 'build-' + b.id)), workspace: local(work(s, b.id)),
      submit: 'node bin/dd.mjs submit ' + s.id + ' ' + b.id }))
    return [{ action: 'integrate', submitted: s.spec.builders.map(b =>
      ({ builderId: b.id, files: b.write, path: local(output(s, b.id)) })),
      command: 'node bin/dd.mjs integrate ' + s.id }]
  }
  if (s.status === 'REVIEWING') {
    return roles.filter(role => !s.reports.some(r => r.role === role)).map(role => {
      const file = packet(s, role)
      const { responseFile, reportTemplate } = parse(file)
      return { action: 'review', role, packet: local(file), responseFile, reportTemplate,
        command: 'node bin/dd.mjs report ' + s.id + ' ' + responseFile }
    })
  }
  if (s.status === 'REWORK') return [{ action: 'retry', command: 'node bin/dd.mjs retry ' + s.id }]
  return []
}

function present(s) {
  const next = pending(s)
  const messages = {
    BUILDING: next[0]?.action === 'integrate' ? '请核对已提交产物，再集成并运行测试。' : '请按任务包在各自的工作目录完成实现。',
    CHECKING: '检查正在运行或中途停止。请先核对进程和日志。',
    REVIEWING: '请独立核对候选与执行记录，提交仍缺少的角色报告。',
    REWORK: s.reason + ' 请核对具体原因后进入下一轮。',
    BLOCKED: s.reason + ' 请先解决阻塞条件。',
    STALE: s.reason,
    ACCEPTED: s.mode === 'demo' ? '演练完成。展开运行记录，查看每一步如何形成验收结论。' :
      '核对日志与两份报告后，可按需导出候选副本。'
  }
  const dir = rootFor(s.id)
  const view = { id: s.id, runId: s.id, mode: s.mode, status: s.status, round: s.round,
    maxRounds: s.spec.maxRounds, goal: s.spec.goal, acceptance: s.spec.acceptance,
    candidate: s.candidate, candidateDir: s.candidate ? local(candidateDir(s)) : null,
    builders: s.spec.builders.map(b => ({ ...b, done: done(s, b.id) })),
    checks: s.spec.checks.map(c => s.checks.find(result => result.id === c.id) || c),
    reports: s.reports, events: s.events, message: messages[s.status],
    report: local(join(dir, 'report.html')), next }
  saveJSON(join(dir, 'view.json'), view)
  atomic(join(dir, 'report.html'), renderReport(view))
  return view
}

function setup(target, id, demo) {
  const known = ['percentage', 'orders'].includes(target)
  requireThat(!demo || known, 'demo 只使用随项目提供的 percentage 或 orders')
  const file = known ? join(bundled, target, 'task.json') : resolve(target)
  const source = join(dirname(file), 'source')
  const files = snapshot(source)
  const spec = validate(parse(file), files)
  id ??= spec.id.slice(0, 40) + '-' + randomUUID().slice(0, 8)
  const root = rootFor(id)
  for (const dir of [resolve('.devdelivery'), dirname(root)]) {
    mkdirSync(dir, { recursive: true })
    requireThat(lstatSync(dir).isDirectory(), '运行记录不能使用符号链接')
  }
  requireThat(!existsSync(root), '运行编号已存在，请使用 next 或换一个编号')
  mkdirSync(root)
  return locked(id, () => {
    const s = { id, spec, mode: demo ? 'demo' : 'copilot', status: 'BUILDING',
      baseline: fingerprint(files), engine: engine(), round: 1, submitted: {}, packets: {},
      candidate: null, reports: [], events: [], feedback: null, checks: [] }
    copyFiles(source, base(s), Object.keys(files))
    event(s, 'START', demo ? '离线演练，角色意见使用预设输入' : '已校验任务契约并固定起始代码')
    prepare(s)
    checkIntegrity(s)
    persist(s)
    if (demo) {
      // Simulate only the human/model handoffs. The controller still runs every real check.
      while (ready(s).length) {
        const group = ready(s)
        for (const b of group) copyFiles(join(bundled, target, 'solution', b.id), work(s, b.id), b.write)
        for (const b of group) submit(s, b.id)
        persist(s)
      }
      integrate(s)
      if (s.status === 'REVIEWING') {
        for (const role of roles) {
          const { reportTemplate } = parse(packet(s, role))
          const data = { ...reportTemplate, status: 'PASS', summary: role === 'reviewer'
            ? '演练预设的审查意见，供观察报告与候选的绑定方式。'
            : '演练预设的验证意见，实际测试结果见上方日志。' }
          acceptReport(s, data)
        }
      }
      checkIntegrity(s)
      persist(s)
    }
    return present(s)
  })
}

export function dispatch(command, args) {
  const [id, value] = args
  if (command === 'start' || command === 'demo') {
    requireThat(args.length === 1 || (args.length === 3 && args[1] === '--id'), '请指定任务和可选的 --id 名称')
    return setup(id, args[2], command === 'demo')
  }
  const operations = ['status', 'next', 'submit', 'integrate', 'return', 'report', 'retry', 'export', 'resume']
  requireThat(operations.includes(command), '不支持此命令，请查看 --help')
  requireThat(args.length === (['submit', 'return', 'report', 'export'].includes(command) ? 2 : 1),
    '参数数量不正确，请查看 --help')
  return locked(id, () => {
    const s = openState(id)
    if (s.status === 'STALE') {
      requireThat(['status','next','resume'].includes(command), s.reason)
      return present(s)
    }
    switch (command) {
      case 'submit': submit(s, value); break
      case 'integrate': integrate(s); break
      case 'return': integrate(s, value); break
      case 'report': acceptReport(s, parse(value)); break
      case 'retry': retry(s); break
      case 'export': exportSnapshot(s, value); break
      case 'resume':
        if (s.status === 'CHECKING') {
          rework(s, '上一轮检查中断，结果不完整。请先确认原检查已经结束。')
        }
        break
    }
    checkIntegrity(s)
    persist(s)
    return present(s)
  }, command === 'resume')
}
