import { createReadStream, existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const releasesRoot = path.join(serverRoot, 'data', 'releases')

function decodeFileName(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

function isSafeFileName(fileName: string): boolean {
  if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
    return false
  }

  return /^[\w .()+-]+$/.test(fileName)
}

function sendAsset(
  request: FastifyRequest<{ Params: { file: string } }>,
  reply: FastifyReply,
  subdir: 'electron' | 'android',
) {
  const fileName = decodeFileName(request.params.file)

  if (!isSafeFileName(fileName)) {
    return reply.code(400).send({ error: 'invalid_file_name' })
  }

  const filePath = path.join(releasesRoot, subdir, fileName)

  if (!existsSync(filePath)) {
    return reply.code(404).send({ error: 'not_found' })
  }

  // Tür belirtilmezse bazı telefonlar APK'yı zip olarak kaydediyor ve kurulamıyor.
  if (fileName.toLowerCase().endsWith('.apk')) {
    reply
      .type('application/vnd.android.package-archive')
      .header('Content-Disposition', `attachment; filename="${fileName}"`)
      .header('Content-Length', statSync(filePath).size)
  }

  const stream = createReadStream(filePath)
  return reply.send(stream)
}

export async function registerReleaseAssetRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/releases/electron/:file',
    async (request: FastifyRequest<{ Params: { file: string } }>, reply) =>
      sendAsset(request, reply, 'electron'),
  )

  app.get(
    '/releases/android/:file',
    async (request: FastifyRequest<{ Params: { file: string } }>, reply) =>
      sendAsset(request, reply, 'android'),
  )
}