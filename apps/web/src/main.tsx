import './app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { CrashPage } from './components/CrashPage'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashPage>
      <App />
    </CrashPage>
  </StrictMode>,
)
