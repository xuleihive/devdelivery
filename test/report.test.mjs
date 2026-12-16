import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderReport } from '../src/report.mjs'

const check = {
  id: 'bounds', file: 'bounds.test.mjs', covers: [0], regression: true, ok: true,
  baseline: { pass: 6, fail: 2, exitCode: 1, ok: true, log: 'logs/r1/bounds-baseline.json' },
  candidate: { pass: 8, fail: 0, exitCode: 0, ok: true, log: 'logs/r1/bounds-candidate.json' },
}
const view = {
  id: 'bounds-01', mode: 'demo', status: 'ACCEPTED', goal: '限定百分比范围',
  round: 1, maxRounds: 3, acceptance: ['负数归零'], candidate: 'a'.repeat(64),
  checks: [check], message: '查看实际测试日志',
  reports: [
    { role: 'reviewer', status: 'PASS', summary: '实现满足要求', findings: [], unchecked: [] },
    { role: 'verifier', status: 'PASS', summary: '边界检查完成', findings: [], unchecked: ['浏览器'] },
  ],
}

test('演练明确区分预设意见与本地测试，保留原始计数、退出码和相对日志路径', () => {
  const html = renderReport(view)
  assert.match(html, /预设角色意见/)
  assert.match(html, /测试数据来自本地执行/)
  assert.match(html, /旧实现通过 6 项，失败 2 项/)
  assert.match(html, /候选版本通过 8 项，失败 0 项/)
  assert.match(html, /退出码 1/)
  assert.match(html, /href="\.\/logs\/r1\/bounds-baseline.json"/)
  assert.match(html, /href="\.\/logs\/r1\/bounds-candidate.json"/)
  assert.match(html, /浏览器/)
  assert.match(html, /a{64}/)
})

test('协作模式展示收到的报告和检查失败理由，具体到关联的验收条件', () => {
  const failed = { ...check, ok: false, reason: '基线与候选的测试集合不同' }
  const html = renderReport({ ...view, mode: 'copilot', status: 'REWORK', checks: [failed] })
  assert.doesNotMatch(html, /预设角色意见|离线演练/)
  assert.match(html, /Copilot 协作/)
  assert.match(html, /尚未验证/)
  assert.match(html, /基线与候选的测试集合不同/)
  assert.match(html, /负数归零[\s\S]*?检查未通过/)
})

test('失效的快照保留历史数字，撤销验收、测试与角色的通过标签', () => {
  const stale = renderReport({ ...view, status: 'STALE', message: '请重新检查' })
  assert.match(stale, /当前证据已失效/)
  assert.match(stale, /候选版本通过 8 项/)
  assert.doesNotMatch(stale, /本地验收通过|检查通过|>满足要求<|>通过<\/span>/)
  assert.match(stale, /负数归零[\s\S]*?证据失效/)
})

test('缺少候选和报告时，页面不推断测试通过或虚构计数', () => {
  const pending = { ...check, ok: null, baseline: null, candidate: null }
  const html = renderReport({ ...view, status: 'BUILDING', reports: [], candidate: null,
    checks: [pending], acceptance: ['负数归零', '其余保持不变'] })
  assert.match(html, /尚未生成/)
  assert.match(html, /暂无执行记录/)
  assert.match(html, /待检查/)
  assert.match(html, /未映射/)
  assert.match(html, /未收到报告/)
  assert.doesNotMatch(html, /<progress |检查通过|undefined/)
})

test('外部内容按纯文本显示，日志链接限于运行目录中的日志文件', () => {
  const value = `</title><b>"双引号" & '单引号'</b>`
  const html = renderReport({
    ...view, id: value, goal: value, candidate: value, message: value, acceptance: [value],
    reports: [{ role: 'reviewer', status: 'BLOCKED', summary: value, unchecked: [value] }],
    builders: [{ id: value, goal: value, dependsOn: [value], write: [value], done: false }],
    events: [{ type: value, message: value, round: value, at: '2026-10-01T00:00:00Z' }],
    checks: [{ ...check, candidate: { ...check.candidate, log: 'logs/../other.log' },
      baseline: { ...check.baseline, log: 'https://example.org/saved.json' } }],
  })
  assert.ok(!html.includes(value))
  assert.match(html, /&lt;\/title&gt;&lt;b&gt;&quot;双引号&quot; &amp; &#39;单引号&#39;&lt;\/b&gt;/)
  assert.doesNotMatch(html, /href=|<script|src=/i)
})
