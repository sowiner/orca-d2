import { assert, mountWorker, test } from 'orca/testing'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
