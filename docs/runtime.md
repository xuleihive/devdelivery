# 运行器与任务契约

本地运行器让一次交付具有明确的输入、文件范围和验收记录。它管理文件与状态，GitHub Copilot 宿主负责调用角色。`demo` 使用参考实现和预设意见，`start` 等待真实的实现与角色报告。两种模式都执行本地 Node 测试。

从仓库根目录运行下面的命令。需要 Node.js 22 或更高版本，无需安装依赖。所有命令都是本地操作。

## 一次运行怎样推进

```mermaid
stateDiagram-v2
  [*] --> BUILDING: start
  BUILDING --> CHECKING: 全部提交后 integrate
  BUILDING --> REWORK: return 并保留候选
  CHECKING --> REVIEWING: 必需检查通过
  CHECKING --> REWORK: 检查失败或中断后恢复
  REVIEWING --> ACCEPTED: Reviewer 与 Verifier 同轮通过
  REVIEWING --> REWORK: 要求修改
  REVIEWING --> BLOCKED: 无法核实
  REWORK --> BUILDING: retry 下一轮
  REWORK --> BLOCKED: 耗尽轮次
```

图中返工还受 `maxRounds` 约束。到达最后一轮后，再次需要返工会直接进入 `BLOCKED`。运行期间发现已固定的代码、日志、任务包或运行环境发生变化，会进入 `STALE`。`ACCEPTED` 表示本地验收完成。

## 命令表

下面的 `RUN`、`BUILDER` 和 `FILE` 都要替换成实际参数。路径包含空格时加引号。

| 命令 | 使用时机 | 结果 |
| --- | --- | --- |
| `node bin/dd.mjs demo orders` | 观察完整离线流程 | 应用参考实现，执行测试，记录预设角色意见 |
| `node bin/dd.mjs demo percentage` | 观察回归证据 | 同一组测试在旧代码与修复上运行 |
| `node bin/dd.mjs start orders --id lab` | 开始协作练习 | 固定原始输入，生成就绪 Builder 的目录和任务包 |
| `node bin/dd.mjs start FILE/task.json --id lab` | 开始自己的任务 | 校验契约和源码后开始第一轮 |
| `node bin/dd.mjs next RUN` | 获取当前可做的动作 | 返回实际任务包、工作目录和后续命令 |
| `node bin/dd.mjs status RUN` | 查看完整进度 | 返回状态、检查、报告、事件和 HTML 路径 |
| `node bin/dd.mjs submit RUN BUILDER` | Builder 完成后 | 核对写入范围，固定交付文件，解锁下游任务 |
| `node bin/dd.mjs integrate RUN` | 所有 Builder 已提交且集成审阅完成 | 组装候选并执行固定测试 |
| `node bin/dd.mjs return RUN "具体原因"` | 所有 Builder 已提交，但集成审阅发现问题 | 保留候选和原因，进入返工或阻塞状态 |
| `node bin/dd.mjs report RUN FILE.json` | 处于 REVIEWING | 核对报告身份并登记结论 |
| `node bin/dd.mjs retry RUN` | 处于 REWORK 且还有轮次 | 沿用上一候选，携带反馈重新派发全部 Builder |
| `node bin/dd.mjs resume RUN` | 原命令异常结束之后 | 检查旧进程是否已消失，再恢复已保存进度 |
| `node bin/dd.mjs export RUN NEW_DIRECTORY` | 处于 ACCEPTED | 向新目录复制候选并核对指纹 |

运行编号只能使用小写字母开头的小写字母、数字和连字符，最长 64 位。省略 `--id` 时自动生成编号。已有编号不会被覆盖。同一运行的状态命令应串行执行，Builder 可以在各自目录中并行工作。

退出码 `0` 表示命令正常完成。`1` 表示参数、状态或完整性校验拒绝了操作。改变状态的命令返回 `2` 时，运行进入了 `REWORK`、`BLOCKED` 或 `STALE`。查询命令 `status` 与 `next` 在这些状态下仍返回 `0`，调用者必须同时读取 JSON 的 `status`。

## 写一个任务

任务目录只需要 `task.json` 和 `source/`。源码与测试使用普通文件，路径相对于 `source/`。示例的 `solution/` 只供离线演练使用，自己的任务无需提供参考答案。

```text
scratch/my-task/
  task.json
  source/
    math.mjs
    math.test.mjs
```

下面是最小的单模块任务契约。它假定 `source/` 中已经放入可信源码和测试。

```json
{
  "id": "math-fix",
  "goal": "修复数值范围处理",
  "acceptance": ["输入低于零时返回零，高于一百时返回一百"],
  "builders": [
    {
      "id": "math",
      "goal": "修复 math.mjs 中的范围处理函数",
      "dependsOn": [],
      "read": ["math.mjs", "math.test.mjs"],
      "write": ["math.mjs"],
      "context": ["range"]
    }
  ],
  "checks": [
    {
      "id": "math-test",
      "file": "math.test.mjs",
      "covers": [0],
      "regression": true
    }
  ],
  "context": [{"id": "range", "text": "上下限均包含边界值。"}],
  "rules": ["保持已有命名导出和测试文件不变。"],
  "maxRounds": 3,
  "timeoutMs": 15000
}
```

| 字段 | 约束与含义 |
| --- | --- |
| `id`、`goal` | 任务标识与非空目标 |
| `acceptance` | 非空且不重复的可观察验收条件 |
| `builders` | 至少一项。每项有独立 id、目标、依赖、读取和写入范围、上下文引用 |
| `dependsOn` | 只能引用已定义的 Builder，依赖不能成环 |
| `read`、`write` | 文件路径相对于任务源码。每个文件只允许一个 Builder 写入，固定检查文件保持只读 |
| `context` | 顶层列出带 id 的文本，Builder 用 id 选择需要的文本，可以为空数组 |
| `rules` | 所有任务包都携带的非空约束数组 |
| `checks` | 引用固定的 `.test.js`、`.test.mjs` 或 `.test.cjs` 文件。运行器直接调用 Node 测试命令 |
| `covers` | 验收条件的零起始下标。每一项验收必须至少关联一个检查 |
| `regression` | 为 true 时，同一检查还必须在基线上复现断言失败 |
| `maxRounds` | 正整数，包括初始轮次。示例使用 3 轮 |
| `timeoutMs` | 每个候选或基线检查进程的超时上限，单位毫秒。示例使用 15000 |

当一个 Builder 读取另一人的输出时，必须显式声明直接或间接依赖。只有上游提交之后，运行器才准备下游目录。独立 Builder 可以共享固定测试，却不能同时认领同一写入文件。

路径不接受上级目录、绝对路径、符号链接、隐藏文件和 `node_modules`。运行器检查忽略大小写后的路径冲突。当前任务模型适合无外部依赖的本地 Node 模块，不会安装包、拉取网络依赖或解析任意 shell 检查命令。

## Builder 获得什么

`next` 输出指向 JSON 任务包。它包括目标、验收条件、强制规则、Builder 目标、依赖、工作目录、读写范围、原始文件指纹，以及返工反馈。

上下文按契约中的 id 选取，附来源引用和内容指纹。没有选取的条目记录在 `omitted` 中，便于发现上下文选择是否漏项。当前实现使用显式映射，不进行语义检索或自动压缩。

Builder 在分配目录中修改 `write` 文件，然后让主控调用 `submit`。提交时，任何只读文件变动、额外创建的未授权文件或缺失的交付文件都会被拒绝。已提交的目录随后作为固定产物使用。再次修改原工作目录不会悄悄改掉已登记的产物。

## 测试怎样成为证据

每项检查在新的临时副本中执行，保存实际退出码、测试名称、断言错误、Node 版本、候选编号和日志摘要。候选必须退出成功、有实际测试、没有跳过或待办项，而且测试不能改变副本内的源码。

当 `regression` 为 true 时，基线需要退出失败，并且失败都来自断言。模块导入错误、缺少环境、超时和运行器异常不能充当缺陷复现。候选与基线还必须具有相同的测试名称集合。

新增功能如果没有合理的旧版本断言失败，可以使用 `regression` 为 false，并在验收条件与独立意见中说明覆盖边界。`covers` 只保证每项验收有声明的检查映射，检查是否真正充分仍需要 Reviewer 和 Verifier 判断。

## 两份报告如何登记

进入 `REVIEWING` 后，`next` 分别返回 Reviewer 和 Verifier 的任务包、建议的响应文件路径与 `reportTemplate`。复制模板的身份字段，再由对应角色填写结论。以下只演示格式，指纹必须使用本次实际值。

```json
{
  "runId": "lab",
  "round": 1,
  "candidate": "使用 next 返回的完整候选指纹",
  "role": "reviewer",
  "status": "PASS",
  "summary": "说明已核实的内容和依据",
  "findings": [],
  "unchecked": []
}
```

| 结论 | 必需内容 | 对流程的影响 |
| --- | --- | --- |
| `PASS` | 非空 summary，findings 与 unchecked 都为空 | 两种角色都通过且执行证据齐全后验收完成 |
| `CHANGES_REQUESTED` | findings 含具体修改项 | 等待另一角色后进入返工或轮次耗尽的阻塞 |
| `BLOCKED` | unchecked 含无法核实的事项 | 立即停止推进，保留证据 |

完全相同的回执可以重交，运行器只登记一次。同角色同轮的不同结论会被拒绝。不同运行、角色、轮次或候选的报告不能混用。返工后，即使代码字节没有变化，旧轮次的 PASS 也不可沿用。

运行器检查报告的结构和版本绑定。它没有模型身份认证、签名或访问控制，主控应保留宿主中的实际委派记录，避免把一人填写的两份 JSON 当成独立审查。

## 中断与保留现场

每个运行使用本机进程锁和原子状态文件替换，防止普通并发命令同时写入状态。异常退出可能留下锁。先确认原运行器和它的测试已经结束，再执行 `resume`。运行器不会抢走仍有活动进程的锁。

如果状态停在 `CHECKING`，恢复时会将结果不完整的这一轮退回或阻塞，随后由操作者核实原因。它不会自动重跑不确定是否结束的检查。其他阶段恢复已经持久化的进度。`BLOCKED` 需要解决未决条件后明确开始新任务，不能用 `resume` 绕过阻塞。

更改已固定的候选、基线、任务包、日志、运行器代码或 Node 环境，会使运行变为 `STALE`。旧运行记录用于调查，基于核实过的输入新建任务。状态摘要用于发现意外变化，不提供针对恶意文件编辑者的防篡改保证。

```text
.devdelivery/runs/<runId>/
  baseline/
  state.json
  view.json
  report.html
  logs/r1/
  rounds/1/
    work/
    submitted/
    candidate/
    packets/
    responses/
```

`state.json`、`view.json` 和 HTML 报告由运行器管理，人工不要修改。新轮次会保留前一轮的产物和反馈。`.devdelivery/` 已被 Git 忽略，其中可能包含本机路径、源码和日志，不属于公开演示资产。

## 适用边界

该运行器面向可信的单机协作。独立目录不是操作系统沙箱，测试仍以当前用户权限执行。超时管理不提供对恶意子进程树的完整隔离。涉及不可信代码时应另设容器或隔离执行环境。

当前版本没有分布式租约、模型成本计量、外部副作用事务、自动 Git 合并或部署。导出只复制到不存在的新目录，并逐文件核对候选。生产集成需要根据实际系统设计权限、发布、回滚和运维流程，参见[架构与演进](architecture.md)。
