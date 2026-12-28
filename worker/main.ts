// Renders D2 source by running the local `d2` CLI. Orca starts this worker on the editor's first
// render request and transpiles this file on load: no build step.
import type { OrcaWorkerApi } from 'orca/worker'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

function candidates(): string[] {
  const home = process.env.HOME ?? ''
  return [
    process.env.D2_PATH,
    'd2',
    home && `${home}/go/bin/d2`,
    '/opt/homebrew/bin/d2',
    '/usr/local/bin/d2'
  ].filter((path): path is string => Boolean(path))
}

// D2's own theme IDs: 0 Neutral Default (light), 200 Dark Mauve.
function themeId(theme: 'light' | 'dark'): string {
  return theme === 'dark' ? '200' : '0'
}

function run(
  bin: string,
  text: string,
  theme: 'light' | 'dark',
  signal: AbortSignal
): Promise<{ svg: string } | { error: string }> {
  const { promise, resolve, reject } = Promise.withResolvers<{ svg: string } | { error: string }>()
  const child = spawn(bin, ['-', `--theme=${themeId(theme)}`], {
    stdio: ['pipe', 'pipe', 'pipe'],
    signal
  })
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8').on('data', (chunk) => (stdout += chunk))
  child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk))
  child.on('error', reject)
  child.on('close', (code) => {
    if (code === 0 && stdout.includes('<svg')) {
      resolve({ svg: stdout })
      return
    }
    const message = stderr.trim() || stdout.trim() || `d2 exited with code ${code}`
    // d2 prints one "err:" line per problem; keep the first few, drop the blank tail.
    resolve({ error: message.split('\n').slice(0, 8).join('\n') })
  })
  child.stdin.end(text)
  return promise
}

async function render(
  text: string,
  theme: 'light' | 'dark',
  signal: AbortSignal
): Promise<{ svg: string } | { error: string }> {
  for (const bin of candidates()) {
    try {
      return await run(bin, text, theme, signal)
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? err.code : undefined
      if (code === 'ENOENT') continue
      return { error: err instanceof Error ? err.message : String(err) }
    }
  }
  return { error: 'd2 CLI not found. Install d2 or set D2_PATH to the executable.' }
}

const LOC_PATTERN = /^loc:(.+):(\d+)$/
const SNIPPET_RADIUS = 5

// A path is workspace-relative when it is not absolute and has no `..` segment.
const RELATIVE_PATH = (path: string) =>
  Boolean(path) && !path.startsWith('/') && !/^[A-Za-z]:/.test(path) && !path.split('/').includes('..')

function parseLoc(loc: string): { path: string; line: number } | null {
  const match = LOC_PATTERN.exec(loc)
  if (!match) return null
  const path = match[1].replaceAll('\\', '/')
  const line = Number(match[2])
  if (!RELATIVE_PATH(path) || !Number.isSafeInteger(line) || line < 1) return null
  return { path, line }
}

type Workspace = { id: string; path: string }

// The focused workspace first, then the longest root: nested worktrees win over the repo they sit in.
// Only local workspaces are readable from this machine.
async function workspaces(orca: OrcaWorkerApi): Promise<Workspace[] | { error: string }> {
  if (!orca.host.has('workspace.list')) return { error: 'workspace.list unavailable in this Orca version' }
  const { workspaces } = await orca.host.call('workspace.list', {})
  const focused =
    orca.host.has('workspace.readContext')
      ? await orca.host.call('workspace.readContext', {}).catch(() => null)
      : null
  return workspaces
    .filter((ws) => !ws.hostId || ws.hostId === 'local')
    .sort(
      (a, b) =>
        Number(b.id === focused?.workspaceId) - Number(a.id === focused?.workspaceId) ||
        b.path.length - a.path.length
    )
}

async function readLoc(orca: OrcaWorkerApi, loc: string) {
  const parsed = parseLoc(loc)
  if (!parsed) return { error: 'link must look like loc:<repo-relative path>:<line>' }
  const list = await workspaces(orca)
  if ('error' in list) return list
  for (const ws of list) {
    const file = join(ws.path, parsed.path)
    if (!existsSync(file)) continue
    let text: string
    try {
      text = readFileSync(file, 'utf8')
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
    const all = text.split(/\r?\n/)
    if (all.length > 1 && all[all.length - 1] === '') all.pop() // a trailing newline is not an extra line
    if (parsed.line > all.length) return { error: `${parsed.path} has ${all.length} lines, not ${parsed.line}` }
    const start = Math.max(1, parsed.line - SNIPPET_RADIUS)
    const end = Math.min(all.length, parsed.line + SNIPPET_RADIUS)
    return { workspaceId: ws.id, path: parsed.path, line: parsed.line, start, lines: all.slice(start - 1, end) }
  }
  return { error: `no local workspace has ${parsed.path}` }
}

async function openFile(orca: OrcaWorkerApi, workspaceId: string, path: string, signal: AbortSignal) {
  if (!RELATIVE_PATH(path)) return { error: 'path must be workspace-relative' }
  if (!orca.host.has('editor.open')) return { error: 'editor.open unavailable in this Orca version' }
  try {
    await orca.host.call('editor.open', { workspaceId, path }, { signal })
    return { opened: true as const }
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) }
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('d2.render', ({ text, theme }, { signal }) =>
    render(text, theme === 'dark' ? 'dark' : 'light', signal)
  )
  orca.panels.handle('d2.loc', ({ loc }) => readLoc(orca, loc))
  orca.panels.handle('d2.open', ({ workspaceId, path }, { signal }) => openFile(orca, workspaceId, path, signal))
}
