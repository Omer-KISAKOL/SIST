import { randomUUID } from 'node:crypto'

import Store from 'electron-store'

import { OPERATIONAL_TIMELINE_RETENTION_MS } from '@shared/constants/timeline'
import type {
  OperationalTimelineEvent,
  OperationalTimelineEventType,
} from '@shared/contracts/server-ops'

interface TimelineStoreSchema {
  events: OperationalTimelineEvent[]
  /** Tuş vuruşlarından kaydedilmiş eski komutlar temizlendi mi? */
  legacyCommandsPurged?: boolean
}

export function buildServerKey(input: {
  host: string
  port: number
  username: string
  profileId?: string | null
}): string {
  if (input.profileId) {
    return `profile:${input.profileId}`
  }

  return `host:${input.host}:${input.port}:${input.username}`
}

/** Yeni olaylar bellekte tutulur ve en geç bu sürede tek seferde diske yazılır. */
export const TIMELINE_WRITE_DELAY_MS = 2_000

function retentionCutoffIso(): string {
  return new Date(Date.now() - OPERATIONAL_TIMELINE_RETENTION_MS).toISOString()
}

export class OperationalTimelineStore {
  private readonly store = new Store<TimelineStoreSchema>({
    name: 'terminalssh-operational-timeline',
    defaults: {
      events: [],
    },
  })

  private cachedEvents: OperationalTimelineEvent[] | null = null
  private writeTimer: ReturnType<typeof setTimeout> | null = null

  /** Süresi dolan kayıtları diskten kaldırır; kalan olay sayısını döner. */
  purgeExpired(): number {
    const events = this.events()
    const kept = this.withoutExpired(events)

    if (kept.length !== events.length) {
      this.write(kept)
    }

    return kept.length
  }

  /** Bekleyen olayları hemen diske yazar. */
  flush(): void {
    if (this.writeTimer) {
      this.write(this.withoutExpired(this.events()))
    }
  }

  /**
   * Eski sürümler komutları tuş vuruşlarından kaydettiği için parola içerebilir.
   * Bu kayıtları bir kez siler; bağlantı gibi diğer olaylar korunur.
   */
  purgeLegacyCommands(): void {
    if (this.store.get('legacyCommandsPurged')) {
      return
    }

    this.write(this.events().filter((event) => event.type !== 'command'))
    this.store.set('legacyCommandsPurged', true)
  }

  append(input: {
    serverKey: string
    host: string
    profileId?: string | null
    profileName?: string | null
    type: OperationalTimelineEventType
    summary: string
    detail?: string | null
  }): OperationalTimelineEvent {
    const event: OperationalTimelineEvent = {
      id: randomUUID(),
      serverKey: input.serverKey,
      host: input.host,
      profileId: input.profileId ?? null,
      profileName: input.profileName ?? null,
      type: input.type,
      summary: input.summary,
      detail: input.detail?.trim() ? input.detail.trim() : null,
      createdAt: new Date().toISOString(),
    }

    this.events().push(event)
    this.writeTimer ??= setTimeout(() => this.flush(), TIMELINE_WRITE_DELAY_MS)
    return event
  }

  list(serverKey: string, limit = 80): OperationalTimelineEvent[] {
    this.purgeExpired()

    const events = this.events()
      .filter((event) => event.serverKey === serverKey)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))

    return events.slice(0, limit)
  }

  private events(): OperationalTimelineEvent[] {
    this.cachedEvents ??= [...this.store.get('events')]
    return this.cachedEvents
  }

  private withoutExpired(events: OperationalTimelineEvent[]): OperationalTimelineEvent[] {
    const cutoff = retentionCutoffIso()
    return events.filter((event) => event.createdAt >= cutoff)
  }

  private write(events: OperationalTimelineEvent[]): void {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer)
      this.writeTimer = null
    }

    this.cachedEvents = events
    this.store.set('events', events)
  }
}

export const operationalTimelineStore = new OperationalTimelineStore()