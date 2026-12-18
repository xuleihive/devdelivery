import { spawnSync } from 'node:child_process'
import { mkdirSync, lstatSync, writeFileSync, renameSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { packagePreview } from './pack.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const dir = join(root, '.devdelivery')
const relative = '.devdelivery/app-studio-preview.vsix'
const file = join(root, relative)
const args = process.argv.slice(2)
if (args.length > 1 || args.some(x => x !== '--package-only')) {
  throw new Error('用法为 node editor/setup.mjs [--package-only]')
}
mkdirSync(dir, { recursive: true })
if (!lstatSync(dir).isDirectory()) throw new Error('.devdelivery 必须是普通目录。')
const temp = file + '.' + randomUUID() + '.tmp'
writeFileSync(temp, packagePreview(), { flag: 'wx' })
renameSync(temp, file)
console.log('VSIX · ' + file)

function install() {
  const commands = ['code']
  if (process.platform === 'darwin') {
    for (const base of ['/Applications', join(homedir(), 'Applications')]) {
      commands.push(join(base, 'Visual Studio Code.app/Contents/Resources/app/bin/code'))
    }
  }
  for (const command of commands) {
    // Windows exposes code through code.cmd. Use only constant arguments, with
    // the user's folder as the working directory, never interpolated in a shell.
    const result = process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/d', '/c', 'code.cmd', '--install-extension', relative],
        { cwd: root, stdio: 'inherit' })
      : spawnSync(command, ['--install-extension', file], { cwd: root, stdio: 'inherit' })
    if (result.error?.code === 'ENOENT') continue
    if (result.status === 0) {
      console.log('已安装 App Studio Preview。在 VS Code 中打开项目，已打开时请运行 Developer: Reload Window。')
      return
    }
    break
  }
  console.error('无法自动安装。请在 VS Code 中使用 Extensions: Install from VSIX... 选择上面的文件。')
  process.exitCode = 1
}
if (!args.length) install()
