#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { previewStatus } from '../src/preview.mjs'

const goal = process.argv.slice(2).join(' ').trim()
if (!goal) {
  console.error('npm run app -- "帮我做一个能添加和删除卡片的看板"')
  process.exit(1)
}
const envCheck = spawnSync(process.execPath, ['bin/setup.mjs', '--check'], { stdio: 'inherit' })
if (envCheck.status !== 0) process.exit(1)
const prior = await previewStatus()
const args = [
  '--agent', 'app-studio', '--trust-folder', '--no-auto-update', '--disable-builtin-mcps',
  '--no-ask-user', '--allow-tool=write(scratch/**)', '--allow-tool=write(.devdelivery/runs/**)',
  '--allow-tool=shell(node:*)',
  '--allow-tool=read', '-p', goal
]
const run = spawnSync('copilot', args, { stdio: 'inherit' })
if (run.error?.code === 'ENOENT') {
  console.error('未找到 GitHub Copilot CLI。npm run app 是可选的终端入口。请在 VS Code 的 Agents 窗口新建会话，选择本仓库，键入 /agent 后按 Tab，选 App Studio 并回车。')
  process.exit(1)
}
if (run.status !== 0) process.exit(run.status || 1)
const current = await previewStatus()
if (!current.running || current.nonce === prior.nonce) {
  console.error('本次尚未启动新应用。请查看上方 Copilot 给出的具体原因。')
  process.exitCode = 2
} else console.log('App Studio ready ' + current.url)
