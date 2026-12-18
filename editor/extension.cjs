const vscode = require('vscode')
const { watchFile, unwatchFile, existsSync } = require('node:fs')
const { join } = require('node:path')
const { readRequest, shown, verify, isCurrent, acknowledge, frameHTML } = require('./bridge.cjs')

// VS Code numbers editor groups in grid order. With stacked rows the second
// group can be below the first. Find the rightmost split without closing tabs.
function rightColumns(layout) {
  const columns = []
  let index = 0
  function visit(group, horizontal, right) {
    if (group.groups?.length) {
      group.groups.forEach((child, i, all) => visit(child, !horizontal,
        horizontal && all.length > 1 ? i === all.length - 1 : right))
    } else {
      index++
      if (right) columns.push(index)
    }
  }
  visit(layout, layout.orientation !== 1, false)
  return columns
}

async function previewColumn() {
  const layout = await vscode.commands.executeCommand('vscode.getEditorLayout')
  const column = rightColumns(layout).at(-1)
  if (column) return column
  if (layout.groups.length === 1) {
    await vscode.commands.executeCommand('workbench.action.editorLayoutTwoColumns')
    return vscode.ViewColumn.Two
  }
  const next = vscode.window.tabGroups.activeTabGroup.viewColumn + 1
  await vscode.commands.executeCommand('workbench.action.newGroupRight')
  return next
}

function attach(folder, log) {
  const path = folder.uri.fsPath
  const file = join(path, '.devdelivery', 'preview.json')
  let panel
  let active
  let listener
  let disposed = false
  let queue = Promise.resolve()
  const trusted = () => !disposed && vscode.workspace.isTrusted
  const warn = err => log.warn(err.message)

  async function open(force) {
    if (!trusted()) return
    const request = await readRequest(path)
    if (!request) {
      if (force) throw new Error('请先在此工作区启动 App Studio 应用。')
      return
    }
    if (!force && (active === request.nonce || await shown(path, request))) return
    await verify(request)
    if (!trusted() || !await isCurrent(path, request)) return

    // Keep a left-hand editor when the user starts directly from chat.
    const { tabGroups } = vscode.window
    const readme = join(path, 'README.md')
    if (tabGroups.all.length === 1 && !tabGroups.all[0].activeTab && existsSync(readme)) {
      await vscode.window.showTextDocument(vscode.Uri.file(readme),
        { viewColumn: vscode.ViewColumn.One, preserveFocus: true, preview: true })
    }
    const column = await previewColumn()
    if (!trusted() || !await isCurrent(path, request)) return
    listener?.dispose()
    if (!panel) {
      panel = vscode.window.createWebviewPanel('appStudio.preview', 'App Studio',
        { viewColumn: column, preserveFocus: true },
        { enableScripts: true, localResourceRoots: [], retainContextWhenHidden: true })
      panel.onDidDispose(() => { panel = undefined; active = undefined })
    } else {
      panel.reveal(column, true)
    }
    active = request.nonce
    const current = panel
    current.title = 'App Studio · ' + request.runId
    listener = current.webview.onDidReceiveMessage(async message => {
      if (message?.type !== 'shown' || message.nonce !== request.nonce) return
      listener.dispose()
      const visible = () => trusted() && panel === current && active === request.nonce &&
        current.visible && current.viewColumn === column
      try {
        const layout = await vscode.commands.executeCommand('vscode.getEditorLayout')
        if (!rightColumns(layout).includes(column)) return
        if (await acknowledge(path, request, visible)) log.info('已显示 ' + request.runId)
      } catch (err) { warn(err) }
    })
    current.webview.html = frameHTML(request)
  }

  const update = (force = false) => {
    queue = queue.then(() => open(force)).catch(err => {
      warn(err)
      if (force) void vscode.window.showErrorMessage('App Studio · ' + err.message)
    })
    return queue
  }
  // Git normally ignores the run directory. Observe the request outside VS Code's
  // search filters and pick up atomic replacements even when it did not exist.
  const changed = () => update()
  watchFile(file, { persistent: false, interval: 500 }, changed)
  void update()
  return {
    show: () => update(true),
    dispose() {
      disposed = true
      listener?.dispose()
      unwatchFile(file, changed)
      panel?.dispose()
    }
  }
}

function activate(context) {
  const log = vscode.window.createOutputChannel('App Studio Preview', { log: true })
  const editors = new Map()
  function refresh() {
    const folders = (vscode.workspace.workspaceFolders || [])
      .filter(folder => folder.uri.scheme === 'file' && vscode.workspace.isTrusted)
    for (const [path, editor] of editors) {
      if (folders.some(f => f.uri.fsPath === path)) continue
      editor.dispose()
      editors.delete(path)
    }
    for (const folder of folders) {
      const path = folder.uri.fsPath
      if (!editors.has(path)) editors.set(path, attach(folder, log))
    }
  }
  context.subscriptions.push(log, vscode.workspace.onDidChangeWorkspaceFolders(refresh),
    vscode.workspace.onDidGrantWorkspaceTrust(refresh),
    { dispose: () => { for (const e of editors.values()) e.dispose() } },
    vscode.commands.registerCommand('appStudio.openPreview', async () => {
      if (!editors.size) {
        return vscode.window.showWarningMessage('请打开已信任的本地工作区。')
      }
      if (editors.size === 1) return editors.values().next().value.show()
      const folder = await vscode.window.showWorkspaceFolderPick()
      return editors.get(folder?.uri.fsPath)?.show()
    }))
  refresh()
}
module.exports = { activate }
