# DevDelivery

**在 VS Code 的 Agents 窗口里，用一句话让 GitHub Copilot 分工开发。** 一次导入协调流程和六个专业角色，直接在对话中看它们如何交接任务。

[![一键导入到 VS Code](https://img.shields.io/badge/VS_Code-一键导入_DevDelivery-007ACC?style=for-the-badge)](https://vscode.dev/redirect?url=vscode%3A%2F%2Fchat-plugin%2Finstall%3Fsource%3Dxuleihive%252Fdevdelivery%26plugin%3Ddevdelivery)

[一键导入到 VS Code](https://vscode.dev/redirect?url=vscode%3A%2F%2Fchat-plugin%2Finstall%3Fsource%3Dxuleihive%252Fdevdelivery%26plugin%3Ddevdelivery) · [English](README.en.md) · [插件说明与排查](plugins/devdelivery/README.md)

1. 点击上方按钮，允许浏览器打开 VS Code，核对来源 **xuleihive/devdelivery**，按 VS Code 提示确认安装 **devdelivery** 插件。
2. 在 **Agents** 窗口使用已登录的 **Copilot** 会话。没有项目也能试：选择 **New Quick Chat**（**No Workspace**），直接发送：

> 用 DevDelivery 帮我构建一个中文计数器，加一、重置，刷新保留数值。

无需克隆仓库、打开文件夹、运行终端命令或输入 `/agent`。插件保留你已有的个人 **Dev Delivery**。Copilot 根据语义选择 Skill，建议在需求里写明 **用 DevDelivery**。如果已有会话还没加载插件，新建一次 Quick Chat 再试。

## 看哪里能确认团队真的在协作？

展开当前对话中的子 Agent 调用记录，逐步核对任务和返回结果：

| 阶段 | 计数器示例中要观察的交接 |
| --- | --- |
| 分析 → 规划 | Analyst 和 Planner 如何把“刷新保留数值”变成可执行的验收步骤？ |
| 并行开发 | 找到两次 Builder 调用：谁负责界面，谁负责计数逻辑？双方怎样约定按钮和数值显示区域？ |
| 集成 | Integrator 是否核对了按键和事件绑定？有问题时，谁接手返工？ |
| 独立验收 | Reviewer 和 Verifier 是否分别给出了对同一版本的审查意见与测试结果？ |

只看到主控的文字总结，无法确认真实委派。右侧 **Browser** 预览取决于当前会话的工具和权限。如果能打开页面，试着加两次、刷新、重置，再刷新，数值应依次为 **2、2、0、0**。

[插件源码](plugins/devdelivery/) · [Copilot 用量与计费](https://docs.github.com/en/copilot/reference/copilot-billing) · [MIT 许可证](LICENSE)

<details>
<summary>可选：仓库版 App Studio、离线练习和工作坊材料（插件用户可以跳过）</summary>

[App Studio 使用与排查](docs/app-studio.md) · [15 分钟工作坊](docs/workshop.md) · [运行器](docs/runtime.md) · [架构](docs/architecture.md)

以下内容针对本地仓库里的独立练习。若想研究验收报告、返工和版本绑定，再克隆本仓库。

## DevDelivery 离线练习

想先了解测试如何抓住旧代码中的缺陷？克隆后在仓库根目录执行以下命令。两个练习只依赖 Node.js 22+ 内置模块，无需运行 `setup`、登录 Copilot 或调用模型。

```sh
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

## 在 VS Code 里用 DevDelivery 做订单练习

1. 打开仓库根目录，使用已登录 GitHub Copilot 且支持自定义 Agent 和子 Agent 的 VS Code 会话。
2. 在聊天的 Agent 选择器中选 **DevDelivery**。如果没有看到它，检查工作区自定义项是否已加载，再新建会话。
3. 发送下面这段任务。观察子 Agent 的实际调用记录，并在本地报告里核对它们检查的版本。

```text
请完成 orders 练习。让两个 Builder 分别实现接口和页面行为，
不要读取 solution。集成后请独立审查和验证同一候选，
最后给出本地报告、通过的检查和仍未覆盖的场景。
```

协作模式使用 `start` 创建任务。主控负责委派并调用本地运行器。运行器按依赖生成工作目录和任务包，接收产物，执行固定测试，再等待 Reviewer 和 Verifier 分别返回报告。角色调用由 Copilot 宿主提供，`node bin/dd.mjs` 本身不会发起模型请求。支持提示文件的 VS Code Local 会话还可以尝试 `/deliver orders`。

本地运行器、手动协作协议与离线演练已有测试。要确认这次协作由不同角色实际完成，请在自己的 Copilot 会话中查看委派记录，并对照报告中的运行编号和候选版本。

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
| [两个主控和六个专业 Agent](.github/agents/) | App Studio 与 DevDelivery 如何委派同一组角色 |
| [应用验收](src/studio-browser.mjs) | 浏览器操作、断言、两种屏幕宽度和截图 |
| [证据检查 Skill](.github/skills/dd-evidence/SKILL.md) | 按验收条件复核代码、基线和日志 |
| [两个练习](examples/) | 目标、固定测试、起始代码和参考实现 |
| [本地运行器](src/) | 依赖、范围检查、集成、状态、报告与恢复 |
| [自动化测试](test/) | 观察过期报告、写入冲突、缺少证据时的实际处理 |

执行 `npm test` 检查项目。首次测试前请运行 `npm run setup`。练习起始代码特意保留了缺陷，直接对它们执行测试会看到预期的失败。

本项目面向可信的本地 Node.js 小型任务。独立目录和工具配置可以减少误写，测试进程仍拥有当前用户的系统权限。只运行自己核实过的源码与测试。运行器不会验证模型身份、自动修改原工程或部署到生产环境。

</details>

项目采用 [MIT 许可证](LICENSE)。欢迎参考[参与改进](CONTRIBUTING.md)提出建议。
