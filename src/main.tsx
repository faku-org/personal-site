import { StrictMode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/theme.css'
import App from './App.tsx'
import { LocaleProvider } from './i18n/LocaleProvider'

const root = createRoot(document.getElementById('root')!)

// Render the app before revealing it: while the module loaded, the inline boot cover hid the
// prerendered crawler fallback so no unstyled copy can flash. CSS imports are already applied here.
flushSync(() => {
  root.render(
    <StrictMode>
      <LocaleProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </LocaleProvider>
    </StrictMode>,
  )
})
document.getElementById('boot')?.remove()
document.documentElement.classList.add('app-ready')
