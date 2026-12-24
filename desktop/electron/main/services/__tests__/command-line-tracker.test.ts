import { describe, expect, it } from 'vitest'

import { CommandLineTracker } from '../command-line-tracker'

function setup(cols = 80) {
  const commands: string[] = []
  const tracker = new CommandLineTracker(
    () => cols,
    (command) => commands.push(command),
  )

  /** Karakter karakter yazar; echo açıksa uzak uç aynı karakteri geri yollar. */
  const type = (text: string, echo = true) => {
    for (const char of text) {
      tracker.observeInput(char)
      if (echo) tracker.observeOutput(char)
    }
  }

  const enter = () => {
    tracker.observeInput('\r')
    tracker.observeOutput('\r\n')
  }

  return { commands, tracker, type, enter }
}

describe('CommandLineTracker', () => {
  it('ekrana yansıyan komutu kaydeder', () => {
    const { commands, tracker, type, enter } = setup()
    tracker.observeOutput('\u001b[32muser@host\u001b[0m:~$ ')
    type('ls -la')
    enter()
    expect(commands).toEqual(['ls -la'])
  })

  it('ekrana yansımayan parolayı kaydetmez', () => {
    const { commands, tracker, type, enter } = setup()
    tracker.observeOutput('user@host:~$ ')
    type('sudo id')
    enter()
    tracker.observeOutput('[sudo] password for user: ')
    type('gizli123', false)
    enter()
    tracker.observeOutput('uid=0(root)\r\nuser@host:~$ ')
    expect(commands).toEqual(['sudo id'])
  })

  it('parola sonraki çıktıda geçse bile kaydetmez', () => {
    const { commands, tracker, type } = setup()
    tracker.observeOutput('Password: ')
    type('root', false)
    tracker.observeInput('\r')
    tracker.observeOutput('\r\nroot@host:~# ')
    expect(commands).toEqual([])
  })

  it('istem gelmeden yazılan parolayı kaydetmez', () => {
    const { commands, tracker } = setup()
    tracker.observeOutput('$ ')
    tracker.observeInput('sudo id\rgizli123\r')
    tracker.observeOutput('sudo id\r\n')
    tracker.observeOutput('[sudo] password for user: ')
    tracker.observeOutput('\r\nuid=0(root)\r\n$ ')
    expect(commands).toEqual(['sudo id'])
  })

  it('maskelenen ve parola isteminde görünen girdiyi kaydetmez', () => {
    const { commands, tracker, type, enter } = setup()
    tracker.observeOutput('Kod: ')
    tracker.observeInput('abc')
    tracker.observeOutput('***')
    enter()
    tracker.observeOutput('Enter password: ')
    type('gizli123')
    enter()
    expect(commands).toEqual([])
  })

  it('silme, sekme tamamlama ve geçmişten çağırmada son satırı kaydeder', () => {
    const { commands, tracker, type, enter } = setup()
    tracker.observeOutput('$ ')
    type('lss')
    tracker.observeInput('\u007f')
    tracker.observeOutput('\b\u001b[K')
    enter()
    tracker.observeOutput('$ ')
    type('cd /va')
    tracker.observeInput('\t')
    tracker.observeOutput('r/')
    enter()
    tracker.observeOutput('$ ')
    tracker.observeInput('\u001b[A')
    tracker.observeOutput('uptime')
    enter()
    expect(commands).toEqual(['ls', 'cd /var/', 'uptime'])
  })

  it('satır genişliğini aşan komutu birleştirir', () => {
    const { commands, tracker, enter } = setup(10)
    tracker.observeOutput('$ ')
    tracker.observeInput('echo abcdefgh')
    tracker.observeOutput('echo abc \rdefgh')
    enter()
    expect(commands).toEqual(['echo abcdefgh'])
  })

  it('Ctrl+C ile bırakılan satırı ve tam ekran uygulama girdisini kaydetmez', () => {
    const { commands, tracker, type, enter } = setup()
    tracker.observeOutput('$ ')
    type('rm -rf x')
    tracker.observeInput('\u0003')
    tracker.observeOutput('^C\r\n$ ')
    tracker.observeOutput('\u001b[?10')
    tracker.observeOutput('49h')
    type('metin')
    enter()
    tracker.observeOutput('\u001b[?1049l$ ')
    type('pwd')
    enter()
    expect(commands).toEqual(['pwd'])
  })
})
