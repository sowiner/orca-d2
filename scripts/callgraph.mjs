#!/usr/bin/env node
// Turns a CodeGraph index call graph into a clickable D2 diagram for the D2 Lang preview.
// Usage: node scripts/callgraph.mjs --symbol <name> [--file <path>] [--depth 2] [--limit 60]
//                                  [--out <file>] [--repo <dir>] [--codegraph <bin>]
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

function usage(code) {
  console.error(
    'usage: node scripts/callgraph.mjs --symbol <name> [--file <path>] [--depth 2] [--limit 60] [--out <file>] [--repo <dir>] [--codegraph <bin>]'
  )
  process.exit(code)
}

function parseArgs(argv) {
  const keys = new Map([
    ['--symbol', 'symbol'],
    ['--file', 'file'],
    ['--depth', 'depth'],
    ['--limit', 'limit'],
    ['--out', 'out'],
    ['--repo', 'repo'],
    ['--codegraph', 'codegraph']
  ])
  const parsed = {}
  for (let i = 0; i < argv.length; i++) {
    const key = keys.get(argv[i])
    if (!key || i + 1 >= argv.length) usage(1)
    parsed[key] = argv[++i]
  }
  return parsed
}

function positiveInt(value, fallback, name) {
  if (value === undefined) return fallback
  const n = Number(value)
  if (!Number.isSafeInteger(n) || n < 1) {
    console.error(`${name} must be a positive integer`)
    process.exit(1)
  }
  return n
}

const args = parseArgs(process.argv.slice(2))
if (!args.symbol) usage(1)
const depth = positiveInt(args.depth, 2, '--depth')
const maxNodes = positiveInt(args.limit, 60, '--limit')
const bin = args.codegraph ?? process.env.CODEGRAPH_BIN ?? 'codegraph'
const repo = args.repo ? resolve(args.repo) : undefined

function query(command, symbol, file) {
  const argv = [command, symbol, '--json', '--limit', String(maxNodes)]
  if (repo) argv.push('--path', repo)
  if (file) argv.push('--file', file)
  let stdout
  try {
    stdout = execFileSync(bin, argv, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  } catch (err) {
    const detail = String(err.stderr || err.message || err).trim()
    throw new Error(`codegraph ${command} ${symbol} failed: ${detail}`)
  }
  try {
    return JSON.parse(stdout)
  } catch {
    throw new Error(`codegraph ${command} ${symbol} did not return JSON`)
  }
}

const CALLABLE = new Set(['function', 'method', 'constructor', 'class'])
const nodeKey = (n) => `${n.filePath}:${n.startLine}:${n.name}`
const d2Label = (s) => `"${s.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`

function build() {
  const root = query('callees', args.symbol, args.file)
  if (!root.targets?.length) throw new Error(`no symbol named ${args.symbol} in the index; run codegraph init first`)
  if (root.ambiguous && !args.file) {
    console.error(`warning: ${args.symbol} matches several definitions; pick one with --file`)
  }
  const seed = {
    name: root.targets[0].name,
    filePath: root.targets[0].filePath.replaceAll('\\', '/'),
    startLine: root.targets[0].startLine
  }

  const nodes = [seed]
  const indexByKey = new Map([[nodeKey(seed), 0]])
  const edges = new Map()
  const queue = [{ node: seed, depth: 0 }]
  let truncated = false

  while (queue.length) {
    const { node, depth: level } = queue.shift()
    if (level >= depth) continue
    const from = indexByKey.get(nodeKey(node))
    const result = query('callees', node.name, node.filePath)
    const definition =
      result.definitions?.find((d) => d.definition?.filePath.replaceAll('\\', '/') === node.filePath) ??
      result.definitions?.[0]
    for (const callee of definition?.callees ?? []) {
      if (!callee.filePath || !callee.startLine) continue
      if (callee.kind && !CALLABLE.has(callee.kind)) continue
      const target = {
        name: callee.name,
        filePath: callee.filePath.replaceAll('\\', '/'),
        startLine: callee.startLine
      }
      const key = nodeKey(target)
      let index = indexByKey.get(key)
      if (index === undefined) {
        if (nodes.length >= maxNodes) {
          truncated = true
          continue
        }
        index = nodes.length
        nodes.push(target)
        indexByKey.set(key, index)
        queue.push({ node: target, depth: level + 1 })
      }
      if (index !== from) edges.set(`${from}->${index}`, [from, index])
    }
  }

  const lines = ['direction: down', '']
  nodes.forEach((n, i) => {
    lines.push(`n${i}: ${d2Label(n.name)} { link: "loc:${n.filePath}:${n.startLine}" }`)
  })
  if (edges.size) {
    lines.push('')
    for (const [from, to] of edges.values()) lines.push(`n${from} -> n${to}`)
  }
  if (truncated) console.error(`warning: stopped at ${maxNodes} nodes; raise --limit or lower --depth`)
  return `${lines.join('\n')}\n`
}

let diagram
try {
  diagram = build()
} catch (err) {
  console.error(err.message)
  process.exit(1)
}

if (args.out && args.out !== '-') {
  writeFileSync(args.out, diagram)
  console.error(`wrote ${args.out} (${diagram.split('\n').length - 2} lines)`)
} else {
  process.stdout.write(diagram)
}
