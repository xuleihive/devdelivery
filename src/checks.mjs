import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { copyFiles, fingerprint, order, saveJSON, sha, snapshot } from './contract.mjs'

function test(root, state, check, side) {
  const isOld = side === 'baseline'
  const source = isOld ? join(root, 'baseline') : join(root, 'rounds', String(state.round), 'candidate')
  // A clean fixture per check. This is file separation for cooperating code, not a process sandbox.
  const cwd = mkdtempSync(join(tmpdir(), 'devdelivery-'))
  const log = 'logs/r' + state.round + '/' + check.id + '-' + side + '.json'
  const file = join(root, log)
  try {
    const files = snapshot(source)
    copyFiles(source, cwd, Object.keys(files))
    const argv = ['--test', '--test-reporter=' + new URL('./results.mjs', import.meta.url).href, check.file]
    const env = { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT,
      TEMP: tmpdir(), TMPDIR: tmpdir(), TMP: tmpdir(), NO_COLOR: '1' }
    const result = spawnSync(process.execPath, argv, {
      cwd, env, timeout: state.spec.timeoutMs, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
      windowsHide: true, killSignal: 'SIGKILL'
    })
    let cases = []
    try {
      const data = JSON.parse(result.stdout)
      if (Array.isArray(data)) cases = data
    } catch { /* Non-JSON includes an interrupted or failed runner. */ }
    const failures = cases.filter(t => !t.pass)
    const unchanged = fingerprint(snapshot(cwd)) === fingerprint(files)
    const ready = !result.error && unchanged && cases.length > 0 && !cases.some(t => t.skipped)
    const ok = Boolean(ready && (isOld
      ? result.status === 1 && failures.length > 0 && failures.every(t => t.code === 'ERR_ASSERTION')
      : result.status === 0 && failures.length === 0))
    const summary = { ok, pass: cases.filter(t => t.pass && !t.skipped).length, fail: failures.length,
      exitCode: result.status, log }
    saveJSON(file, { runId: state.id, round: state.round, side, check: check.id,
      snapshot: fingerprint(files), candidate: state.candidate, node: process.version,
      platform: process.platform, command: ['node', '--test', '--test-reporter=<devdelivery>', check.file],
      at: new Date().toISOString(), ...summary, cases, unchanged,
      error: result.error?.code ?? result.signal ?? null, stderr: result.stderr?.slice(0, 4000) || '' })
    return { summary: { ...summary, digest: sha(readFileSync(file)) },
      cases: order(cases.map(t => t.name)) }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

export function runCheck(root, state, check) {
  const candidate = test(root, state, check, 'candidate')
  const baseline = check.regression ? test(root, state, check, 'baseline') : null
  const same = !baseline || fingerprint(candidate.cases) === fingerprint(baseline.cases)
  const ok = candidate.summary.ok && (!baseline || (baseline.summary.ok && same))
  const reason = !candidate.summary.ok ? '候选测试未通过、跳过、超时或测试目录有改动' :
    !same ? '基线与候选的测试集合不同' :
    !ok ? '基线没有复现纯断言失败' : '满足全部检查要求'
  return { ...check, candidate: candidate.summary, baseline: baseline?.summary ?? null, ok, reason }
}
