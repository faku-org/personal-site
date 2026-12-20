import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/theme.css'
import App from './App.tsx'
import { LocaleProvider } from './i18n/LocaleProvider'

// The inline boot cover hid the prerendered crawler fallback while the module loaded; App reveals
// the first committed render (app-ready) so no unstyled copy can flash.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </LocaleProvider>
  </StrictMode>,
)
