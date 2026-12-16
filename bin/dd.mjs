#!/usr/bin/env node
import { dispatch } from '../src/workflow.mjs'

const [command, ...args] = process.argv.slice(2)
if (!command || ['help', '-h', '--help'].includes(command)) {
  console.log([
    'DevDelivery 2.0  /  Node.js 22+',
    '  node bin/dd.mjs demo orders|percentage [--id NAME]',
    '  node bin/dd.mjs start orders|percentage|FILE/task.json [--id NAME]',
    '  node bin/dd.mjs next|status|integrate|retry|resume RUN',
    '  node bin/dd.mjs submit RUN BUILDER',
    '  node bin/dd.mjs return RUN "REASON"',
    '  node bin/dd.mjs report RUN RESPONSE.json',
    '  node bin/dd.mjs export RUN NEW_DIRECTORY',
    '',
    'demo 使用参考实现和预设角色意见。start 创建协作任务，所有结果只在本地保存。'
  ].join('\n'))
} else {
  try {
    if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('请使用 Node.js 22 或更高版本')
    const view = dispatch(command, args)
    const { runId, mode, round, status, candidate, candidateDir, report, message, next, checks } = view
    const summary = { runId, mode, round, status, candidate, candidateDir, report, message, next }
    if (command === 'status') console.log(JSON.stringify(view, null, 2))
    else console.log(JSON.stringify({ ...summary, checks }, null, 2))
    if (['STALE', 'BLOCKED', 'REWORK'].includes(status) && !['status', 'next'].includes(command)) {
      process.exitCode = 2
    }
  } catch (error) {
    console.error('DevDelivery · ' + error.message)
    process.exitCode = 1
  }
}
