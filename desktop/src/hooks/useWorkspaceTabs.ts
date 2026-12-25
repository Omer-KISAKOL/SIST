import { useCallback, useEffect, useRef, useState } from 'react'

import type { ConnectionFormValues, ConnectionStatus } from '@shared/contracts/ssh'
import type { WorkspaceTab } from '@shared/contracts/workspace'

import { useLocale } from '@/hooks/useLocale'
import { cycleItemId, moveItem, neighborId } from '@/lib/tab-order'
import { localizeKnownSshError, toUserErrorMessage } from '@/lib/user-error'
import {
  createSftpTab,
  createTerminalTab,
  formValuesToConnectRequest,
  formValuesToSftpRequest,
  getTabLabel,
} from '@/lib/workspace'

type UseWorkspaceTabsOptions = {
  terminalSize: { cols: number; rows: number }
  onTerminalData: (tabId: string, data: string, onDone: () => void) => void
  onTerminalMessage: (tabId: string, message: string) => void
}

export function useWorkspaceTabs({
  terminalSize,
  onTerminalData,
  onTerminalMessage,
}: UseWorkspaceTabsOptions) {
  const { messages, t } = useLocale()
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const tRef = useRef(t)
  tRef.current = t

  const [tabs, setTabs] = useState<WorkspaceTab[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)

  const tabsRef = useRef(tabs)
  const activeTabIdRef = useRef(activeTabId)
  const terminalSizeRef = useRef(terminalSize)
  const onTerminalDataRef = useRef(onTerminalData)
  const onTerminalMessageRef = useRef(onTerminalMessage)
  const listenersRegisteredRef = useRef(false)

  useEffect(() => {
    tabsRef.current = tabs
  }, [tabs])

  useEffect(() => {
    activeTabIdRef.current = activeTabId
  }, [activeTabId])

  useEffect(() => {
    terminalSizeRef.current = terminalSize
  }, [terminalSize])

  useEffect(() => {
    onTerminalDataRef.current = onTerminalData
  }, [onTerminalData])

  useEffect(() => {
    onTerminalMessageRef.current = onTerminalMessage
  }, [onTerminalMessage])

  const updateTab = useCallback((tabId: string, patch: Partial<WorkspaceTab>) => {
    setTabs((current) =>
      current.map((tab) => (tab.id === tabId ? ({ ...tab, ...patch } as WorkspaceTab) : tab)),
    )
  }, [])

  const findTabBySessionId = useCallback((sessionId: string) => {
    return tabsRef.current.find((tab) => tab.sessionId === sessionId) ?? null
  }, [])

  useEffect(() => {
    if (listenersRegisteredRef.current) {
      return
    }

    listenersRegisteredRef.current = true

    const unsubscribeSshData = window.desktopApi.ssh.onData((event) => {
      const tab = tabsRef.current.find((item) => item.sessionId === event.sessionId)
      const acknowledge = () => {
        window.desktopApi.ssh.acknowledgeData(event.sessionId, event.data.length)
      }

      if (tab?.type === 'terminal') {
        onTerminalDataRef.current(tab.id, event.data, acknowledge)
      } else {
        acknowledge()
      }
    })

    const unsubscribeSshStatus = window.desktopApi.ssh.onStatus((event) => {
      let tab = tabsRef.current.find(
        (item) => item.type === 'terminal' && item.sessionId === event.sessionId,
      )

      if (!tab) {
        tab = tabsRef.current.find(
          (item) =>
            item.type === 'terminal' &&
            item.status === 'connecting' &&
            item.sessionId === null,
        )
      }

      if (!tab || tab.type !== 'terminal') {
        return
      }

      if (event.status === 'error') {
        const fallback = messagesRef.current.errors.connectionFailed
        const message = localizeKnownSshError(event.message ?? fallback, messagesRef.current)
        onTerminalMessageRef.current(
          tab.id,
          tRef.current('errors.errorLine', { message }),
        )
        updateTab(tab.id, {
          status: event.status,
          errorMessage: message,
          sessionId: null,
        })
        return
      }

      if (event.status === 'disconnected') {
        onTerminalMessageRef.current(tab.id, tRef.current('errors.disconnectedLine'))
        updateTab(tab.id, {
          status: event.status,
          sessionId: null,
        })
        return
      }

      updateTab(tab.id, {
        status: event.status,
        sessionId: event.sessionId,
        errorMessage: event.message ?? null,
      })
    })

    const unsubscribeSftpStatus = window.desktopApi.sftp.onStatus((event) => {
      let tab = tabsRef.current.find(
        (item) => item.type === 'sftp' && item.sessionId === event.sessionId,
      )

      if (!tab) {
        tab = tabsRef.current.find(
          (item) =>
            item.type === 'sftp' && item.status === 'connecting' && item.sessionId === null,
        )
      }

      if (!tab || tab.type !== 'sftp') {
        return
      }

      updateTab(tab.id, {
        status: event.status,
        sessionId: event.sessionId,
        errorMessage: event.message
          ? localizeKnownSshError(event.message, messagesRef.current)
          : null,
        connected: event.status === 'connected',
        remotePath: event.status === 'connected' ? tab.remotePath : tab.remotePath,
      })
    })

    return () => {
      listenersRegisteredRef.current = false
      unsubscribeSshData()
      unsubscribeSshStatus()
      unsubscribeSftpStatus()
    }
  }, [updateTab])

  useEffect(() => {
    return () => {
      for (const tab of tabsRef.current) {
        if (!tab.sessionId) {
          continue
        }

        if (tab.type === 'terminal') {
          void window.desktopApi.ssh.disconnect(tab.sessionId)
        } else {
          void window.desktopApi.sftp.disconnect(tab.sessionId)
        }
      }
    }
  }, [])

  const addTerminalTab = useCallback(() => {
    const tab = createTerminalTab()
    setTabs((current) => [...current, tab])
    setActiveTabId(tab.id)
    return tab.id
  }, [])

  const addSftpTab = useCallback(async () => {
    const homeDir = await window.desktopApi.files.getHomeDir()
    const tab = { ...createSftpTab(), localPath: homeDir }
    setTabs((current) => [...current, tab])
    setActiveTabId(tab.id)
    return tab.id
  }, [])

  const focusOrOpenSftpTab = useCallback(async () => {
    const existing = tabsRef.current.find((tab) => tab.type === 'sftp')

    if (existing) {
      setActiveTabId(existing.id)
      return existing.id
    }

    return addSftpTab()
  }, [addSftpTab])

  const closeTab = useCallback(
    async (tabId: string) => {
      const tab = tabsRef.current.find((item) => item.id === tabId)

      if (tab?.sessionId) {
        if (tab.type === 'terminal') {
          await window.desktopApi.ssh.disconnect(tab.sessionId)
        } else {
          await window.desktopApi.sftp.disconnect(tab.sessionId)
        }
      }

      setTabs((current) => {
        const next = current.filter((item) => item.id !== tabId)

        if (activeTabIdRef.current === tabId) {
          setActiveTabId(neighborId(current, tabId))
        }

        return next
      })
    },
    [],
  )

  const moveTab = useCallback((tabId: string, toIndex: number) => {
    setTabs((current) => moveItem(current, tabId, toIndex))
  }, [])

  const moveActiveTab = useCallback((step: 1 | -1) => {
    const tabId = activeTabIdRef.current

    if (tabId) {
      setTabs((current) =>
        moveItem(current, tabId, current.findIndex((tab) => tab.id === tabId) + step),
      )
    }
  }, [])

  const cycleTab = useCallback((step: 1 | -1) => {
    setActiveTabId((current) => cycleItemId(tabsRef.current, current, step))
  }, [])

  const renameTab = useCallback(
    (tabId: string, title: string) => {
      updateTab(tabId, { customLabel: title.trim() || undefined })
    },
    [updateTab],
  )

  const connectTerminalTab = useCallback(
    async (tabId: string, values: ConnectionFormValues) => {
      const label = getTabLabel(values, 'terminal')
      updateTab(tabId, {
        label,
        connectValues: values,
        status: 'connecting',
        errorMessage: null,
      })

      try {
        const response = await window.desktopApi.ssh.connect(
          formValuesToConnectRequest(
            values,
            terminalSizeRef.current.cols,
            terminalSizeRef.current.rows,
          ),
        )

        updateTab(tabId, {
          sessionId: response.sessionId,
          status: 'connected',
          errorMessage: null,
        })
      } catch (error) {
        const message = localizeKnownSshError(
          toUserErrorMessage(error, messagesRef.current.errors.connectionFailed),
          messagesRef.current,
        )
        updateTab(tabId, {
          status: 'error',
          errorMessage: message,
          sessionId: null,
        })
        onTerminalMessageRef.current(tabId, tRef.current('errors.errorLine', { message }))
      }
    },
    [updateTab],
  )

  const connectSftpTab = useCallback(
    async (tabId: string, values: ConnectionFormValues) => {
      const label = getTabLabel(values, 'sftp')
      updateTab(tabId, {
        label,
        connectValues: values,
        status: 'connecting',
        errorMessage: null,
      })

      try {
        const response = await window.desktopApi.sftp.connect(formValuesToSftpRequest(values))

        updateTab(tabId, {
          sessionId: response.sessionId,
          status: 'connected',
          errorMessage: null,
          connected: true,
          remotePath: '/',
        } as Partial<WorkspaceTab>)
      } catch (error) {
        const message = localizeKnownSshError(toUserErrorMessage(error), messagesRef.current)
        updateTab(tabId, {
          status: 'error',
          errorMessage: message,
          sessionId: null,
          connected: false,
        } as Partial<WorkspaceTab>)
      }
    },
    [updateTab],
  )

  const openTerminalSession = useCallback(
    async (values: ConnectionFormValues, options?: { tabId?: string | null }) => {
      let tabId = options?.tabId ?? null

      if (tabId) {
        const explicitTab = tabsRef.current.find((tab) => tab.id === tabId)
        if (!explicitTab || explicitTab.type !== 'terminal') {
          tabId = null
        }
      }

      if (!tabId) {
        const activeId = activeTabIdRef.current
        const activeTab = activeId ? tabsRef.current.find((tab) => tab.id === activeId) : null

        const canReuseActive =
          activeTab?.type === 'terminal' &&
          !activeTab.sessionId &&
          (activeTab.status === 'idle' ||
            activeTab.status === 'disconnected' ||
            activeTab.status === 'error')

        tabId = canReuseActive ? activeTab.id : addTerminalTab()
      }

      setActiveTabId(tabId)
      await connectTerminalTab(tabId, values)
      return tabId
    },
    [addTerminalTab, connectTerminalTab],
  )

  const openSftpSession = useCallback(
    async (values: ConnectionFormValues) => {
      const tabId = await addSftpTab()
      await connectSftpTab(tabId, values)
      return tabId
    },
    [addSftpTab, connectSftpTab],
  )

  const reconnectTab = useCallback(
    async (tabId: string) => {
      const tab = tabsRef.current.find((item) => item.id === tabId)

      if (!tab?.connectValues) {
        return
      }

      if (tab.sessionId) {
        if (tab.type === 'terminal') {
          await window.desktopApi.ssh.disconnect(tab.sessionId)
        } else {
          await window.desktopApi.sftp.disconnect(tab.sessionId)
        }
      }

      if (tab.type === 'terminal') {
        await connectTerminalTab(tabId, tab.connectValues)
      } else {
        await connectSftpTab(tabId, tab.connectValues)
      }
    },
    [connectSftpTab, connectTerminalTab],
  )

  const resetTerminalTabToHome = useCallback(
    async (tabId: string) => {
      const tab = tabsRef.current.find((item) => item.id === tabId)

      if (!tab || tab.type !== 'terminal') {
        return
      }

      if (tab.sessionId) {
        try {
          await window.desktopApi.ssh.disconnect(tab.sessionId)
        } catch {
          // Oturum zaten kapalı olabilir (zaman aşımı vb.).
        }
      }

      updateTab(tabId, {
        status: 'idle',
        sessionId: null,
        errorMessage: null,
      })
    },
    [updateTab],
  )

  const disconnectTab = useCallback(
    async (tabId: string) => {
      const tab = tabsRef.current.find((item) => item.id === tabId)

      if (!tab?.sessionId) {
        updateTab(tabId, { status: 'disconnected' })
        return
      }

      updateTab(tabId, { status: 'disconnecting' })

      if (tab.type === 'terminal') {
        await window.desktopApi.ssh.disconnect(tab.sessionId)
      } else {
        await window.desktopApi.sftp.disconnect(tab.sessionId)
      }

      updateTab(tabId, {
        status: 'disconnected',
        sessionId: null,
        connected: tab.type === 'sftp' ? false : undefined,
      } as Partial<WorkspaceTab>)
    },
    [updateTab],
  )

  const writeToTerminalTab = useCallback(async (tabId: string, data: string) => {
    const tab = tabsRef.current.find((item) => item.id === tabId)

    if (tab?.type !== 'terminal' || !tab.sessionId) {
      return
    }

    await window.desktopApi.ssh.write(tab.sessionId, data)
  }, [])

  const resizeTerminalTab = useCallback(async (tabId: string, cols: number, rows: number) => {
    const tab = tabsRef.current.find((item) => item.id === tabId)

    if (tab?.type !== 'terminal' || !tab.sessionId) {
      return
    }

    await window.desktopApi.ssh.resize(tab.sessionId, cols, rows)
  }, [])

  const setSftpLocalPath = useCallback((tabId: string, localPath: string) => {
    setTabs((current) =>
      current.map((tab) => {
        if (tab.id !== tabId || tab.type !== 'sftp' || tab.localPath === localPath) {
          return tab
        }

        return { ...tab, localPath }
      }),
    )
  }, [])

  const setSftpRemotePath = useCallback((tabId: string, remotePath: string) => {
    setTabs((current) =>
      current.map((tab) => {
        if (tab.id !== tabId || tab.type !== 'sftp' || tab.remotePath === remotePath) {
          return tab
        }

        return { ...tab, remotePath }
      }),
    )
  }, [])

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? null
  const hasOpenTabs = tabs.length > 0
  const isBusy = tabs.some(
    (tab) => tab.status === 'connecting' || tab.status === 'disconnecting',
  )

  return {
    tabs,
    activeTab,
    activeTabId,
    hasOpenTabs,
    isBusy,
    setActiveTabId,
    addTerminalTab,
    addSftpTab,
    focusOrOpenSftpTab,
    closeTab,
    moveTab,
    moveActiveTab,
    cycleTab,
    renameTab,
    openTerminalSession,
    openSftpSession,
    connectTerminalTab,
    connectSftpTab,
    reconnectTab,
    resetTerminalTabToHome,
    disconnectTab,
    writeToTerminalTab,
    resizeTerminalTab,
    setSftpLocalPath,
    setSftpRemotePath,
    findTabBySessionId,
  }
}

export type WorkspaceTabsController = ReturnType<typeof useWorkspaceTabs>

export function getTabStatus(tab: WorkspaceTab | null): ConnectionStatus {
  return tab?.status ?? 'idle'
}
