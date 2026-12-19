# DevDelivery · GitHub Copilot

[**一键导入到 VS Code / Install in VS Code**](https://vscode.dev/redirect?url=vscode%3A%2F%2Fchat-plugin%2Finstall%3Fsource%3Dxuleihive%252Fdevdelivery%26plugin%3Ddevdelivery)

在 VS Code 中核对来源 **xuleihive/devdelivery**，确认安装 **devdelivery**。在 **Agents** 窗口用 Copilot 发一句：

> 用 DevDelivery 帮我做一个中文网页投票器，两个选项各有投票按钮，显示实时票数。

**不需要打开仓库或输入命令。** 没有项目时用 **New Quick Chat**（No Workspace）。临时会话里的文件不是永久项目，想保留时让 Copilot 另存到你指定的位置。已有会话没发现插件时，开一个新对话。使用 GitHub Copilot 需要账号和可用模型，真实委派会消耗用量。

## 如何看见分工

当前聊天负责协调，插件里的 Skill 会按描述匹配自然语言。它不会替换你的个人 Agent，也不会在安装时启动任务。请在需求中写明 **用 DevDelivery**。不需要在 Agent 菜单找 App Studio。

| 展开聊天里的工具调用 | 应该看见的交接 |
| --- | --- |
| delivery-analyst → delivery-planner | 两个选项如何计票？初始值和点击后的期望值是什么？ |
| 两次 delivery-builder | 一次负责 HTML 和 CSS，另一次负责 JavaScript。两边共用同一组控件标识。 |
| delivery-integrator | 核对页面、事件和数据是否接通。若不一致，把问题交还具体的开发者。 |
| delivery-reviewer 和 delivery-verifier | 前者独立检查实现；后者核实操作证据。无浏览器证据时应标明未验证。 |

一个完整首轮应有六个角色、七次实际委派。子 Agent 名称可能有 `devdelivery:` 前缀。委派工具不可用时流程会指出阻塞；单凭文字总结或网页截图不能证明委派发生过。

## 预览和排查

- 优先用当前会话的内置 **Browser**。如果需要本机地址且已安装 Node.js，可使用随插件附带的零依赖预览脚本。它只展示这三个文件，监听本机临时端口，两小时无请求后退出。若工具或权限不可用，检查返回的文件路径和未验证项。
- 在 **Agents → Customizations → Plugins** 确认 **devdelivery** 已安装并启用。插件使用 Copilot 的 Skill 和子 Agent 能力；组织策略或客户端版本可能限制其中一项。语义匹配不是强制切换模式。
- 导入时出现浏览器、来源信任或安装确认属于 VS Code 原生流程。无需改个人 Agent 文件。移除插件也在 **Customizations → Plugins** 中操作。

This plugin adds one natural-language skill and six specialist agents. After installation, try “Use DevDelivery to build a two-option voting app with live counts” in a fresh Copilot Quick Chat. Expand actual delegation calls to inspect both builders and the independent checks. The preview helper is optional. No repository checkout or terminal setup is required.

[VS Code 插件导入说明](https://code.visualstudio.com/docs/agent-customization/agent-plugins) · [Agents 窗口](https://code.visualstudio.com/docs/agents/run/agents-window) · [子 Agent](https://code.visualstudio.com/docs/agents/run/subagents) · [MIT](LICENSE)
