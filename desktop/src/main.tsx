import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { applyAppearanceTheme, loadAppearanceThemeId } from '@/lib/appearance-theme'
import { applyDocumentLocale, loadLocale } from '@/lib/i18n/locale-storage'
import { registerTerminalFonts } from '@/lib/terminal-fonts'

import App from './App'
import './index.css'

applyAppearanceTheme(loadAppearanceThemeId())
applyDocumentLocale(loadLocale())
registerTerminalFonts()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
