import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { fingerprint, isText, requireThat, sha, snapshot } from './contract.mjs'
import { serveFixture } from './preview.mjs'

export async function browserPath() {
  let chromium
  try { ({ chromium } = await import('playwright-core')) }
  catch { throw new Error('请在仓库根目录先执行 npm run setup') }
  const locations = [
    process.env.APP_STUDIO_BROWSER,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    ...[process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
      .filter(Boolean).flatMap(dir => ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
        .map(file => join(dir, file))),
    chromium.executablePath()
  ]
  return locations.find(file => file && existsSync(file))
}

const arity = { click: 2, fill: 3, select: 3, press: 3, reload: 1, wait: 2, text: 3, value: 3,
  visible: 2, hidden: 2, count: 3, checked: 3 }
const actions = ['click', 'fill', 'select', 'press']
const assertions = ['text', 'value', 'visible', 'hidden', 'count', 'checked']

export function validateScenarios(scenarios) {
  requireThat(Array.isArray(scenarios) && scenarios.length > 0 && scenarios.length <= 12,
    '请提供 1 至 12 个可执行的用户场景')
  const names = new Set()
  for (const s of scenarios) {
    requireThat(isText(s?.name) && !names.has(s.name) && Array.isArray(s.steps) && s.steps.length <= 40,
      '每个场景需要唯一名称和不超过 40 步的 steps')
    if (s.storage !== undefined) {
      requireThat(s.storage === 'unavailable' || (s.storage && typeof s.storage === 'object' &&
        !Array.isArray(s.storage) && Object.values(s.storage).every(v => typeof v === 'string')),
      'storage 需要字符串键值对或 unavailable')
    }
    names.add(s.name)
    let interacted = false
    let observed = false
    let waited = 0
    for (const step of s.steps) {
      requireThat(Array.isArray(step) && typeof step[0] === 'string' && Object.hasOwn(arity, step[0]) &&
        step.length === arity[step[0]] && (step.length === 1 || step[0] === 'wait' || isText(step[1])),
        '无效的交互步骤 ' + JSON.stringify(step))
      const [op, , value] = step
      if (op === 'wait') {
        requireThat(Number.isSafeInteger(step[1]) && step[1] > 0 && waited + step[1] <= 5000,
          'wait 需要正整数毫秒数，每个场景累计最多 5000 毫秒')
        waited += step[1]
      }
      if (step.length === 3) {
        requireThat(op === 'checked' ? typeof value === 'boolean'
          : op === 'count' ? Number.isSafeInteger(value) && value >= 0
          : ['fill','value'].includes(op) ? typeof value === 'string' : isText(value),
        '无效的交互预期 ' + JSON.stringify(step))
      }
      if (actions.includes(op)) interacted = true
      if (actions.includes(op) || op === 'wait' || op === 'reload') observed = false
      if (interacted && assertions.includes(op)) observed = true
    }
    requireThat(observed, s.name + ' 要实际操作控件，并在最后一次操作、等待或刷新后断言可观察的结果')
  }
}

async function perform(page, step) {
  if (step[0] === 'wait') return delay(step[1])
  const [op, selector, value] = step
  if (op === 'reload') return page.reload({ waitUntil: 'load' })
  const el = page.locator(selector)
  if (op === 'click') return el.click()
  if (op === 'fill') return el.fill(value)
  if (op === 'select') return el.selectOption(value)
  if (op === 'press') return el.press(value)
  if (op === 'visible' || op === 'hidden') return el.waitFor({ state: op })
  const deadline = Date.now() + 1800
  for (;;) {
    try {
      if (op === 'count') assert.equal(await el.count(), value)
      else {
        await el.waitFor({ state: 'visible' })
        if (op === 'checked') assert.equal(await el.isChecked(), value)
        if (op === 'text') assert.ok((await el.innerText()).includes(value), selector + ' 未显示 ' + value)
        if (op === 'value') assert.equal(await el.inputValue(), value)
      }
      return
    } catch (error) {
      if (Date.now() >= deadline) throw error
      await delay(60)
    }
  }
}

async function assertLayout(page) {
  const size = await page.evaluate(() => ({
    width: innerWidth, actual: document.documentElement.scrollWidth,
    visible: document.body.innerText.trim().length > 0 && document.body.getBoundingClientRect().height > 0
  }))
  assert.ok(size.visible, '页面没有显示可读内容')
  assert.ok(size.actual <= size.width + 1, '页面横向溢出 ' + size.actual + ' > ' + size.width)
}

export function harnessId() {
  return fingerprint(['studio-browser', 'preview-worker', 'preview'].map(name =>
    sha(readFileSync(new URL('./' + name + '.mjs', import.meta.url)))))
}

// Called from the frozen Node test, in the runner's temporary copy of the candidate.
export async function runBrowserSuite({ scenarios, browser, evidence, harness }) {
  assert.equal(harness, harnessId(), '浏览器检查程序发生变化，请重新创建应用任务')
  validateScenarios(scenarios)
  const { chromium } = await import('playwright-core')
  const site = resolve('web')
  const assets = fingerprint(snapshot(site))
  const shots = join(evidence, assets)
  mkdirSync(shots, { recursive: true })
  const server = await serveFixture(site)
  let engine
  try {
    engine = await chromium.launch({ executablePath: browser, headless: true, timeout: 15000,
      args: ['--no-first-run', '--disable-background-networking', '--disable-sync'] })
    for (const width of [1280, 390]) {
      for (const [index, scenario] of scenarios.entries()) {
        await test(scenario.name + ' · ' + width + 'px', async () => {
          const localStorage = typeof scenario.storage === 'object'
            ? Object.entries(scenario.storage).map(([name, value]) => ({ name, value })) : []
          const context = await engine.newContext({ viewport: { width, height: width === 390 ? 844 : 860 },
            storageState: { cookies: [], origins: [{ origin: new URL(server.url).origin, localStorage }] },
            serviceWorkers: 'block', locale: 'zh-CN', reducedMotion: 'reduce' })
          try {
            if (scenario.storage === 'unavailable') {
              await context.addInitScript(() => {
                Object.defineProperty(window, 'localStorage', {
                  get() { throw new DOMException('Storage disabled', 'SecurityError') }
                })
              })
            }
            const page = await context.newPage()
            const errors = []
            const prefix = join(shots, String(index + 1) + '-' + width)
            page.setDefaultTimeout(3000)
            page.on('pageerror', error => errors.push(error.message))
            page.on('response', response => { if (!response.ok() && response.status() >= 400) errors.push(response.status() + ' ' + response.url()) })
            await context.route('**/*', route => {
              const address = route.request().url()
              if (address.startsWith(server.url)) return route.continue()
              errors.push('不可离线加载 ' + address.slice(0, 120))
              return route.abort()
            })
            await page.goto(server.url, { waitUntil: 'load' })
            await assertLayout(page)
            if (!index) await page.screenshot({ path: prefix + '-initial.png', animations: 'disabled' })
            for (const step of scenario.steps) {
              try { await perform(page, step) }
              catch (error) {
                await page.screenshot({ path: prefix + '-failed.png', animations: 'disabled' }).catch(() => {})
                throw new Error(JSON.stringify(step) + ' ' + error.message.slice(0, 450))
              }
            }
            await assertLayout(page)
            await page.screenshot({ path: prefix + '.png', animations: 'disabled' })
            assert.deepEqual(errors, [], '渲染或加载失败 ' + errors.join(' / '))
          } finally { await context.close() }
        })
      }
    }
  } finally {
    await engine?.close()
    await server.close()
  }
}
