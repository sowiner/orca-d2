// The editor <-> worker contract, declared once: editor/*.ts and worker/main.ts both read it.
export {}

declare module 'orca' {
  interface PluginRequests {
    /** Renders D2 source to an SVG with the local `d2` CLI. */
    'd2.render': {
      input: { text: string; theme: 'light' | 'dark' }
      output: { svg: string } | { error: string }
    }
    /** Reads the source snippet around a `loc:<path>:<line>` link in the focused/first matching workspace. */
    'd2.loc': {
      input: { loc: string }
      output:
        | { workspaceId: string; path: string; line: number; start: number; lines: string[] }
        | { error: string }
    }
    /** Opens a workspace-relative file in an Orca editor tab (file top; the host API takes no line). */
    'd2.open': {
      input: { workspaceId: string; path: string }
      output: { opened: true } | { error: string }
    }
  }
}
