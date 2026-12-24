import { Component, type ReactNode } from 'react'
import { en } from '../i18n/en'
import { ru } from '../i18n/ru'
import { copyText } from '../state/clipboard'
import { downloadOwnData } from '../state/ownData'
import { bugReport, noteError } from '../state/report'
import { loadSettings } from '../state/settingsStore'

/**
 * Reload, with the newest release if there is one. Its usual button is part of the app that has just crashed, and without
 * it a plain reload starts the old release again.
 */
async function reload(): Promise<void> {
  setTimeout(() => location.reload(), 15_000) // whatever happens below
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    await registration?.update()
    const next = registration?.installing ?? registration?.waiting
    if (next) {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload())
      const start = (): void => {
        if (next.state === 'installed') next.postMessage({ type: 'SKIP_WAITING' })
      }
      next.addEventListener('statechange', start)
      return start()
    }
  } catch {
    /* offline, or no service worker */
  }
  location.reload()
}

/** Shown instead of a blank page when the app crashes. It must not depend on anything that may be broken. */
export class CrashPage extends Component<{ children: ReactNode }, { error: unknown; busy: boolean }> {
  state = { error: null as unknown, busy: false }

  static getDerivedStateFromError(error: unknown): { error: unknown } {
    return { error: error ?? 'unknown error' }
  }

  componentDidCatch(error: unknown): void {
    noteError(error)
  }

  render(): ReactNode {
    const { error, busy } = this.state
    if (error === null) return this.props.children
    const t = loadSettings().uiLang === 'ru' ? ru : en
    const restart = (): void => {
      history.replaceState(null, '', location.pathname + location.search) // not back into the game that crashed
      this.setState({ busy: true })
      void reload()
    }
    return (
      <div className="screen" role="alert" data-crash>
        <h1>{t['crash.title']}</h1>
        <p>{t['crash.text']}</p>
        <div className="row">
          <button data-testid="crash-reload" disabled={busy} onClick={restart}>{t['crash.reload']}</button>
          <button data-testid="crash-download" onClick={downloadOwnData}>{t['data.download']}</button>
          <button data-testid="crash-report" onClick={() => void copyText(bugReport())}>{t['about.report']}</button>
        </div>
        <p className="dim">{String(error)}</p>
      </div>
    )
  }
}
