import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  OUTPUT_FLUSH_MS,
  OUTPUT_MAX_BATCH,
  OUTPUT_PAUSE_AT,
  OUTPUT_RESUME_AT,
  SshOutputFlow,
} from '../ssh-output-flow'

function createFlow() {
  const sent: string[] = []
  const pause = vi.fn()
  const resume = vi.fn()
  const flow = new SshOutputFlow({ send: (data) => sent.push(data), pause, resume })

  return { flow, sent, pause, resume }
}

describe('SshOutputFlow', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('parça sınırında bölünen Türkçe karakterleri bozmaz', () => {
    const { flow, sent } = createFlow()

    for (const byte of Buffer.from('dağ şişe İĞÜ 😀')) {
      flow.push(Buffer.from([byte]))
    }
    flow.end()

    expect(sent.join('')).toBe('dağ şişe İĞÜ 😀')
  })

  it('ilk parçayı hemen, ardından gelenleri tek mesajda gönderir', () => {
    const { flow, sent } = createFlow()

    flow.push(Buffer.from('a'))
    expect(sent).toEqual(['a'])

    flow.push(Buffer.from('b'))
    flow.push(Buffer.from('c'))
    expect(sent).toEqual(['a'])

    vi.advanceTimersByTime(OUTPUT_FLUSH_MS)
    expect(sent).toEqual(['a', 'bc'])

    vi.advanceTimersByTime(OUTPUT_FLUSH_MS)
    flow.push(Buffer.from('d'))
    expect(sent).toEqual(['a', 'bc', 'd'])
  })

  it('arayüz yetişemeyince akışı duraklatır, onaylar gelince sürdürür', () => {
    const { flow, sent, pause, resume } = createFlow()
    const chunk = Buffer.alloc(OUTPUT_MAX_BATCH, 'x')

    for (let total = 0; total < OUTPUT_PAUSE_AT; total += chunk.length) {
      flow.push(chunk)
    }

    expect(pause).toHaveBeenCalledTimes(1)
    expect(sent.join('')).toHaveLength(OUTPUT_PAUSE_AT)

    flow.acknowledge(OUTPUT_PAUSE_AT - OUTPUT_RESUME_AT - 1)
    expect(resume).not.toHaveBeenCalled()

    flow.acknowledge(1)
    expect(resume).toHaveBeenCalledTimes(1)
  })

  it('oturum biterken bekleyen veriyi gönderir', () => {
    const { flow, sent } = createFlow()

    flow.push(Buffer.from('a'))
    flow.push(Buffer.from('son satır'))
    flow.end()

    expect(sent).toEqual(['a', 'son satır'])
  })
})
