import { Menu } from 'electron'

/**
 * Yerel File / Edit / View çubuğunu kapatır; işlevler uygulama içi arayüzde.
 * macOS'te Cmd+C/V/X/A/Q yalnızca menüdeki rollerle çalıştığı için asgari menü korunur.
 */
export function installApplicationMenu(): void {
  Menu.setApplicationMenu(
    process.platform === 'darwin'
      ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }])
      : null,
  )
}
