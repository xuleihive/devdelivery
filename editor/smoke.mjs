// Optional desktop integration check. Everything, including the extension
// installation, is confined to a temporary, self-contained VS Code profile.
import { spawnSync } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { packagePreview } from './pack.mjs'
import { stopPreview } from '../src/preview.mjs'

const executable = process.argv[2] || [
  '/Applications/Visual Studio Code.app/Contents/MacOS/Code',
  join(homedir(), 'Applications/Visual Studio Code.app/Contents/MacOS/Code'),
  '/usr/share/code/code', '/opt/visual-studio-code/code',
  join(process.env.LOCALAPPDATA || homedir(), 'Programs/Microsoft VS Code/Code.exe'),
  join(process.env.ProgramFiles || homedir(), 'Microsoft VS Code/Code.exe')
].find(existsSync)
if (!executable) throw new Error('请在命令后提供 VS Code 桌面应用可执行文件的绝对路径。')

const cli = join(dirname(executable), process.platform === 'darwin' ? '../Resources' : 'resources', 'app/out/cli.js')
const original = process.cwd()
const root = mkdtempSync(join(tmpdir(), 'studio-'))
const project = join(root, 'workspace')
const driver = join(root, 'test-driver')
const archive = join(root, 'preview.vsix')
const args = ['--user-data-dir', join(root, 'profile'), '--extensions-dir', join(root, 'extensions')]
const host = fileURLToPath(new URL('./smoke-host.cjs', import.meta.url))
function run(argv, extra = {}) {
  // Electron helpers can keep stdio pipes open after the test host exits.
  const path = join(root, 'desktop.log')
  const file = openSync(path, 'w')
  try {
    const result = spawnSync(executable, argv, { env: { ...process.env, ...extra },
      stdio: ['ignore', file, file], timeout: 60000 })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(readFileSync(path, 'utf8').slice(-3000))
  } finally { closeSync(file) }
}

try {
  mkdirSync(join(root, 'profile/User'), { recursive: true })
  writeFileSync(join(root, 'profile/User/settings.json'), JSON.stringify({
    'workbench.startupEditor': 'none', 'workbench.enableExperiments': false,
    'chat.disableAIFeatures': true, 'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false
  }))
  mkdirSync(join(project, '.github/agents'), { recursive: true })
  mkdirSync(join(project, 'app'))
  mkdirSync(driver)
  writeFileSync(join(project, '.github/agents/app-studio.agent.md'), '# App Studio')
  writeFileSync(join(project, 'README.md'), '# App Studio desktop check')
  writeFileSync(join(driver, 'package.json'), JSON.stringify({
    name: 'preview-test', publisher: 'fixture', engines: { vscode: '^1.95.0' }, version: '1.0.0', main: './index.cjs'
  }))
  writeFileSync(join(driver, 'index.cjs'), 'exports.activate = () => {}')
  writeFileSync(archive, packagePreview())
  run([cli, ...args, '--install-extension', archive], { ELECTRON_RUN_AS_NODE: '1' })
  // Only the temporary fixture above runs with this test flag. Its settings and
  // workspace trust never affect the user's VS Code profile or the repository.
  run([...args, '--extensionDevelopmentPath=' + driver, '--extensionTestsPath=' + host,
    '--skip-welcome', '--skip-release-notes', '--disable-updates', '--disable-telemetry',
    '--disable-workspace-trust', '--new-window', project], { APP_STUDIO_TEST_NODE: process.execPath })
  const result = JSON.parse(readFileSync(join(project, 'verified.json'), 'utf8'))
  console.log(JSON.stringify(result, null, 2))
} finally {
  if (existsSync(project)) {
    process.chdir(project)
    try { await stopPreview() } finally { process.chdir(original) }
  }
  rmSync(root, { recursive: true, force: true, maxRetries: 3 })
}
