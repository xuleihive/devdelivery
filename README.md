# DevDelivery

**用 GitHub Copilot 组织一次可以验收的交付。** 同一组回归测试放回旧代码，会抓到你刚刚修好的缺陷吗？这个项目用两组可以亲手运行的练习回答这个问题，并演示多人分工时，怎样让审查意见和测试记录始终对应同一份代码。

[English](README.en.md) · [15 分钟工作坊](docs/workshop.md) · [运行器与任务契约](docs/runtime.md) · [设计与取舍](docs/architecture.md)

## 一分钟跑通

准备 Node.js 22 或更高版本。项目只用 Node 内置模块，无需安装依赖。离线演练也无需登录 Copilot。

```sh
git clone https://github.com/xuleihive/devdelivery.git
cd devdelivery
node bin/dd.mjs demo percentage
node bin/dd.mjs demo orders
```

打开终端输出的 `report` 路径。它指向本地 HTML 文件，可以直接在浏览器打开。每次运行生成独立编号，结果保存在 `.devdelivery/runs/<runId>/`。

| 练习 | 起始代码 | 参考实现 | 值得观察的地方 |
| --- | --- | --- | --- |
| [百分比修复](examples/percentage/) | 6 项通过，2 项失败 | 8 项通过 | 同一组断言能否抓到负整数和负小数漏过下限的问题 |
| [订单 CSV 导出](examples/orders/) | 10 项都未通过 | 10 项通过 | 两个模块各自完成后，下载、拒绝和跨模块行为如何一起验收 |

`demo` 在独立目录里应用随项目提供的参考实现，使用预设的两份角色意见，现场执行基线和候选测试。运行器生成的 `ACCEPTED` 只表示这次本地验收通过。报告中可以查看每个测试的名称、断言结果和退出码。

![订单演练的本地 HTML 报告，展示测试对照、验收条件与角色意见](docs/report.png)

## 在 VS Code 里让 Copilot 完成一次任务

1. 打开仓库根目录，使用已登录 GitHub Copilot 且支持自定义 Agent 和子 Agent 的 VS Code 会话。
2. 在聊天的 Agent 选择器中选 **DevDelivery**。如果没有看到它，检查工作区自定义项是否已加载，再新建会话。
3. 发送下面这段任务。观察子 Agent 的实际调用记录，并在本地报告里核对它们检查的版本。

```text
请完成 orders 练习。让两个 Builder 分别实现接口和页面行为，
不要读取 solution。集成后请独立审查和验证同一候选，
最后给出本地报告、通过的检查和仍未覆盖的场景。
```

协作模式使用 `start` 创建任务。主控负责委派并调用本地运行器。运行器按依赖生成工作目录和任务包，接收产物，执行固定测试，再等待 Reviewer 和 Verifier 分别返回报告。角色调用由 Copilot 宿主提供，命令行本身不会发起模型请求。支持提示文件的 VS Code Local 会话还可以尝试 `/deliver orders`。

已验证本地运行器、手动协作协议与离线演练。当前发布尚未完成真实 Copilot 会话中的端到端委派验证，宿主工具权限与调用行为需要在自己的环境中确认。

遇到缺失的委派能力时，主控会按角色说明指出卡在哪一步。也可以用[手动练习](docs/workshop.md#手动走完一次协作)理解每个交接动作。

## 为什么要绑定候选版本

一次任务可能在等待审查时被再次修改。为了判断一份迟到的 PASS 还能不能用，运行器同时核对运行编号、轮次、角色和候选指纹。即使两轮代码内容相同，上一轮的报告也不能用于新一轮。

```mermaid
flowchart LR
  T[目标和验收条件] --> P[接口约定与任务依赖]
  P --> A[后端 Builder]
  P --> B[前端 Builder]
  A --> C[集成并固定候选]
  B --> C
  C --> X{执行本地检查}
  X -->|通过| R[独立审查]
  X -->|通过| V[独立验证]
  R --> G{同一候选的两份结论}
  V --> G
  G -->|两份通过| D[本地验收完成]
  X -->|失败| F[保留反馈并返工]
  G -->|要求修改| F
  F --> P
```

## 用在自己的任务上

把 [orders 契约](examples/orders/task.json) 和 `source/` 复制到新的任务目录。写清目标、可观察的验收条件、每个 Builder 的读写文件和依赖，准备可信的 Node 测试。自定义任务只需要 `task.json` 和 `source/`。

```sh
node bin/dd.mjs start scratch/my-task/task.json --id my-task
node bin/dd.mjs next my-task
```

真实任务按 [命令协议](docs/runtime.md) 继续，或让 DevDelivery 接手既有运行。每个任务的最终结果都留在本地。需要取出代码时，`export` 只向新目录复制验收通过的候选。

## 项目布局

| 目录 | 适合从哪里读起 |
| --- | --- |
| [七个 Agent](.github/agents/) | 从主控看按需委派，再看每个角色独立交付什么 |
| [证据检查 Skill](.github/skills/dd-evidence/SKILL.md) | 按验收条件复核代码、基线和日志 |
| [两个练习](examples/) | 目标、固定测试、起始代码和参考实现 |
| [本地运行器](src/) | 依赖、范围检查、集成、状态、报告与恢复 |
| [自动化测试](test/) | 观察过期报告、写入冲突、缺少证据时的实际处理 |

运行 `npm test` 检查项目。练习起始代码特意保留了缺陷，直接对它们执行测试会看到预期的失败。

本项目面向可信的本地 Node.js 小型任务。独立目录和工具配置可以减少误写，测试进程仍拥有当前用户的系统权限。只运行自己核实过的源码与测试。运行器不会验证模型身份、自动修改原工程或部署到生产环境。

项目采用 [MIT 许可证](LICENSE)。欢迎参考[参与改进](CONTRIBUTING.md)提出建议。
