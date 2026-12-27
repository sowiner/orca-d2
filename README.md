# D2 Lang

Orca plugin for `.d2` files. Editing uses Orca's built-in Source editor, with syntax highlighting from the bundled TextMate grammar (`syntaxes/`) and comment/bracket/auto-close behavior from `language-configuration.json`. A read-only rendered view (`D2 Preview`) is offered in the editor tab's view toggle beside Source.

The previewer is a sandboxed frame; `worker/main.ts` (trusted-worker) runs the local `d2` CLI (`d2 -` from stdin, `--theme 0` light / `200` dark) and returns SVG over `plugin.request('d2.render')`. The binary is looked up from `D2_PATH`, then `d2` on `PATH`, `~/go/bin/d2`, `/opt/homebrew/bin/d2`, `/usr/local/bin/d2`. Render errors from d2 are shown in the preview pane. The toolbar has zoom out/in, a percent readout, Fit (whole diagram in the pane, aspect ratio kept, centered) and 1:1 (natural D2 size). Mouse wheel zooms around the pointer; dragging pans when the diagram overflows.

`orca plugin test .` runs `editor/sync.test.ts` (document merge) and `worker/main.test.ts` (render contract against a stub `d2`); `orca plugin check .` statically checks the custom editor. `orca plugin shot <plugin-key> --editor <file>` saves a PNG of the preview. Loading needs approval for trusted-worker: `orca plugin dev watch .` prints the access and the `--approve` fingerprint.

Node label color follows D2's theme; for explicit `style.fill`, set `style.font-color` (D2 does not auto-contrast labels against a fill).

Orca's built-in Source editor has a Monaco LSP client, but the plugin manifest has no LSP/completion contribution, so `.d2` gets no LSP diagnostics from Orca. The `d2` CLI ships its own `d2 lsp` command; wiring it would need an Orca contribution point that does not exist yet.

## Develop

```sh
orca plugin validate .
orca plugin dev watch .    # loads this folder into Orca and prints its logs and reloads; Ctrl-C unloads it
orca plugin shot . --editor sample.d2
```

Orca names the publisher after where the plugin is installed from: the GitHub or GitLab owner of
its repository, or `local` for a folder. See
https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md.
