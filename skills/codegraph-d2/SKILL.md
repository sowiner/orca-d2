---
name: codegraph-d2
description: Draw a clickable D2 diagram (flow, sequence, class model, or PR review) of code, with every node and edge linked back to its source line. Use when asked to visualize a flow, diagram a module, explain how code works, or review a change as a diagram that opens in Orca's D2 Preview.
---

# Clickable D2 code diagrams

Write one `.d2` file inside the workspace. Orca's D2 Lang plugin renders it, and every `link: "loc:..."` becomes clickable: clicking shows the source line in the preview (the D2 Preview tab must be chosen in the editor tab's view switcher).

There is no Mermaid, no HTML and no sidecar location file: locations live in the `.d2` itself, so renames and line drift are visible in the file.

## Rules

- Put the file where the user asked, or `docs/diagrams/<topic>.d2` when unspecified. Do not overwrite an existing file without asking.
- Read the code before drawing. Every label and line number must come from the actual source.
- Link every node and every connection that corresponds to code, using a workspace-relative path and a 1-based line number:
  `link: "loc:<path>:<line>"` — POSIX slashes, no leading `/`, no `..`.
  The link target is the line where the thing is defined or where the action happens, never the top of the file.
- Keep one diagram to one question; around 25 nodes at most. Use containers instead of duplicating nodes.
- Shape text with quotes, edges get a trailing label:
  ```d2
  login: "Login handler" {
    link: "loc:src/auth/login.ts:42"
  }
  session: "Session store" {
    link: "loc:src/auth/session.ts:17"
  }
  login -> session: "create session" {
    link: "loc:src/auth/login.ts:78"
  }
  ```
- Sequence-style flows use top-to-bottom order (`direction: down`).

## Review mode (PR, commit, `base..head`)

Inspect the diff first (`git diff <base>..<head>`), then mark every node and edge with a class (`class: added`): added = new element, modified = element whose code or line changed, unchanged = untouched. Edges take it in their key block: `login -> session: "x" { link: "loc:..."; class: added }`. Declare the classes once at the top:

```d2
classes: {
  added: { style: { fill: "#2E7D32"; font-color: "#FFFFFF" } }
  modified: { style: { fill: "#EF6C00"; font-color: "#000000" } }
  unchanged: { style: { fill: "#BDBDBD"; font-color: "#000000" } }
}

login: "Login handler" {
  link: "loc:src/auth/login.ts:42"
  class: added
}
```
(Applicators are `class: added` or `class: [added]`; `classes: { ... }` only declares them at the top level.)

## Call graph from a codegraph index

When the workspace is indexed by CodeGraph (`.codegraph/`, codegraph CLI or MCP), let the index supply the edges and line numbers instead of reading call sites by hand. Run the plugin's script from the plugin folder (or with its full path):

```sh
node scripts/callgraph.mjs --symbol <name> --file <path> --repo <workspace> --depth 2 --out docs/diagrams/<topic>.d2
```

- `--file` disambiguates symbols with the same name and follows that definition's file; output has `link: "loc:..."` on every node, so the preview click-to-source works unchanged.
- `--depth` (default 2) and `--limit` (default 60) keep the graph readable; `direction: down` edges come from `calls` relationships only.
- Keep only what the caller asked for; add containers or review classes (`class: added` etc.) by hand after generation.
- If the code changed after the diagram was written, run `codegraph sync` and regenerate the `.d2`: line-numbered links are snapshots and drift otherwise.

## Verify before handing over

- Run `d2 <file>` (skip if d2 is not installed); it must exit 0 with no `err:` lines. If it fails, fix the `.d2` and rerun.
- Check every `loc:` path exists and its line number is within the file. The plugin shows an error in the preview when a path is missing or the line is beyond the file; do not leave those in the output.
- Tell the user the file to open in Orca and that nodes and edges are clickable.
