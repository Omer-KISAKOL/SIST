import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, expect, it } from 'vitest'

import { removeLegacyTemporaryKeys } from '../legacy-key-cleanup'

let root: string

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'sist-cleanup-test-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

it('yalnızca eski anahtar klasörlerini siler', async () => {
  mkdirSync(path.join(root, 'terminalssh-key-abc'))
  writeFileSync(path.join(root, 'terminalssh-key-abc', 'id_key'), 'anahtar')
  mkdirSync(path.join(root, 'baska'))
  writeFileSync(path.join(root, 'baska', 'id_key'), 'dokunma')

  expect(await removeLegacyTemporaryKeys(root)).toBe(1)
  expect(existsSync(path.join(root, 'terminalssh-key-abc'))).toBe(false)
  expect(existsSync(path.join(root, 'baska', 'id_key'))).toBe(true)
})
