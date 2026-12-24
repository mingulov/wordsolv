import { Component, type ReactNode } from 'react'
import { en } from '../i18n/en'
import { ru } from '../i18n/ru'
import { copyText } from '../state/clipboard'
import { downloadOwnData } from '../state/ownData'
import { bugReport, noteError } from '../state/report'
import { loadSettings } from '../state/settingsStore'

/** Shown instead of a blank page when the app crashes. It must not depend on anything that may be broken. */
export class CrashPage extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown }

  static getDerivedStateFromError(error: unknown): { error: unknown } {
    return { error: error ?? 'unknown error' }
  }

  componentDidCatch(error: unknown): void {
    noteError(error)
  }

  render(): ReactNode {
    const { error } = this.state
    if (error === null) return this.props.children
    const t = loadSettings().uiLang === 'ru' ? ru : en
    const restart = (): void => {
      history.replaceState(null, '', location.pathname + location.search) // not back into the game that crashed
      location.reload()
    }
    return (
      <div className="screen" role="alert">
        <h1>{t['crash.title']}</h1>
        <p>{t['crash.text']}</p>
        <div className="row">
          <button data-testid="crash-reload" onClick={restart}>{t['crash.reload']}</button>
          <button data-testid="crash-download" onClick={downloadOwnData}>{t['data.download']}</button>
          <button data-testid="crash-report" onClick={() => void copyText(bugReport())}>{t['about.report']}</button>
        </div>
        <p className="dim">{String(error)}</p>
      </div>
    )
  }
}
