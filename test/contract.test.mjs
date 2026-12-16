import assert from 'node:assert/strict'
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { snapshot, validate } from '../src/contract.mjs'

const example = fileURLToPath(new URL('../examples/orders/', import.meta.url))
const source = join(example, 'source')
const files = snapshot(source)
const original = JSON.parse(readFileSync(join(example, 'task.json'), 'utf8'))

function orders() {
  const spec = structuredClone(original)
  const api = spec.builders.find(b => b.id === 'api')
  const ui = spec.builders.find(b => b.id === 'ui')
  return { spec, api, ui, check: spec.checks[0] }
}

test('订单示例允许两个 Builder 并行开发并共同读取固定测试', () => {
  const { spec, api, ui, check } = orders()
  for (const builder of [api, ui]) {
    assert.deepEqual(builder.dependsOn, [])
    assert.ok(builder.read.includes(check.file))
  }
  assert.doesNotThrow(() => validate(spec, files))
})

test('声明上游依赖后，页面任务可以读取接口任务将要生成的新文件', () => {
  const { spec, api, ui } = orders()
  const contract = 'generated/order-schema.json'
  assert.ok(!Object.hasOwn(files, contract))
  api.write.push(contract)
  ui.dependsOn.push(api.id)
  ui.read.push(contract)
  spec.builders.reverse()
  assert.doesNotThrow(() => validate(spec, files))
})

test('不同 Builder 不能同时认领同一个写入文件', () => {
  const { spec, api, ui } = orders()
  ui.write.push(api.write[0])
  assert.throws(() => validate(spec, files), /写入冲突/)
})

test('保留其余检查也不能遗漏一条验收条件', () => {
  const { spec, check } = orders()
  check.covers.pop()
  assert.throws(() => validate(spec, files), /验收条件/)
})

test('即使页面任务依赖接口任务，接口任务也不能改写固定测试', () => {
  const { spec, api, ui, check } = orders()
  api.write.push(check.file)
  ui.dependsOn.push(api.id)
  assert.throws(() => validate(spec, files), /只读 Node 测试文件/)
})

test('只改变测试内容也会改变候选快照', t => {
  const { check } = orders()
  const copy = mkdtempSync(join(tmpdir(), 'devdelivery-contract-'))
  t.after(() => rmSync(copy, { force: true, recursive: true }))
  cpSync(source, copy, { recursive: true })
  assert.deepEqual(snapshot(copy), files)
  appendFileSync(join(copy, check.file), '\n// changed\n')
  const current = snapshot(copy)
  assert.deepEqual(Object.keys(files).filter(path => files[path] !== current[path]), [check.file])
})

test('接口任务和页面任务互相等待时拒绝计划', () => {
  const { spec, api, ui } = orders()
  api.dependsOn.push(ui.id)
  ui.dependsOn.push(api.id)
  assert.throws(() => validate(spec, files), /依赖成环/)
})

test('即使旧版本已有同名文件，读取另一任务的产物也需要声明依赖', () => {
  const { spec, api, ui } = orders()
  ui.read.push(api.write[0])
  assert.throws(() => validate(spec, files), /声明依赖/)
})

test('任务只能请求知识目录中存在的上下文', () => {
  const { spec, ui } = orders()
  ui.context.push('missing-style-guide')
  assert.throws(() => validate(spec, files), /未定义的上下文/)
})

test('读取、写入和检查文件都必须是规范的相对路径', () => {
  for (const path of ['../api.mjs', 'src/../ui.mjs', '/orders.test.mjs', 'a//b.mjs', 'a\\b.mjs', '.hidden/test.mjs']) {
    for (const field of ['read', 'write', 'check']) {
      const { spec, api, check } = orders()
      if (field === 'check') check.file = path
      else api[field].push(path)
      assert.throws(() => validate(spec, files), /相对路径/, field + ' ' + path)
    }
  }
})
