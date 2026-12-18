// Runs inside the real VS Code extension host, never in the shipped VSIX.
const vscode = require('vscode')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { writeFileSync } = require('node:fs')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { pathToFileURL } = require('node:url')

exports.run = async () => {
  const project = vscode.workspace.workspaceFolders[0].uri.fsPath
  const preview = pathToFileURL(join(__dirname, '../src/preview.mjs')).href
  const checks = []
  for (const name of ['first', 'second']) {
    // Render only after this app's event handler successfully updates the DOM.
    writeFileSync(join(project, 'app/index.html'), `<!doctype html><body><script>
      const button = document.createElement('button')
      button.onclick = () => { button.textContent = '${name}'; document.body.append(button) }
      button.click()
    </script></body>`)
    const code = `import { launchPreview } from ${JSON.stringify(preview)}
      import { resolve } from 'node:path'
      console.log(JSON.stringify(await launchPreview({runId:'${name}',directory:resolve('app'),
        candidate:'${name === 'first' ? 'a' : 'b'}'.repeat(64),waitMs:15000})))`
    const { stdout } = await promisify(execFile)(process.env.APP_STUDIO_TEST_NODE,
      ['--input-type=module', '-e', code], { cwd: project, timeout: 25000 })
    const response = JSON.parse(stdout)
    assert.equal(response.shown, true)
    assert.equal(response.method, 'vscode-webview')
    const tabs = vscode.window.tabGroups.all
    assert.equal(tabs.length, 2)
    const layout = await vscode.commands.executeCommand('vscode.getEditorLayout')
    assert.equal(layout.orientation, 0, 'expected side-by-side editor groups')
    const tab = tabs.find(group => group.viewColumn === vscode.ViewColumn.Two).activeTab
    assert.ok(tab.input instanceof vscode.TabInputWebview)
    assert.equal(tab.label, 'App Studio · ' + name)
    checks.push({ runId: name, column: tab.group.viewColumn, method: response.method, shown: response.shown })
  }
  writeFileSync(join(project, 'verified.json'), JSON.stringify({ vscode: vscode.version, checks }))
}
