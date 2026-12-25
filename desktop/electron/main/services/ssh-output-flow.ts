import { StringDecoder } from 'node:string_decoder'

/** Art arda gelen parçalar bu süre boyunca biriktirilip tek mesajda gönderilir. */
export const OUTPUT_FLUSH_MS = 8
/** Bekleyen veri bu boyuta ulaşınca süre dolmadan gönderilir. */
export const OUTPUT_MAX_BATCH = 64 * 1024
/** Ekrana yazılmamış veri bu sınırı aşınca SSH akışı duraklatılır. */
export const OUTPUT_PAUSE_AT = 1024 * 1024
/** Ekrana yazılmamış veri bu sınırın altına inince akış sürdürülür. */
export const OUTPUT_RESUME_AT = 256 * 1024

type SshOutputFlowOptions = {
  send: (data: string) => void
  pause: () => void
  resume: () => void
}

/**
 * SSH çıktısını arayüze taşır: parça sınırında bölünen UTF-8 karakterlerini birleştirir,
 * küçük parçaları toplar ve arayüz yetişemediğinde akışı duraklatır.
 */
export class SshOutputFlow {
  private readonly decoder = new StringDecoder('utf8')
  private readonly options: SshOutputFlowOptions
  private pending = ''
  private unacknowledged = 0
  private paused = false
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(options: SshOutputFlowOptions) {
    this.options = options
  }

  /** Parçayı çözer, gönderim sırasına alır ve çözülen metni döner. */
  push(chunk: Buffer): string {
    const data = this.decoder.write(chunk)
    this.enqueue(data)
    return data
  }

  /** Arayüz `length` karakteri ekrana yazdığını bildirir. */
  acknowledge(length: number): void {
    this.unacknowledged = Math.max(0, this.unacknowledged - length)

    if (this.paused && this.unacknowledged <= OUTPUT_RESUME_AT) {
      this.paused = false
      this.options.resume()
    }
  }

  /** Oturum biterken bekleyen her şeyi gönderir. */
  end(): void {
    this.enqueue(this.decoder.end())
    this.flush()
    this.stopTimer()
  }

  private enqueue(data: string): void {
    if (!data) {
      return
    }

    this.pending += data

    if (this.pending.length >= OUTPUT_MAX_BATCH) {
      this.flush()
      return
    }

    // Zamanlayıcı yoksa akış sakindir: tuş yankısı gecikmesin diye hemen gönder.
    if (!this.timer) {
      this.flush()
      this.startTimer()
    }
  }

  private flush(): void {
    if (!this.pending) {
      return
    }

    const data = this.pending
    this.pending = ''
    this.unacknowledged += data.length
    this.options.send(data)

    if (!this.paused && this.unacknowledged >= OUTPUT_PAUSE_AT) {
      this.paused = true
      this.options.pause()
    }
  }

  private startTimer(): void {
    this.timer = setTimeout(() => {
      this.timer = null

      if (this.pending) {
        this.flush()
        this.startTimer()
      }
    }, OUTPUT_FLUSH_MS)
  }

  private stopTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }
}
