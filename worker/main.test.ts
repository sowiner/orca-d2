import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as main from './main'

function stubDir(): string {
  return mkdtempSync(join(tmpdir(), 'd2lang-test-'))
}

test('renders D2 source with the theme id and passes the source on stdin', async () => {
  const dir = stubDir()
  const bin = join(dir, 'd2')
  writeFileSync(
    bin,
    '#!/bin/sh\nsource=$(cat)\nprintf \'<svg data-args="%s">%s</svg>\' "$*" "$source"\n',
    { mode: 0o755 }
  )
  process.env.D2_PATH = bin
  try {
    const worker = await mountWorker(main)
    const dark = await worker.request('d2.render', { text: 'a -> b', theme: 'dark' })
    assert.deepEqual(dark, { svg: '<svg data-args="- --theme=200">a -> b</svg>' })
    const light = await worker.request('d2.render', { text: 'x', theme: 'light' })
    assert.deepEqual(light, { svg: '<svg data-args="- --theme=0">x</svg>' })
    await worker.deactivate()
  } finally {
    delete process.env.D2_PATH
    rmSync(dir, { recursive: true, force: true })
  }
})

const folder = (id: string, path: string) => ({
  id,
  kind: 'folder',
  name: id,
  path,
  branch: null,
  hostId: 'local'
})

function twoRoots() {
  const dir = stubDir()
  const outer = join(dir, 'repo')
  const inner = join(dir, 'repo', 'nested')
  mkdirSync(outer)
  mkdirSync(inner)
  writeFileSync(join(outer, 'a.ts'), 'outer1\nouter2\nouter3\n')
  writeFileSync(join(inner, 'a.ts'), 'l1\nl2\nl3\nl4\nl5\nl6\nl7\n')
  const host = mockHost({
    capabilities: ['workspace:read', 'workspace:write'],
    results: {
      'workspace.list': { workspaces: [folder('outer', outer), folder('inner', inner)], truncated: false }
    }
  })
  return { dir, host }
}

test('d2.loc reads the focused workspace first', async () => {
  const { dir, host } = twoRoots()
  host.respond('workspace.readContext', { workspaceId: 'outer', branch: '', displayName: '', terminals: [] })
  try {
    const worker = await mountWorker(main, { host })
    const loc = await worker.request('d2.loc', { loc: 'loc:a.ts:2' })
    assert.deepEqual(loc, {
      workspaceId: 'outer',
      path: 'a.ts',
      line: 2,
      start: 1,
      lines: ['outer1', 'outer2', 'outer3']
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('d2.loc falls back to the nested root and rejects escaped paths, missing files and bad lines', async () => {
  const { dir, host } = twoRoots()
  host.respond('workspace.readContext', null)
  try {
    const worker = await mountWorker(main, { host })
    const loc = await worker.request('d2.loc', { loc: 'loc:a.ts:5' })
    assert.deepEqual(loc, {
      workspaceId: 'inner',
      path: 'a.ts',
      line: 5,
      start: 1,
      lines: ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7']
    })
    assert.ok('error' in (await worker.request('d2.loc', { loc: 'loc:../a.ts:1' })))
    assert.ok('error' in (await worker.request('d2.loc', { loc: 'loc:missing.ts:1' })))
    assert.ok('error' in (await worker.request('d2.loc', { loc: 'loc:a.ts:99' })))
    assert.ok('error' in (await worker.request('d2.loc', { loc: 'not-a-loc' })))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('d2.open asks Orca to open the workspace-relative file', async () => {
  const host = mockHost({
    capabilities: ['workspace:read', 'workspace:write'],
    results: { 'editor.open': { opened: true } }
  })
  const worker = await mountWorker(main, { host })
  assert.deepEqual(await worker.request('d2.open', { workspaceId: 'ws', path: 'src/a.ts' }), { opened: true })
  assert.deepEqual(worker.host.callsOf('editor.open'), [{ workspaceId: 'ws', path: 'src/a.ts' }])
  assert.ok('error' in (await worker.request('d2.open', { workspaceId: 'ws', path: '/etc/passwd' })))
  assert.equal(worker.host.callsOf('editor.open').length, 1)
})

test('returns d2 stderr as a readable error', async () => {
  const dir = stubDir()
  const bin = join(dir, 'd2')
  writeFileSync(bin, '#!/bin/sh\ncat >/dev/null\necho "err: bad d2" >&2\nexit 1\n', { mode: 0o755 })
  process.env.D2_PATH = bin
  try {
    const worker = await mountWorker(main)
    const result = await worker.request('d2.render', { text: '???', theme: 'light' })
    assert.deepEqual(result, { error: 'err: bad d2' })
    await worker.deactivate()
  } finally {
    delete process.env.D2_PATH
    rmSync(dir, { recursive: true, force: true })
  }
})
