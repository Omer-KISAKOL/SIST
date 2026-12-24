import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { app, BrowserWindow, nativeImage } from 'electron'

import { IPC_CHANNELS } from '../../shared/ipc-channels'

import { registerAuthHandlers } from './ipc/auth.handlers'
import { registerAppHandlers } from './ipc/app.handlers'
import { registerDialogHandlers } from './ipc/dialog.handlers'
import { registerFilesHandlers } from './ipc/files.handlers'
import { registerProfileHandlers } from './ipc/profile.handlers'
import { registerSnippetHandlers } from './ipc/snippet.handlers'
import { registerSftpHandlers } from './ipc/sftp.handlers'
import { registerServerOpsHandlers } from './ipc/server-ops.handlers'
import { registerSshHandlers } from './ipc/ssh.handlers'
import { removeLegacyTemporaryKeys } from './services/legacy-key-cleanup'
import { operationalTimelineStore } from './services/operational-timeline-store'
import { installApplicationMenu } from './application-menu'
import {
  bindDesktopAutoUpdaterWindow,
  startDesktopAutoUpdater,
} from './services/desktop-auto-updater'
import { sftpSessionManager } from './services/sftp-session-manager'
import { sshSessionManager } from './services/ssh-session-manager'

const distDir = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.join(distDir, '..')
const preloadPath = path.join(distDir, 'index.mjs')
const rendererPath = path.join(distDir, '../dist/index.html')
const iconPath = path.join(projectRoot, 'resources/icons/icon.png')

const isDev = !app.isPackaged

function resolveWindowIcon() {
  if (!app.isPackaged) {
    return nativeImage.createFromPath(iconPath)
  }

  const packagedIcon = path.join(process.resourcesPath, 'icons/icon.png')

  if (nativeImage.createFromPath(packagedIcon).isEmpty()) {
    return nativeImage.createFromPath(iconPath)
  }

  return nativeImage.createFromPath(packagedIcon)
}

function createMainWindow(): BrowserWindow {
  const windowIcon = resolveWindowIcon()

  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'SIST',
    frame: false,
    backgroundColor: '#0f1117',
    icon: windowIcon.isEmpty() ? undefined : windowIcon,
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      // Küçültülmüş pencerede yavaşlayan zamanlayıcılar SSH akışını da yavaşlatır.
      backgroundThrottling: false,
    },
  })

  const sendMaximizeState = () => {
    mainWindow.webContents.send(IPC_CHANNELS.app.windowMaximizeChanged, mainWindow.isMaximized())
  }

  mainWindow.on('maximize', sendMaximizeState)
  mainWindow.on('unmaximize', sendMaximizeState)

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
  })

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    void mainWindow.loadFile(rendererPath)
  }

  const webContentsId = mainWindow.webContents.id

  mainWindow.webContents.on('did-start-loading', () => {
    sshSessionManager.disconnectAllForWebContents(webContentsId)
    sftpSessionManager.disconnectAllForWebContents(webContentsId)
  })

  mainWindow.webContents.on('destroyed', () => {
    sshSessionManager.disconnectAllForWebContents(webContentsId)
    sftpSessionManager.disconnectAllForWebContents(webContentsId)
  })

  return mainWindow
}

registerAppHandlers()
registerAuthHandlers()
registerProfileHandlers()
registerSnippetHandlers()
registerDialogHandlers()
registerFilesHandlers()
registerSshHandlers()
registerSftpHandlers()
registerServerOpsHandlers()

app.whenReady().then(() => {
  operationalTimelineStore.purgeLegacyCommands()
  operationalTimelineStore.purgeExpired()
  void removeLegacyTemporaryKeys()
  installApplicationMenu()
  const mainWindow = createMainWindow()
  bindDesktopAutoUpdaterWindow(mainWindow)
  startDesktopAutoUpdater()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const window = createMainWindow()
      bindDesktopAutoUpdaterWindow(window)
    }
  })
})

app.on('before-quit', () => {
  sshSessionManager.disconnectAll()
  sftpSessionManager.disconnectAll()
})

// Pencereler kapanırken yazılan son olaylar da diske insin.
app.on('will-quit', () => {
  operationalTimelineStore.flush()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
