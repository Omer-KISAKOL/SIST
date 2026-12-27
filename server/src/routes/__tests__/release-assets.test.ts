import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import Fastify from 'fastify'
import { afterEach, describe, expect, it } from 'vitest'

import { registerReleaseAssetRoutes } from '../release-assets.js'

const fileName = 'test-only.apk'
const apkPath = fileURLToPath(new URL(`../../../data/releases/android/${fileName}`, import.meta.url))

afterEach(() => {
  if (existsSync(apkPath)) rmSync(apkPath)
})

describe('GET /releases/android/:file', () => {
  it('serves APKs with the Android package type so phones do not treat them as zip', async () => {
    writeFileSync(apkPath, 'PK-test')
    const app = Fastify()
    await registerReleaseAssetRoutes(app)

    const response = await app.inject(`/releases/android/${fileName}`)

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toBe('application/vnd.android.package-archive')
    expect(response.headers['content-disposition']).toBe(`attachment; filename="${fileName}"`)
    expect(response.headers['content-length']).toBe('7')
    expect(response.body).toBe('PK-test')
    await app.close()
  })
})
