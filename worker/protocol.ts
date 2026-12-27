// The editor <-> worker contract, declared once: editor/*.ts and worker/main.ts both read it.
export {}

declare module 'orca' {
  interface PluginRequests {
    /** Renders D2 source to an SVG with the local `d2` CLI. */
    'd2.render': {
      input: { text: string; theme: 'light' | 'dark' }
      output: { svg: string } | { error: string }
    }
  }
}
