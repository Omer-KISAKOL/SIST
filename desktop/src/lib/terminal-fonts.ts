export type TerminalFont = {
  name: string
  /** Yazı tipinin ayrı bir kalın dosyası var mı; yoksa tarayıcı kalını kendisi üretir. */
  bold: boolean
}

const font = (name: string, bold = true): TerminalFont => ({ name, bold })

/** Uygulamayla birlikte gelen yazı tipleri (`public/fonts`); hepsi Türkçe karakterleri içerir. */
export const TERMINAL_FONTS: readonly TerminalFont[] = [
  font('JetBrains Mono'),
  font('Fira Code'),
  font('Cascadia Code'),
  font('Source Code Pro'),
  font('IBM Plex Mono'),
  font('Ubuntu Mono'),
  font('Roboto Mono'),
  font('Inconsolata'),
  font('Geist Mono'),
  font('Google Sans Code'),
  font('Victor Mono'),
  font('Intel One Mono'),
  font('Space Mono'),
  font('Red Hat Mono'),
  font('Martian Mono'),
  font('Overpass Mono'),
  font('Kode Mono'),
  font('Anonymous Pro'),
  font('Courier Prime'),
  font('Xanh Mono', false),
  font('VT323', false),
  font('Doto'),
]

export function isBundledFont(name: string): boolean {
  return TERMINAL_FONTS.some((item) => item.name === name)
}

export function fontFileUrl(name: string, weight: 'Regular' | 'Bold'): string {
  return `./fonts/${name.replaceAll(' ', '')}-${weight}.ttf`
}

/** Yazı tiplerini tanıtır; dosyalar ancak kullanıldıklarında okunur. */
export function registerTerminalFonts(): void {
  for (const { name, bold } of TERMINAL_FONTS) {
    document.fonts.add(
      new FontFace(name, `url("${fontFileUrl(name, 'Regular')}")`, { weight: '400' }),
    )

    if (bold) {
      document.fonts.add(
        new FontFace(name, `url("${fontFileUrl(name, 'Bold')}")`, { weight: '700' }),
      )
    }
  }
}

/** xterm harf ölçüsünü yazı tipi atanırken aldığı için dosyalar önceden yüklenmelidir. */
export async function loadTerminalFont(name: string): Promise<void> {
  if (!isBundledFont(name)) {
    return
  }

  await Promise.all([
    document.fonts.load(`400 16px "${name}"`),
    document.fonts.load(`700 16px "${name}"`),
  ])
}

/** Ad bilgisayarda yüklü değilse metin yedek yazı tipinin genişliğiyle ölçülür. */
export function isFontInstalled(name: string): boolean {
  const context = document.createElement('canvas').getContext('2d')

  if (!context) {
    return true
  }

  const sample = 'mmmmmmwwwwwiiiiillll0123'
  const measure = (family: string) => {
    context.font = `72px ${family}`
    return context.measureText(sample).width
  }

  return ['monospace', 'serif', 'sans-serif'].some(
    (fallback) => measure(`"${name}", ${fallback}`) !== measure(fallback),
  )
}
