// Self-check for scripts/callgraph.mjs against a fake `codegraph` binary.
// Run: node --test scripts/callgraph.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const script = new URL('./callgraph.mjs', import.meta.url).pathname

function fakeCodegraph(payloads) {
  const dir = mkdtempSync(join(tmpdir(), 'callgraph-test-'))
  const bin = join(dir, 'codegraph')
  const cases = Object.entries(payloads)
    .map(([symbol, json]) => `  "${symbol}") printf '%s' '${json.replaceAll("'", `'\\''`)}' ;;`)
    .join('\n')
  writeFileSync(
    bin,
    `#!/bin/sh
# args: callees <symbol> --json --limit N [--path P] [--file F]
case "$2" in
${cases}
  *) echo "no payload for $2" >&2; exit 1 ;;
esac
`,
    { mode: 0o755 }
  )
  chmodSync(bin, 0o755)
  return { dir, bin }
}

test('emits nodes with loc links, edges, and survives cycles', () => {
  const def = (name, filePath, startLine, callees = []) => ({
    definition: { name, filePath, startLine },
    callees
  })
  const top = {
    targets: [{ name: 'top', filePath: 'src/a.ts', startLine: 10 }],
    definitions: [
      def('top', 'src/a.ts', 10, [
        { name: 'mid', filePath: 'src/a.ts', startLine: 4 },
        { name: 'CONST', kind: 'constant', filePath: 'src/a.ts', startLine: 1 }
      ])
    ]
  }
  const mid = {
    targets: [{ name: 'mid', filePath: 'src/a.ts', startLine: 4 }],
    definitions: [
      // A same-named definition elsewhere must be ignored in favour of the caller's file.
      def('mid', 'src/other.ts', 99, [{ name: 'wrong', filePath: 'src/other.ts', startLine: 99 }]),
      def('mid', 'src/a.ts', 4, [
        { name: 'top', filePath: 'src/a.ts', startLine: 10 },
        { name: 'leaf', filePath: 'src/b.ts', startLine: 1 }
      ])
    ]
  }
  const leaf = {
    targets: [{ name: 'leaf', filePath: 'src/b.ts', startLine: 1 }],
    definitions: [def('leaf', 'src/b.ts', 1, [{ name: 'leaf', filePath: 'src/b.ts', startLine: 1 }])]
  }
  const { dir, bin } = fakeCodegraph({
    top: JSON.stringify(top),
    mid: JSON.stringify(mid),
    leaf: JSON.stringify(leaf)
  })
  try {
    const out = join(dir, 'graph.d2')
    execFileSync('node', [script, '--symbol', 'top', '--depth', '3', '--out', out], {
      env: { ...process.env, CODEGRAPH_BIN: bin }
    })
    const d2 = readFileSync(out, 'utf8')
    assert.match(d2, /n0: "top" \{ link: "loc:src\/a\.ts:10" \}/)
    assert.match(d2, /n1: "mid" \{ link: "loc:src\/a\.ts:4" \}/)
    assert.match(d2, /n2: "leaf" \{ link: "loc:src\/b\.ts:1" \}/)
    assert.match(d2, /^n0 -> n1$/m)
    assert.match(d2, /^n1 -> n2$/m)
    assert.match(d2, /^n1 -> n0$/m)
    assert.doesNotMatch(d2, /"wrong"/)
    assert.doesNotMatch(d2, /"CONST"/)
    assert.doesNotMatch(d2, /^n2 -> n2$/m)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('caps nodes at --limit and exits 1 when the symbol is missing', () => {
  const top = {
    targets: [{ name: 'top', filePath: 'a.ts', startLine: 1 }],
    definitions: [
      {
        definition: { name: 'top', filePath: 'a.ts', startLine: 1 },
        callees: [
          { name: 'b', filePath: 'a.ts', startLine: 5 },
          { name: 'c', filePath: 'a.ts', startLine: 9 }
        ]
      }
    ]
  }
  const { dir, bin } = fakeCodegraph({ top: JSON.stringify(top) })
  try {
    const env = { ...process.env, CODEGRAPH_BIN: bin }
    const out = execFileSync('node', [script, '--symbol', 'top', '--depth', '1', '--limit', '2'], {
      env,
      encoding: 'utf8'
    })
    assert.match(out, /n0: "top"/)
    assert.match(out, /n1: "b"/)
    assert.doesNotMatch(out, /"c"/)
    assert.throws(() => execFileSync('node', [script, '--symbol', 'nope'], { env, stdio: 'pipe' }), {
      status: 1
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
