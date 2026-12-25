import { useCallback, useEffect, useRef, useState } from 'react'

import type {
  OperationFailure,
  OperationProgressEvent,
  SftpTransferResult,
  TransferDirection,
} from '@shared/contracts/sftp'

import type { ConflictChoice } from '@/components/sftp/ConflictDialog'
import { useLocale } from '@/hooks/useLocale'
import type { Translator } from '@/lib/i18n/translate'
import { getBaseName } from '@/lib/paths'
import { localizeSftpError, toUserErrorMessage } from '@/lib/user-error'

export type OperationKind = TransferDirection | 'remove'

export type RunningOperation = {
  /** Çöp kutusuna taşıma gibi iptal edilemeyen işlemlerde null. */
  operationId: string | null
  kind: OperationKind
  progress: OperationProgressEvent | null
  cancelling: boolean
}

export type OperationNotice = {
  tone: 'info' | 'error'
  text: string
  failures: OperationFailure[]
}

export type PendingConflict = {
  names: string[]
  resolve: (choice: ConflictChoice | null) => void
}

type FinishedTransfer = Exclude<SftpTransferResult, { status: 'conflicts' }>

function describeTransfer(
  t: Translator,
  direction: TransferDirection,
  sources: readonly string[],
  result: FinishedTransfer,
): string {
  const isUpload = direction === 'upload'
  const parts: string[] = []

  if (result.status === 'cancelled') {
    parts.push(t('sftp.transferCancelled'))
  }

  if (result.failures.length > 0) {
    parts.push(
      result.transferred === 0
        ? t(isUpload ? 'sftp.uploadFailed' : 'sftp.downloadFailed')
        : t(isUpload ? 'sftp.uploadPartial' : 'sftp.downloadPartial', {
            ok: result.transferred,
            fail: result.failures.length,
          }),
    )
  } else if (result.status === 'completed' && sources.length === 1 && result.skipped === 0) {
    parts.push(
      t(isUpload ? 'sftp.uploadOne' : 'sftp.downloadOne', { name: getBaseName(sources[0] ?? '') }),
    )
  } else if (result.transferred > 0 || result.status === 'completed') {
    parts.push(
      t(isUpload ? 'sftp.uploadMany' : 'sftp.downloadMany', { count: result.transferred }),
    )
  }

  if (result.skipped > 0) {
    parts.push(t('sftp.skippedExisting', { count: result.skipped }))
  }

  if (result.skippedSpecial.length > 0) {
    parts.push(t('sftp.skippedSpecial', { count: result.skippedSpecial.length }))
  }

  if (result.incomplete.length > 0) {
    parts.push(t('sftp.incompleteFiles', { names: result.incomplete.join(', ') }))
  }

  return parts.join(' ')
}

/** Aktarım ve silme işlemlerini teker teker yürütür; ilerlemeyi ve sonucu tutar. */
export function useFileOperations(sessionId: string | null) {
  const { t, messages } = useLocale()
  const [running, setRunning] = useState<RunningOperation | null>(null)
  const [conflict, setConflict] = useState<PendingConflict | null>(null)
  const [notice, setNotice] = useState<OperationNotice | null>(null)
  const busyRef = useRef(false)

  useEffect(
    () =>
      window.desktopApi.sftp.onOperationProgress((event) => {
        setRunning((current) =>
          current?.operationId === event.operationId ? { ...current, progress: event } : current,
        )
      }),
    [],
  )

  const describeError = useCallback(
    (error: unknown) =>
      localizeSftpError(toUserErrorMessage(error, t('sftp.operationFailed')), messages),
    [messages, t],
  )

  const showResult = useCallback(
    (text: string, failures: OperationFailure[], hasProblem = failures.length > 0) => {
      setNotice({
        tone: hasProblem ? 'error' : 'info',
        text,
        failures: failures.map((failure) => ({
          name: failure.name,
          message: localizeSftpError(failure.message, messages),
        })),
      })
    },
    [messages],
  )

  /** Aynı anda tek işlem çalışır; meşgulken gelen istek yok sayılır. */
  const runExclusive = useCallback(
    async (run: () => Promise<void>) => {
      if (busyRef.current) {
        return
      }

      busyRef.current = true
      setNotice(null)

      try {
        await run()
      } catch (error) {
        setNotice({ tone: 'error', text: describeError(error), failures: [] })
      } finally {
        busyRef.current = false
        setRunning(null)
      }
    },
    [describeError],
  )

  const transfer = useCallback(
    (direction: TransferDirection, sources: string[], targetDirectory: string) =>
      runExclusive(async () => {
        if (!sessionId || sources.length === 0) {
          return
        }

        const attempt = (conflictPolicy: 'ask' | ConflictChoice) => {
          const operationId = crypto.randomUUID()
          setRunning({ operationId, kind: direction, progress: null, cancelling: false })

          return window.desktopApi.sftp.transfer({
            operationId,
            sessionId,
            direction,
            sources,
            targetDirectory,
            conflictPolicy,
          })
        }

        let result = await attempt('ask')

        if (result.status === 'conflicts') {
          const names = result.conflicts
          setRunning(null)
          const choice = await new Promise<ConflictChoice | null>((resolve) => {
            setConflict({ names, resolve })
          })
          setConflict(null)

          if (!choice) {
            return
          }

          result = await attempt(choice)
        }

        if (result.status !== 'conflicts') {
          showResult(
            describeTransfer(t, direction, sources, result),
            result.failures,
            result.failures.length > 0 || result.incomplete.length > 0,
          )
        }
      }),
    [runExclusive, sessionId, showResult, t],
  )

  const removeRemote = useCallback(
    (paths: string[]) =>
      runExclusive(async () => {
        if (!sessionId || paths.length === 0) {
          return
        }

        const operationId = crypto.randomUUID()
        setRunning({ operationId, kind: 'remove', progress: null, cancelling: false })
        const result = await window.desktopApi.sftp.remove({ operationId, sessionId, paths })
        const text =
          result.status === 'cancelled'
            ? t('sftp.removeCancelled')
            : result.removed === 0
              ? t('sftp.removeFailed')
              : t('sftp.removedCount', { count: result.removed })

        showResult(text, result.failures)
      }),
    [runExclusive, sessionId, showResult, t],
  )

  const trashLocal = useCallback(
    (paths: string[]) =>
      runExclusive(async () => {
        setRunning({ operationId: null, kind: 'remove', progress: null, cancelling: false })
        const failures: OperationFailure[] = []

        for (const path of paths) {
          try {
            await window.desktopApi.files.trashLocal(path)
          } catch (error) {
            failures.push({ name: getBaseName(path), message: toUserErrorMessage(error) })
          }
        }

        const trashedCount = paths.length - failures.length

        showResult(
          trashedCount === 0 ? t('sftp.removeFailed') : t('sftp.trashedCount', { count: trashedCount }),
          failures,
        )
      }),
    [runExclusive, showResult, t],
  )

  const cancel = useCallback(() => {
    if (running?.operationId) {
      setRunning({ ...running, cancelling: true })
      void window.desktopApi.sftp.cancelOperation(running.operationId)
    }
  }, [running])

  return {
    running,
    conflict,
    notice,
    isBusy: running !== null || conflict !== null,
    describeError,
    setNotice,
    transfer,
    removeRemote,
    trashLocal,
    cancel,
  }
}
