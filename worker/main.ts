// Renders D2 source by running the local `d2` CLI. Orca starts this worker on the editor's first
// render request and transpiles this file on load: no build step.
import type { OrcaWorkerApi } from 'orca/worker'
import { spawn } from 'node:child_process'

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

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('d2.render', ({ text, theme }, { signal }) =>
    render(text, theme === 'dark' ? 'dark' : 'light', signal)
  )
}
