import assert from 'node:assert/strict'
import test from 'node:test'
import { exportOrders } from './api.mjs'
import { exportAction } from './ui.mjs'

const user = { storeId: 'east', canExport: true }
const orders = [
  { storeId: 'east', id: 'A2', item: '茶' },
  { storeId: 'west', id: 'B1', item: '米' },
  { storeId: 'east', id: 'A1', item: '面包' }
]
const csv = 'id,item\r\nA2,茶\r\nA1,面包\r\n'
const denied = { kind: 'error', message: '没有导出权限' }
const failed = { kind: 'error', message: '导出失败，请稍后重试' }

test('仅保留当前店铺的订单，按输入顺序导出指定列', () => {
  assert.deepEqual(exportOrders(user, orders), { status: 200, csv })
})

test('用户缺失或权限不足时只返回拒绝状态', () => {
  for (const actor of [null, { ...user, canExport: false }, { ...user, canExport: 'true' }]) {
    assert.deepEqual(exportOrders(actor, orders), { status: 403 })
  }
})

test('店铺标识无效时拒绝导出', () => {
  for (const storeId of [undefined, '', '  ', 1]) {
    assert.deepEqual(exportOrders({ ...user, storeId }, orders), { status: 403 })
  }
})

test('两列都能处理逗号、双引号和字段内换行', () => {
  const row = { storeId: 'east', id: 'A,3', item: '茶 "春"\n第二批' }
  assert.deepEqual(exportOrders(user, [row]), {
    status: 200,
    csv: 'id,item\r\n"A,3","茶 ""春""\n第二批"\r\n'
  })
})

test('没有可见订单时只导出表头', () => {
  for (const rows of [[], [orders[1]]]) {
    assert.deepEqual(exportOrders(user, rows), { status: 200, csv: 'id,item\r\n' })
  }
})

test('页面将成功响应转换为下载指令', () => {
  assert.deepEqual(exportAction({ status: 200, csv }), {
    kind: 'download', filename: 'orders.csv', content: csv
  })
})

test('页面收到拒绝响应时只显示权限提示', () => {
  assert.deepEqual(exportAction({ status: 403 }), denied)
})

test('其他失败或缺失响应时只提示重试', () => {
  for (const response of [{ status: 500 }, { status: 200 }, undefined]) {
    assert.deepEqual(exportAction(response), failed)
  }
})

test('集成后，授权用户收到当前店铺的 CSV', () => {
  assert.deepEqual(exportAction(exportOrders(user, orders)), {
    kind: 'download', filename: 'orders.csv', content: csv
  })
})

test('集成后，未获授权的用户只收到权限提示', () => {
  const response = exportOrders({ ...user, canExport: false }, orders)
  assert.deepEqual(exportAction(response), denied)
})
