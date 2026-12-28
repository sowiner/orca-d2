// Minimal ambient typings for the Node built-ins the worker and its test use.
// `.orca/types` ships no @types/node; keep only what this plugin calls.
declare const process: { env: Record<string, string | undefined> }

declare module 'node:child_process' {
  export interface Readable {
    setEncoding(encoding: string): void
    on(event: 'data', listener: (chunk: string) => void): unknown
  }
  export interface Writable {
    end(data?: string): void
  }
  export interface ChildProcess {
    stdout: Readable
    stderr: Readable
    stdin: Writable
    on(event: 'error', listener: (err: unknown) => void): this
    on(event: 'close', listener: (code: number | null) => void): this
  }
  export function spawn(
    command: string,
    args: readonly string[],
    options: { stdio: ['pipe', 'pipe', 'pipe']; signal?: AbortSignal }
  ): ChildProcess
}

declare module 'node:fs' {
  export function mkdtempSync(prefix: string): string
  export function mkdirSync(path: string): void
  export function writeFileSync(path: string, data: string, options?: { mode?: number }): void
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function existsSync(path: string): boolean
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void
}

declare module 'node:os' {
  export function tmpdir(): string
}

declare module 'node:path' {
  export function join(...parts: string[]): string
}
