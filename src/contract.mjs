import { readFileSync, lstatSync, readdirSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

export function requireThat(ok, message) {
  if (!ok) throw new Error(message)
}

export const sha = bytes => createHash('sha256').update(bytes).digest('hex')
export const fingerprint = value => sha(JSON.stringify(value))
export const parse = file => JSON.parse(readFileSync(file, 'utf8'))
export const isText = value => typeof value === 'string' && value.trim().length > 0
export const texts = value => Array.isArray(value) && value.every(isText)
export const slug = id => typeof id === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(id)
export const order = list => [...list].sort()
export const saveJSON = (file, value) => atomic(file, JSON.stringify(value, null, 2) + '\n')

export function atomic(file, bytes) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, bytes, { flag: 'wx' })
  renameSync(tmp, file)
}

function unique(items, name) {
  requireThat(new Set(items).size === items.length, name + ' 含重复项')
}

export function safeName(name) {
  requireThat(isText(name) && name.split('/').every(part =>
    /^[\p{L}\p{N}_@][\p{L}\p{N}_.@ -]*$/u.test(part) &&
    !/[ .]$/.test(part) && !/^(node_modules|con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)),
    '请使用普通相对路径，不能含隐藏文件或上级目录 ' + name)
  return name
}

function fileList(root) {
  const result = []
  function visit(rel) {
    const base = join(root, rel)
    requireThat(lstatSync(base).isDirectory(), '需要普通目录 ' + base)
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (entry.name === '.DS_Store') continue
      const name = safeName(rel ? rel + '/' + entry.name : entry.name)
      if (entry.isDirectory()) visit(name)
      else {
        requireThat(entry.isFile(), '仅支持普通文件 ' + name)
        result.push(name)
      }
    }
  }
  visit('')
  return order(result)
}

// File names and the bytes of all declared inputs, including tests, are bound together.
export function snapshot(root) {
  return Object.fromEntries(fileList(root).map(name => [name, sha(readFileSync(join(root, name)))]))
}

export function copyFiles(from, to, names) {
  mkdirSync(to, { recursive: true })
  for (const name of names) {
    const parts = safeName(name).split('/')
    let source = from
    for (const part of parts) {
      source = join(source, part)
      requireThat(!lstatSync(source).isSymbolicLink(), '不能复制链接 ' + name)
    }
    requireThat(lstatSync(source).isFile(), '需要普通文件 ' + name)
    atomic(join(to, name), readFileSync(source))
  }
}

export function validate(spec, files) {
  requireThat(spec && slug(spec.id) && isText(spec.goal), 'task.json 需要有效的 id 和 goal')
  for (const k of ['acceptance', 'rules']) {
    requireThat(texts(spec[k]) && spec[k].length, k + ' 需要非空字符串数组')
    unique(spec[k], k)
  }
  for (const k of ['builders', 'context', 'checks']) {
    const list = spec[k]
    requireThat(Array.isArray(list) && (list.length || k === 'context') &&
      list.every(x => slug(x?.id)), k + ' 需要带有效 id 的条目')
    unique(list.map(x => x.id), k + ' id')
  }
  requireThat(spec.context.every(x => isText(x.text)), 'context 缺少 text')
  for (const k of ['maxRounds', 'timeoutMs']) {
    requireThat(Number.isSafeInteger(spec[k]) && spec[k] > 0 && spec[k] <= 2147483647,
      k + ' 需要正整数')
  }
  const items = new Map(spec.builders.map(b => [b.id, b]))
  const owners = new Map()
  for (const b of spec.builders) {
    requireThat(isText(b.goal), b.id + ' 缺少 goal')
    for (const k of ['dependsOn', 'read', 'write', 'context']) {
      requireThat(texts(b[k]), b.id + ' 缺少 ' + k)
      unique(b[k], b.id + ' ' + k)
    }
    requireThat(b.context.every(id => spec.context.some(c => c.id === id)), '未定义的上下文 ' + b.id)
    requireThat(b.write.length, b.id + ' 至少需要一个写入文件')
    for (const f of b.write) {
      safeName(f)
      requireThat(!owners.has(f), '写入冲突 ' + f)
      owners.set(f, b.id)
    }
  }
  const reachable = new Map()
  function ancestors(id, chain = []) {
    requireThat(items.has(id), '未知依赖 ' + id)
    requireThat(!chain.includes(id), '依赖成环 ' + [...chain, id].join(' / '))
    if (!reachable.has(id)) {
      const set = new Set()
      for (const dep of items.get(id).dependsOn) {
        set.add(dep)
        for (const prev of ancestors(dep, [...chain, id])) set.add(prev)
      }
      reachable.set(id, set)
    }
    return reachable.get(id)
  }
  for (const b of spec.builders) {
    const prior = ancestors(b.id)
    for (const f of b.read) {
      safeName(f)
      const owner = owners.get(f)
      requireThat(!owner || owner === b.id || prior.has(owner), '读取上游产物前必须声明依赖 ' + f)
      requireThat(Object.hasOwn(files, f) || (owner && prior.has(owner)), '缺少输入 ' + f)
    }
  }
  const covered = new Set()
  for (const c of spec.checks) {
    safeName(c.file)
    requireThat(/\.test\.[cm]?js$/.test(c.file) && Object.hasOwn(files, c.file) &&
      !owners.has(c.file), '检查必须引用固定的只读 Node 测试文件 ' + c.file)
    requireThat(typeof c.regression === 'boolean' && Array.isArray(c.covers) && c.covers.length &&
      c.covers.every(i => Number.isInteger(i) && i >= 0 && i < spec.acceptance.length), '检查映射无效 ' + c.id)
    for (const i of c.covers) covered.add(i)
  }
  requireThat(covered.size === spec.acceptance.length, '每一条验收条件都要关联检查')
  const all = [...new Set([...Object.keys(files), ...owners.keys()])]
  unique(all.map(f => f.normalize('NFC').toLowerCase()), '忽略大小写的文件路径')
  for (const file of all) {
    const parts = file.split('/')
    while (parts.pop() && parts.length) requireThat(!all.includes(parts.join('/')), '文件与目录重名 ' + file)
  }
  return spec
}
