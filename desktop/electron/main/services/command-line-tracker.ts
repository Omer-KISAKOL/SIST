const ESC = '\u001b'
const ALT_SCREEN_ON = `${ESC}[?1049h`
const ALT_SCREEN_OFF = `${ESC}[?1049l`
const MAX_COMMAND_LENGTH = 400
const MAX_LINE_LENGTH = 4096
const MAX_PENDING_ENTERS = 64

/* oxlint-disable no-control-regex -- Terminal kaçış dizileri kontrol karakteri içerir. */
const CSI_PATTERN = /\u001b\[([0-9;?]*)[ -/]*([@-~])/y
const OTHER_ESCAPE_PATTERN = /\u001b(?:\][^\u0007\u001b]*(?:\u0007|\u001b\\)|[()][0-9A-Za-z]|[^[\]()])/y
const PARTIAL_ESCAPE_PATTERN = /\u001b(?:\[[0-9;?]*[ -/]*|\][^\u0007\u001b]{0,512}\u001b?|[()])?$/
/* oxlint-enable no-control-regex */

const SECRET_PROMPT_PATTERN =
  /(?:password|passphrase|passcode|parola|şifre|sifre|token|secret|\bpin\b|\botp\b)[^:：]*[:：]\s*$/iu
const SHELL_PROMPT_PATTERN = /^.*?[$#%❯➜>]\s+(.*)$/u
const MASKED_PATTERN = /^[*•●·]+$/u

/**
 * Çalıştırılan komutları tuş vuruşlarından değil, uzak ucun ekrana yazdığı (echo) satırdan okur.
 * Parola istemleri yazılanı ekrana yansıtmadığı için gizli girdiler hiçbir zaman yakalanmaz.
 * Tuş vuruşlarının içeriği burada saklanmaz; yalnızca satırın nerede başladığı ve Enter izlenir.
 */
export class CommandLineTracker {
  private line: string[] = []
  private cursor = 0
  private promptEnd: number | null = null
  private typing = false
  private pendingEnters = 0
  private altScreen = false
  private carry = ''

  private readonly getCols: () => number
  private readonly onCommand: (command: string) => void

  constructor(getCols: () => number, onCommand: (command: string) => void) {
    this.getCols = getCols
    this.onCommand = onCommand
  }

  observeInput(data: string): void {
    if (this.altScreen) {
      return
    }

    for (const char of data) {
      if (char === '\u0003') {
        this.typing = false
        this.promptEnd = null
        continue
      }

      if (!this.typing) {
        this.typing = true

        if (this.pendingEnters === 0) {
          this.promptEnd = this.cursor
        }
      }

      if (char === '\r' || char === '\n') {
        this.typing = false
        this.pendingEnters = Math.min(this.pendingEnters + 1, MAX_PENDING_ENTERS)
      }
    }
  }

  observeOutput(chunk: string): void {
    let data = this.carry + chunk
    const partial = PARTIAL_ESCAPE_PATTERN.exec(data.slice(-600))
    this.carry = partial?.[0] ?? ''

    if (this.carry) {
      data = data.slice(0, -this.carry.length)
    }

    while (this.pendingEnters > 0) {
      const newline = data.indexOf('\n')

      if (newline < 0) {
        break
      }

      this.apply(data.slice(0, newline))
      this.commitLine()
      this.resetLine()
      data = data.slice(newline + 1)
    }

    // Yoğun çıktıda yalnızca son satır önemlidir; öncesi taranmadan atlanır.
    const lastNewline = data.lastIndexOf('\n')

    if (lastNewline >= 0) {
      const skipped = data.slice(0, lastNewline)
      const on = skipped.lastIndexOf(ALT_SCREEN_ON)
      const off = skipped.lastIndexOf(ALT_SCREEN_OFF)

      if (on !== off) {
        this.setAltScreen(on > off)
      }

      this.resetLine()
      data = data.slice(lastNewline + 1)
    }

    this.apply(data)
  }

  private commitLine(): void {
    if (this.pendingEnters === 0) {
      return
    }

    this.pendingEnters -= 1
    const text = this.line.join('')
    const start = this.promptEnd
    this.promptEnd = null

    if (start !== null && SECRET_PROMPT_PATTERN.test(this.line.slice(0, start).join(''))) {
      return
    }

    const command = (
      start === null
        ? (SHELL_PROMPT_PATTERN.exec(text)?.[1] ?? '')
        : this.line.slice(start).join('')
    ).trim()

    if (
      command.length === 0 ||
      command.length > MAX_COMMAND_LENGTH ||
      MASKED_PATTERN.test(command)
    ) {
      return
    }

    this.onCommand(command)
  }

  private resetLine(): void {
    this.line = []
    this.cursor = 0
    this.promptEnd = null
  }

  private setAltScreen(active: boolean): void {
    this.altScreen = active
    this.pendingEnters = 0
    this.typing = false
    this.resetLine()
  }

  private rowStart(): number {
    const cols = Math.max(1, this.getCols())
    // Satır tam dolduğunda imleç, sonraki karaktere kadar aynı satırda bekler.
    const position = this.cursor > 0 && this.cursor % cols === 0 ? this.cursor - 1 : this.cursor
    return Math.floor(position / cols) * cols
  }

  private apply(data: string): void {
    let index = 0

    while (index < data.length) {
      const char = data[index] ?? ''

      if (char === ESC) {
        CSI_PATTERN.lastIndex = index
        const csi = CSI_PATTERN.exec(data)

        if (csi) {
          this.applyCsi(csi[1] ?? '', csi[2] ?? '')
          index += csi[0].length
          continue
        }

        OTHER_ESCAPE_PATTERN.lastIndex = index
        index += OTHER_ESCAPE_PATTERN.exec(data)?.[0].length ?? 1
        continue
      }

      index += 1

      if (char === '\r') {
        this.cursor = this.rowStart()
      } else if (char === '\b') {
        this.cursor = Math.max(0, this.cursor - 1)
      } else if (char >= ' ' && char !== '\u007f' && this.cursor < MAX_LINE_LENGTH) {
        this.padTo(this.cursor)
        this.line[this.cursor] = char
        this.cursor += 1
      }
    }
  }

  private applyCsi(params: string, final: string): void {
    if (params === '?1049' && (final === 'h' || final === 'l')) {
      this.setAltScreen(final === 'h')
      return
    }

    if (params.startsWith('?')) {
      return
    }

    const first = Number.parseInt(params, 10) || 0
    const count = Math.max(1, first)

    switch (final) {
      case 'A':
        this.cursor = Math.max(0, this.cursor - count * this.getCols())
        break
      case 'B':
        this.moveTo(this.cursor + count * this.getCols())
        break
      case 'C':
        this.moveTo(this.cursor + count)
        break
      case 'D':
        this.cursor = Math.max(0, this.cursor - count)
        break
      case 'G':
        this.moveTo(this.rowStart() + count - 1)
        break
      case 'H':
        this.resetLine()
        break
      case 'J':
        if (first >= 2) {
          this.resetLine()
        } else if (first === 0) {
          this.line.length = Math.min(this.line.length, this.cursor)
        }
        break
      case 'K':
        if (first === 0) {
          this.line.length = Math.min(this.line.length, this.cursor)
        }
        break
      case 'P':
        this.line.splice(this.cursor, count)
        break
      case '@':
        this.padTo(this.cursor)
        this.line.splice(
          this.cursor,
          0,
          ...Array.from({ length: Math.min(count, MAX_LINE_LENGTH) }, () => ' '),
        )
        break
    }
  }

  private moveTo(position: number): void {
    this.cursor = Math.min(position, MAX_LINE_LENGTH)
  }

  private padTo(length: number): void {
    while (this.line.length < length) {
      this.line.push(' ')
    }
  }
}
