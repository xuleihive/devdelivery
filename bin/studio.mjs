#!/usr/bin/env node
import { executeStudio } from '../src/studio.mjs'

const args = process.argv.slice(2)
if (!args.length || ['-h','--help','help'].includes(args[0])) {
  console.log([
    'App Studio / Node 22+',
    '  npm run setup                       为 VS Code Agents 窗口准备浏览器检查环境',
    '  New Session → 选择本仓库 → 键入 /agent 后按 Tab → 选 App Studio 并回车',
    '  npm run setup:vscode                可选：另装普通编辑器窗口的右侧预览扩展',
    '  npm run app -- "描述你的应用"         可选：通过 Copilot CLI 启动 App Studio',
    '  node bin/studio.mjs start BRIEF.json',
    '  node bin/studio.mjs stage|integrate|retry|resume RUN',
    '  node bin/studio.mjs return RUN "原因"',
    '  node bin/studio.mjs finish RUN REPORTS.json',
    '  node bin/studio.mjs preview [RUN]',
    '  node bin/studio.mjs status [RUN]',
    '  node bin/studio.mjs stop'
  ].join('\n'))
} else {
  try {
    if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('请使用 Node.js 22 或更高版本')
    const result = await executeStudio(args)
    if (result.preview?.running) console.log('App Studio ready ' + result.preview.url)
    console.log(JSON.stringify(result, null, 2))
    if (['BLOCKED','STALE','REWORK'].includes(result.status) && args[0] !== 'status') process.exitCode = 2
  } catch (error) {
    console.error('App Studio · ' + error.message)
    process.exitCode = 1
  }
}
