import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse, saveJSON, snapshot } from '../src/contract.mjs'
import { validateScenarios } from '../src/studio-browser.mjs'
import { executeStudio } from '../src/studio.mjs'

const brief = {
  goal: '做一个记录下次观星地点的网页，刷新后保留选择。',
  contract: '在 #site 填入地点，点击 #pin，#choice 展示下次观星地点。',
  scenarios: [{
    name: '保存观星地点，刷新后仍可见',
    steps: [['fill', '#site', '莲花峰'], ['click', '#pin'], ['text', '#choice', '莲花峰'],
      ['reload'], ['text', '#choice', '莲花峰']]
  }]
}

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>观星计划</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="./styles.css"><script defer src="./app.js"></script></head>
<body><main><h1>观星计划</h1><label>下次地点 <input id="site"></label>
<button id="pin">保存</button><p id="choice">未选择</p></main></body></html>`

function submitDesign(view) {
  const design = view.next.find(action => action.builderId === 'design')
  writeFileSync(join(design.workspace, 'web/index.html'), html)
  writeFileSync(join(design.workspace, 'web/styles.css'), 'main { margin: 1em auto; max-width: 30rem }')
}

function submitLogic(view, persist) {
  const logic = view.next.find(action => action.builderId === 'logic')
  const js = [
    "const choice = document.querySelector('#choice')",
    "choice.textContent = localStorage.getItem('site') || '未选择'",
    "document.querySelector('#pin').addEventListener('click', () => {",
    "  choice.textContent = document.querySelector('#site').value",
    persist ? "  localStorage.setItem('site', choice.textContent)" : '',
    '})'
  ].join('\n')
  writeFileSync(join(logic.workspace, 'web/app.js'), js)
}

test('等待与刷新都需要后续断言，每个场景可以分别等待最多五秒', () => {
  const click = ['click', '#begin']
  const check = ['visible', '#clock']
  const validate = (...steps) => validateScenarios([{ name: '计时', steps }])
  for (const ms of [0, -1, 0.5, Infinity, NaN, '1200', 5001]) {
    assert.throws(() => validate(click, ['wait', ms], check), /wait/)
  }
  assert.throws(() => validate(click, ['wait', 3000], check, ['wait', 2001], check), /5000/)
  for (const step of [['wait', 1200], ['reload']]) {
    assert.throws(() => validate(step, check), /操作控件/)
    assert.throws(() => validate(click, check, step), /断言/)
  }
  validateScenarios(['甲', '乙'].map(name => ({
    name, steps: [click, ['wait', 1200], check, ['wait', 3800], check]
  })))
})

async function addTimer(previous) {
  const original = snapshot(previous.app)
  const scenario = {
    name: '启动一秒后暂停观星计时，等待后仍处于暂停状态',
    steps: [['click', '#begin'], ['wait', 1200], ['click', '#pause'], ['text', '#clock', '暂停 · 已满一秒'],
      ['wait', 200], ['text', '#clock', '暂停 · 已满一秒']]
  }
  saveJSON('timer.json', { baseRun: previous.runId, goal: '在原有观星计划上增加计时与暂停',
    contract: brief.contract + ' 点击 #begin 开始，#pause 暂停，#clock 指示计时状态与是否满一秒。',
    scenarios: [...brief.scenarios, scenario] })
  const edit = await executeStudio(['start', 'timer.json'])
  assert.notEqual(edit.runId, previous.runId)
  const design = edit.next.find(action => action.builderId === 'design')
  const logic = edit.next.find(action => action.builderId === 'logic')
  const markup = join(design.workspace, 'web/index.html')
  const styles = join(design.workspace, 'web/styles.css')
  const script = join(logic.workspace, 'web/app.js')
  for (const [file, seed] of [['index.html', markup], ['styles.css', styles], ['app.js', script]]) {
    assert.deepEqual(readFileSync(seed), readFileSync(join(previous.app, file)))
  }
  writeFileSync(markup, readFileSync(markup, 'utf8').replace('</main>',
    '<button id="begin">开始</button><button id="pause">暂停</button><p id="clock">待计时</p></main>'))
  writeFileSync(styles, '\n#clock { font-weight: bold }', { flag: 'a' })
  writeFileSync(script, [
    '', "const clock = document.querySelector('#clock')", 'let started',
    "document.querySelector('#begin').onclick = () => {",
    "  started = performance.now(); clock.textContent = '计时中'",
    '}',
    "document.querySelector('#pause').onclick = () => {",
    "  clock.textContent = performance.now() - started >= 1000 ? '暂停 · 已满一秒' : '暂停 · 不足一秒'",
    '}'
  ].join('\n'), { flag: 'a' })
  await executeStudio(['stage', edit.runId])
  const built = await executeStudio(['integrate', edit.runId])
  assert.equal(built.status, 'REVIEWING', JSON.stringify(built.logs?.map(parse)))
  assert.equal(built.checks[0].candidate.pass, 4)
  assert.deepEqual(snapshot(previous.app), original)
  assert.deepEqual(snapshot(join(previous.candidateDir, 'web')), original)
  assert.equal((await executeStudio(['status'])).candidate, previous.candidate)
}

test('观星地点从浏览器刷新失败到修复，双回执后才预览，迭代新版本保留原文件', async t => {
  const original = process.cwd()
  const work = mkdtempSync(join(tmpdir(), 'app studio '))
  process.chdir(work)
  t.after(async () => {
    try { await executeStudio(['stop']) } finally {
      process.chdir(original)
      rmSync(work, { recursive: true, force: true })
    }
  })

  saveJSON('brief.json', brief)
  const start = await executeStudio(['start', 'brief.json'])
  const run = (command, ...args) => executeStudio([command, start.runId, ...args])
  assert.equal(start.status, 'BUILDING')
  submitDesign(start)
  submitLogic(start, false)
  await run('stage')
  const failed = await run('integrate')
  assert.equal(failed.status, 'REWORK', JSON.stringify(failed.logs?.map(parse)))
  assert.ok(failed.screenshots.some(name => name.endsWith('-failed.png')))
  assert.ok(parse(failed.logs[0]).cases.some(item => !item.pass && item.detail.includes('#choice')))
  await assert.rejects(run('preview'), /验收/)
  assert.equal((await executeStudio(['status'])).running, false)

  const retry = await run('retry')
  assert.equal(retry.round, 2)
  submitLogic(retry, true)
  await run('stage')
  const review = await run('integrate')
  assert.equal(review.status, 'REVIEWING', JSON.stringify(review.logs?.map(parse)))
  assert.notEqual(review.candidate, failed.candidate)
  const result = parse(review.logs[0])
  assert.equal(result.candidate, review.candidate)
  for (const width of [390, 1280]) {
    assert.ok(result.cases.some(item => item.name.includes(width + 'px') && item.pass))
    assert.ok(review.screenshots.some(name => name.endsWith('-' + width + '.png') && existsSync(name)))
  }

  const reports = review.next.map(item => ({
    ...item.reportTemplate, status: 'PASS',
    summary: item.role === 'reviewer' ? '测试回执，保存与读取使用同一个存储键' : '测试回执，刷新后两个视口都显示目标地点'
  }))
  saveJSON('opinions.json', reports.slice(0, 1))
  await assert.rejects(run('finish', 'opinions.json'), /报告/)
  assert.equal(existsSync('apps'), false)
  saveJSON('opinions.json', reports)
  const done = await run('finish', 'opinions.json')
  assert.equal(done.status, 'ACCEPTED')
  assert.equal(done.preview.candidate, review.candidate)
  assert.equal(done.preview.shown, false)
  assert.match(await (await fetch(done.preview.url)).text(), /观星计划/)
  assert.deepEqual(readdirSync(done.app).sort(), ['app.js', 'index.html', 'styles.css'])
  await addTimer(done)
  const localFile = join(done.app, 'index.html')
  writeFileSync(localFile, '本地手动编辑')
  await assert.rejects(executeStudio(['preview']), /不同内容/)
  assert.equal(readFileSync(localFile, 'utf8'), '本地手动编辑')
  assert.equal((await executeStudio(['stop'])).stopped, true)
  await assert.rejects(fetch(done.preview.url))
})
