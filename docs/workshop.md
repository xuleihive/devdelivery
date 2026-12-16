# 用 GitHub Copilot 交付一项可验收的改动

这份公开讲稿沿用八页分享的故事线。前 15 分钟用离线演练讲清设计，后面的协作实验供现场加练或会后自学。准备 Node.js 22 或更高版本，在仓库根目录运行命令。离线演练无需安装依赖或登录账号。

## 15 分钟讲稿

### 1　开场，0–1 分钟

我想从一个代码评审问题讲起。Copilot 说修好了，测试也通过了。如果把这组测试放回修复前的代码，能看到原来的错误吗？先让大家预测一下结果。

### 2　我怎样分工，1–3 分钟

我的起点是让主会话负责实现和基础检查，另一个角色只读审查。遇到权限、数据范围或跨模块行为，再请独立测试者从验收条件出发设计场景。我希望每次交接都能说清楚目标、允许修改的文件，以及审查结论适用的代码版本。这个教学项目把两个练习都设为必须收到审查和验证两份意见。

### 3　把测试放回旧代码，3–5 分钟

```sh
node bin/dd.mjs demo percentage
```

打开输出中 `report` 指向的本地 HTML，点击旧实现和候选版本的日志。旧实现 6 项通过、2 项失败，负整数和负小数都漏过了下限。参考实现 8 项全部通过。确认失败来自断言，加载失败或超时无法证明测试抓到了原问题。

两个 `demo` 都采用参考实现和预设角色意见，现场执行真实的本地测试。这里的数字只描述随项目提供的练习。

### 4　从个人做法到七种职责，5–7 分钟

主控 DevDelivery 组织交付。新需求由 Analyst 明确验收条件，Planner 确定依赖与接口，Builder 完成各自的改动。Integrator 核对模块衔接，Reviewer 审查代码，Verifier 核对行为证据。已有任务契约时可以直接进入实现。让大家指出哪些职责需要独立判断，哪些步骤适合交给程序强制检查。

### 5　给不同角色准备上下文，7–8 分钟

打开 [订单任务契约](../examples/orders/task.json)。两个 Builder 共享验收条件和接口规则，分别获得店铺范围与下载行为的说明。任务包记录选中的上下文、来源和省略的条目。这里用显式引用筛选内容，只需读 JSON 就能解释每项资料为什么出现。

### 6　从两个模块到一个候选，8–11 分钟

```sh
node bin/dd.mjs demo orders
```

打开第二份报告。两个 Builder 没有前置依赖，分别写入不同文件，具备并行条件。离线演练依次应用参考实现，由运行器集成后统一测试。旧实现 10 项失败，候选 10 项通过。沿着拒绝场景检查服务返回值与前端提示，确认失败时没有下载指令。这组测试覆盖内存中的纯函数，实际浏览器下载还需要独立验证。

### 7　旧报告什么时候失效，11–13 分钟

请大家找到候选指纹。假如审查通过后又改了代码，先前的结论还适用吗？运行器会核对运行编号、轮次、角色和候选指纹。意外改动已固定的候选会触发 `STALE`。正常返工会进入新一轮，即使内容相同也要重新收集意见。进程中断时先核对状态和日志，再恢复原运行。

### 8　带回自己的团队，13–15 分钟

建议先选一项真实修复，写清验收条件，保存能复现原问题的测试。再挑写入范围独立的任务试并行。最后把发布授权和上线后的验证交给团队已有的发布流程。本项目的 `ACCEPTED` 只代表本地验收。请每位参与者选一条验收条件，并说出愿意接受的证据。

## 用 Copilot 完成练习

在支持自定义 Agent 和子 Agent 委派的 VS Code 会话中打开仓库根目录，登录 GitHub Copilot，选中 **DevDelivery**，发送下面的任务。

```text
请完成 orders 练习，不读取 solution。分别委派接口和页面实现，
集成后让审查者和验证者独立核对同一个候选。
给出运行编号、本地报告、实际测试结果和未覆盖内容。
```

查看实际委派记录和两份报告。运行器本身不调用模型。本版本尚未在登录后的 Copilot 会话里完成端到端验证，角色加载和委派能力取决于宿主。若缺少能力，可用下面的手动实验练习交接。

## 手动走完一次协作

本实验由参与者扮演各个角色。`start` 使用协作协议，界面的协作模式标签只说明运行模式。请在意见中注明人工核对的范围。下面使用新编号 `lab-math`，重复练习时在所有命令和路径中换成同一个新编号。

**领取任务。**

```sh
node bin/dd.mjs start percentage --id lab-math
node bin/dd.mjs next lab-math
```

打开 `next[0].packet` 指向的任务包，核对读写范围。只编辑 `.devdelivery/runs/lab-math/rounds/1/work/math/percentage.mjs`，保存以下实现。

```js
export function clampPercentage(value) {
  return Math.max(0, Math.min(value, 100))
}
```

**交付改动。** 提交后按 `next` 的提示核对产物，再集成并查看测试结果。

```sh
node bin/dd.mjs submit lab-math math
node bin/dd.mjs next lab-math
node bin/dd.mjs integrate lab-math
node bin/dd.mjs next lab-math
```

**分别核对两份报告。** 到达 `REVIEWING` 后，`next` 数组列出两个待办。请两位参与者分别打开各自的 `packet`。Reviewer 对照验收条件阅读候选源码，Verifier 对照测试文件和两份运行日志，核实失败原因及未覆盖项。

每人将自己待办里的 **`reportTemplate` 对象本身** 复制到对应的 `responseFile`，保存为 JSON。原样保留 `runId`、`round`、`candidate` 完整指纹和 `role`。根据实际核对结果填写非空 `summary`，另三个字段按下表填写。两项列表都使用 JSON 字符串数组。

| status | findings | unchecked |
| --- | --- | --- |
| `PASS` | `[]` | `[]` |
| `CHANGES_REQUESTED` | 至少一条具体修改意见 | 未核实的事项，无则填 `[]` |
| `BLOCKED` | 已知问题，无则填 `[]` | 至少一项无法核实的内容 |

依次提交。首份意见若已使任务阻塞，先停下核实原因。两份均通过且执行证据完整时，状态变为 `ACCEPTED`。

```sh
node bin/dd.mjs report lab-math .devdelivery/runs/lab-math/rounds/1/responses/reviewer.json
node bin/dd.mjs report lab-math .devdelivery/runs/lab-math/rounds/1/responses/verifier.json
node bin/dd.mjs status lab-math
```

## 故障练习

**让测试退回一次。** 用新编号 `lab-rework` 启动同一练习，第一轮保留初始实现直接提交。集成预期返回退出码 2。逐行运行，观察 `REWORK` 和第二轮任务包里的 `feedback`。

```sh
node bin/dd.mjs start percentage --id lab-rework
node bin/dd.mjs submit lab-rework math
node bin/dd.mjs integrate lab-rework
node bin/dd.mjs status lab-rework
node bin/dd.mjs retry lab-rework
node bin/dd.mjs next lab-rework
```

在第二轮的 `workspace` 修复问题，继续使用本轮生成的路径。讨论为什么要保留上一轮结果，同时重新收集审查意见。

**演示证据失效。** 另开一次可丢弃的演练，执行 `node bin/dd.mjs demo percentage --id lab-stale`。仅在本次输出的 `candidateDir` 内给 `percentage.mjs` 加一行注释并保存。执行 `node bin/dd.mjs status lab-stale`，刷新报告，观察 `STALE`。即使注释不改变函数行为，原指纹也已无法证明这份文件经过验收。
