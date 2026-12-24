import './app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { CrashPage } from './components/CrashPage'
import { noteError } from './state/report'

addEventListener('error', (e) => noteError(e.error ?? e.message))
addEventListener('unhandledrejection', (e) => noteError(e.reason))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashPage>
      <App />
    </CrashPage>
  </StrictMode>,
)
