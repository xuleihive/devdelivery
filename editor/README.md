# App Studio Preview

在本机 VS Code 桌面版中，把验收后的应用放到右侧编辑组。需要 Node.js 22 或更高版本和 VS Code 1.95 或更高版本。

在仓库根目录一次性执行 `npm run setup:vscode`。安装成功后，用 VS Code 编辑器打开这个文件夹；若已打开，在命令面板中运行 **Developer: Reload Window**。确认工作区受信任，在 GitHub Copilot Chat 的 Agent 菜单中选择 **App Studio**，然后描述想要的应用。

如果 VS Code 的命令行程序不在搜索路径中，可以运行 `node editor/setup.mjs --package-only`。在命令面板中选择 **Extensions: Install from VSIX...**，安装仓库中的 `.devdelivery/app-studio-preview.vsix`。这个打包步骤使用 Node 内置模块，生成的 VSIX 只包含扩展及其 MIT 许可证。

## 如何判断展示成功

应用启动后，扩展读取当前预览请求并核对本机服务的运行编号、候选指纹和本次启动标识。它会优先复用已有的右侧编辑组。页面传回就绪信号后，扩展再次确认该页面在右侧可见，然后写入显示回执。回执中的 `method` 为 `vscode-webview`。回执记录这次成功展示，手动关闭标签页不会抹掉它。

在服务仍运行的情况下，可以用命令面板的 **App Studio: Open App Preview** 重新打开标签。如未出现预览，先检查 **输出** 中的 **App Studio Preview** 记录，并可直接打开任务输出的本机网址。远程工作区和网页版编辑器不在这个扩展的支持范围内。

## 验证扩展

- `node --test test/editor.test.mjs` 检查地址格式、服务身份、编辑器可见性以及新旧请求切换。
- `node editor/smoke.mjs` 需要桌面 GUI。它在临时目录安装 VSIX，使用真实 VS Code 和本地服务，确认两个连续候选都显示在第二列。可在命令后指定 VS Code 桌面可执行文件的完整路径。该测试使用专用工作区和临时配置，不需要登录 Copilot。

扩展不读取聊天内容，不运行工作区提供的命令。模型委派和应用功能验收由 App Studio 的其他组件负责。
