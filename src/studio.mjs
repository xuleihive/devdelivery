import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync } from 'node:fs'
import { resolve, join, relative } from 'node:path'
import { randomUUID } from 'node:crypto'
import { atomic, copyFiles, fingerprint, isText, parse, requireThat, saveJSON, slug, snapshot } from './contract.mjs'
import { dispatch } from './workflow.mjs'
import { browserPath, harnessId, validateScenarios } from './studio-browser.mjs'
import { launchPreview, previewStatus, stopPreview } from './preview.mjs'

const files = ['web/index.html', 'web/styles.css', 'web/app.js']
const root = id => resolve('.devdelivery', 'runs', id)
const studio = id => resolve('.devdelivery', 'studio', id)
const local = name => relative(process.cwd(), name).replaceAll('\\', '/')
const ownDir = dir => {
  mkdirSync(dir, { recursive: true })
  requireThat(lstatSync(dir).isDirectory(), '请选择普通目录 ' + dir)
}

function current(id, accepted = false) {
  requireThat(slug(id), '无效运行编号')
  const s = dispatch('status', [id])
  requireThat(existsSync(join(studio(id), 'brief.json')) && s.mode !== 'demo', '请使用 App Studio 创建的运行')
  if (accepted) requireThat(s.status === 'ACCEPTED', '应用尚未通过验收，当前状态 ' + s.status)
  if (s.status !== 'STALE') {
    const runner = readFileSync(join(root(id), 'baseline', 'browser.test.mjs'), 'utf8')
    requireThat(runner.includes('"harness":"' + harnessId() + '"'), '浏览器检查程序已更新，请从已核实的需求重新验收')
  }
  return s
}

export async function startApp(brief) {
  requireThat(isText(brief?.goal) && isText(brief?.contract), '需求须包含非空 goal、contract 和 scenarios')
  validateScenarios(brief.scenarios)
  const browser = await browserPath()
  requireThat(browser, '未找到 Chromium 浏览器，请运行 npm run setup')
  const id = 'app-' + randomUUID().slice(0, 8)
  const dir = studio(id)
  const source = join(dir, 'source')
  let previous
  if (brief.baseRun !== undefined) previous = current(brief.baseRun, true)
  for (const d of [resolve('.devdelivery'), resolve('.devdelivery/studio'), dir, source]) ownDir(d)
  if (previous) copyFiles(previous.candidateDir, source, files)
  else for (const f of files) atomic(join(source, f), '')
  const suite = { scenarios: brief.scenarios, browser, harness: harnessId(), evidence: join(dir, 'screens') }
  const waitMs = brief.scenarios.flatMap(s => s.steps).reduce((sum, [op, ms]) =>
    op === 'wait' ? sum + ms : sum, 0)
  const testSource = 'import { runBrowserSuite } from ' + JSON.stringify(new URL('./studio-browser.mjs', import.meta.url).href)
    + '\nawait runBrowserSuite(' + JSON.stringify(suite) + ')\n'
  atomic(join(source, 'browser.test.mjs'), testSource)
  const spec = {
    id, goal: brief.goal, acceptance: brief.scenarios.map(s => s.name),
    rules: [
      '本地离线 Web 应用。全部静态文件在 web/。index.html 引入 ./styles.css 和 <script defer src="./app.js"></script>。禁用远程资源和构建工具。',
      '页面在 390px 和桌面宽度均须可用。提供语义标签、键盘焦点与清晰反馈。用户输入按文本渲染。',
      '遵守团队约定 ' + brief.contract,
      '检查步骤 ' + JSON.stringify(brief.scenarios),
      ...(previous ? ['保留上一版功能与数据格式。起点为 ' + previous.runId] : [])
    ],
    builders: [
      { id: 'design', goal: '完成可访问的真实页面、响应式排版与视觉设计。按约定提供全部 DOM 元素。脚本独立实现。',
        read: files.slice(0,2), write: files.slice(0,2), dependsOn: [], context: ['design'] },
      { id: 'logic', goal: '实现完整交互、状态和用户所需业务行为。严格按约定读写 DOM。',
        read: [files[2]], write: [files[2]], dependsOn: [], context: ['logic'] }
    ],
    context: [
      { id: 'design', text: '使用系统字体、原生 HTML、CSS 和内联图形。不要写占位按钮或内联事件。仅在宿主要求且已提供主题代码时可内嵌主题初始化，业务逻辑全部在 app.js。' },
      { id: 'logic', text: '请使用普通浏览器 JS，按业务决定是否需要本地存储。不要依赖构建步骤或外部 API。' }
    ],
    checks: [{ id: 'browser', file: 'browser.test.mjs', regression: false,
      covers: brief.scenarios.map((_, i) => i) }],
    timeoutMs: 120000 + 2 * waitMs, maxRounds: 3
  }
  saveJSON(join(dir, 'brief.json'), brief)
  saveJSON(join(dir, 'task.json'), spec)
  return dispatch('start', [join(dir, 'task.json'), '--id', id])
}

function stage(view) {
  requireThat(view.status === 'BUILDING', '需要 BUILDING 状态')
  while (view.next[0]?.action === 'build') {
    const item = view.next[0]
    const packet = parse(item.packet)
    for (const name of packet.write)
      requireThat(isText(readFileSync(join(item.workspace, name), 'utf8')), '交付文件为空 ' + name)
    view = dispatch('submit', [view.id, item.builderId])
  }
  return view
}

function receipt(id, file) {
  const view = current(id)
  requireThat(view.status === 'REVIEWING', '当前状态无法提交新结论 ' + view.status)
  const records = parse(file)
  requireThat(Array.isArray(records) && records.length === view.next.length &&
    view.next.every(n => records.some(r => r?.role === n.role)), '请提供待提交角色的 JSON 报告数组')
  for (const entry of view.next) {
    const record = records.find(r => r.role === entry.role)
    for (const key of ['runId','candidate','round','role'])
      requireThat(record[key] === entry.reportTemplate[key], '报告身份不匹配 ' + key)
  }
  let result = view
  for (const entry of view.next) {
    const record = records.find(r => r.role === entry.role)
    saveJSON(entry.responseFile, record)
    result = dispatch('report', [id,entry.responseFile])
    if (result.status !== 'REVIEWING') break
  }
  return result
}

function evidence(s) {
  if (!s.candidateDir || s.status === 'STALE') return {}
  const hash = fingerprint(snapshot(join(s.candidateDir, 'web')))
  const dir = join(studio(s.id), 'screens', hash)
  return { screenshots: existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.png')).map(f => local(join(dir, f))) : [],
    logs: s.checks.map(c => c.candidate?.log).filter(Boolean).map(f => local(join(root(s.id), f))) }
}

export function summary(s) {
  const { runId, status, round, next, message, report, candidate, candidateDir, checks } = s
  return { runId, status, round, message, report, candidate, candidateDir, checks, ...evidence(s), next }
}

export async function showApp(id, waitMs = 2500) {
  const view = current(id, true)
  const source = resolve(view.candidateDir, 'web')
  const target = resolve('apps', id)
  const expected = snapshot(source)
  requireThat(fingerprint(Object.keys(expected)) === fingerprint(['app.js','index.html','styles.css']),
    '应用文件范围不匹配')
  ownDir(resolve('apps'))
  if (!existsSync(target)) {
    const pending = target + '-' + randomUUID() + '.pending'
    copyFiles(source, pending, Object.keys(expected))
    requireThat(fingerprint(snapshot(pending)) === fingerprint(expected), '应用副本校验失败')
    renameSync(pending, target)
  }
  requireThat(fingerprint(snapshot(target)) === fingerprint(expected),
    '导出目录已有不同内容。请保留自己的改动，移动该目录后重试。')
  const checked = current(id, true)
  requireThat(checked.candidate === view.candidate, '候选已变化')
  const preview = await launchPreview({ runId: id, candidate: checked.candidate, directory: source, waitMs })
  saveJSON(resolve('.devdelivery/studio/latest.json'), { runId: id })
  return { ...summary(checked), app: local(target), preview }
}

export async function executeStudio([cmd, id, arg, ...extra]) {
  requireThat(extra.length === 0, '参数过多')
  if (cmd === 'start') return summary(await startApp(parse(id)))
  if (cmd === 'status' && !id) return previewStatus()
  if (cmd === 'stop') return stopPreview()
  if (cmd === 'preview') return showApp(id || parse('.devdelivery/studio/latest.json').runId)
  if (cmd === 'finish') {
    const view = receipt(id, arg)
    return view.status === 'ACCEPTED' ? showApp(id) : summary(view)
  }
  if (cmd === 'resume') {
    requireThat(slug(id) && existsSync(join(studio(id), 'brief.json')), '请指定 App Studio 运行编号')
    return summary(dispatch('resume', [id]))
  }
  const s = current(id)
  if (cmd === 'status' || cmd === 'next') return summary(s)
  if (cmd === 'stage') return summary(stage(s))
  if (cmd === 'integrate' || cmd === 'retry') return summary(dispatch(cmd,[id]))
  if (cmd === 'return') return summary(dispatch(cmd,[id,arg]))
  throw new Error('请查看 node bin/studio.mjs --help')
}
