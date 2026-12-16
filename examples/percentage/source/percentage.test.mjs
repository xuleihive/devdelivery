import assert from 'node:assert/strict'
import test from 'node:test'
import { clampPercentage } from './percentage.mjs'

const scenarios = [
  ['保留正常值', 25, 25],
  ['超过上限时返回 100', 150, 100],
  ['负整数归零', -25, 0],
  ['负小数归零', -0.5, 0],
  ['保留下限', 0, 0],
  ['保留正常小数', 25.5, 25.5],
  ['保留上限', 100, 100],
  ['保留 NaN', NaN, NaN]
]

for (const [label, input, expected] of scenarios) {
  test(label, () => {
    assert.equal(clampPercentage(input), expected)
  })
}
