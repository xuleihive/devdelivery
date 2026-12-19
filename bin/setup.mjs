#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { browserPath } from '../src/studio-browser.mjs'

function run(binary, args) {
  const result = spawnSync(binary, args, { stdio: 'inherit' })
  if (result.error || result.status !== 0) throw new Error(result.error?.message || '安装未完成，请检查上方输出')
}

async function setup() {
  if (parseInt(process.versions.node) < 22) throw new Error('请使用 Node.js 22 或更高版本')
  const checkOnly = process.argv.includes('--check')
  const expected = JSON.parse(readFileSync('package.json', 'utf8')).devDependencies['playwright-core']
  const dep = 'node_modules/playwright-core/package.json'
  if (!existsSync(dep) || JSON.parse(readFileSync(dep, 'utf8')).version !== expected) {
    if (checkOnly) throw new Error('请运行 npm run setup 安装浏览器依赖')
    if (process.env.npm_execpath) run(process.execPath, [process.env.npm_execpath, 'ci', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund'])
    else throw new Error('请从仓库根目录执行 npm run setup')
  }
  const agent = '.github/agents/app-studio.agent.md'
  if (!existsSync(agent)) throw new Error('请在包含 .github/agents 的仓库根目录运行')
  if (!await browserPath()) {
    if (checkOnly) throw new Error('请运行 npm run setup 安装 Chromium')
    run(process.execPath, [join('node_modules','playwright-core','cli.js'), 'install','chromium','--no-shell'])
  }
  const executablePath = await browserPath()
  if (!executablePath) throw new Error('请安装 Chrome 或通过 APP_STUDIO_BROWSER 指定浏览器可执行文件')
  if (!checkOnly) {
    const { chromium } = await import('playwright-core')
    const browser = await chromium.launch({ executablePath, headless: true })
    try { console.log('Browser ready · ' + browser.version()) }
    finally { await browser.close() }
  }
  console.log('App Studio · Node ' + process.versions.node + ' · ' + agent)
  if (!checkOnly && !process.argv.includes('--vscode')) {
    console.log('VS Code → Agents → New Session → This Computer → 选择当前仓库作为工作区（Branch）。')
    console.log('在 Copilot 输入框键入 /agent，按 Tab，选 App Studio 后回车。看到 Selected agent: App Studio 后发送需求。')
  }
  if (process.argv.includes('--vscode')) run(process.execPath, ['editor/setup.mjs'])
}
setup().catch(error => { console.error(error.message); process.exitCode = 1 })
