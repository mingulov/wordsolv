import type { JSX } from 'react'
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { I18nProvider } from './i18n'
import { GameScreen } from './components/GameScreen'
import { SemanticScreen } from './components/SemanticScreen'
import { SetupScreen } from './components/SetupScreen'
import { UpdateToast } from './components/UpdateToast'
import { importText } from './state/importText'
import { gameInLink } from './state/link'
import { takeSharedPictures } from './state/pictures'
import { loadSession, saveSession } from './state/sessionStore'
import { loadSettings, saveSettings } from './state/settingsStore'
import { keepStorage } from './state/storage'
import type { Session, Settings } from './state/types'

interface SettingsCtx {
  settings: Settings
  update: (patch: Partial<Settings>) => void
}
export const SettingsContext = createContext<SettingsCtx | null>(null)
export function useSettings(): SettingsCtx {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings outside provider')
  return ctx
}

/** The address decides what is shown, so that a reload and the Back button work: `#/game/<id>`, `#/contexto` or the list. */
const gameHash = (id: string): string => `#/game/${id}`
const listUrl = (): string => location.pathname + location.search

function useHash(): string {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const update = (): void => setHash(location.hash)
    window.addEventListener('popstate', update)
    window.addEventListener('hashchange', update)
    return () => {
      window.removeEventListener('popstate', update)
      window.removeEventListener('hashchange', update)
    }
  }, [])
  return hash
}

/** Go to `url`; `replace` leaves no way back to the current page. */
function go(url: string, replace = false): void {
  if (replace) history.replaceState(history.state, '', url)
  else history.pushState({ fromList: true }, '', url)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

function exit(): void {
  if (history.state?.fromList) history.back()
  else go(listUrl(), true)
}

export function App(): JSX.Element {
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const hash = useHash()
  // The last game created here; needed only if it could not be stored.
  const [created, setCreated] = useState<Session | null>(null)
  const session = useMemo(() => {
    const id = hash.startsWith(gameHash('')) ? hash.slice(gameHash('').length) : null
    if (id === null) return null
    return loadSession(id) ?? (created?.id === id ? created : null)
  }, [hash, created])

  useEffect(() => {
    if (hash.startsWith(gameHash('')) && !session) go(listUrl(), true) // deleted, or a wrong address
  }, [hash, session])

  const [shared, setShared] = useState<Blob[] | null>(null)
  useEffect(() => {
    if (hash !== '#/shared') return
    go(listUrl(), true)
    void takeSharedPictures().then((pictures) => pictures.length > 0 && setShared(pictures))
  }, [hash])

  const open = (s: Session, replace = false): void => {
    saveSession(s)
    keepStorage()
    setCreated(s)
    go(gameHash(s.id), replace)
  }
  /** A link with a game in it was damaged, for example cut off by a messenger. */
  const [badLink, setBadLink] = useState(false)
  useEffect(() => {
    const text = gameInLink(hash)
    if (text === null) return
    try {
      // Only games as text: the other things that `importText` reads would change settings and other games.
      const result = text.trimStart().startsWith('{') ? null : importText(text)
      if (result && 'session' in result) return open(result.session, true)
    } catch {
      /* not a game */
    }
    setBadLink(true)
    go(listUrl(), true)
  }, [hash])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
    document.documentElement.dataset.cb = settings.glyphs ? 'on' : 'off'
    document.documentElement.lang = settings.uiLang
  }, [settings])

  // Another window can change the settings, too. So take what is stored, but keep the old object where nothing changed:
  // a new one would start new calculations.
  const refresh = (): void => setSettings((old) => {
    const next = Object.entries(loadSettings()).map(([key, value]) => {
      const before = old[key as keyof Settings]
      return [key, JSON.stringify(before) === JSON.stringify(value) ? before : value]
    })
    return Object.fromEntries(next) as Settings
  })
  const update = (patch: Partial<Settings>): void => {
    saveSettings({ ...loadSettings(), ...patch })
    refresh()
  }
  useEffect(() => {
    window.addEventListener('storage', refresh)
    document.addEventListener('visibilitychange', refresh) // a sleeping window may have missed the event
    return () => {
      window.removeEventListener('storage', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  return (
    <I18nProvider lang={settings.uiLang}>
      <SettingsContext.Provider value={{ settings, update }}>
        {hash === '#/contexto' ? (
          <SemanticScreen onExit={exit} />
        ) : session ? (
          <GameScreen key={session.id} session={session} onExit={exit} onOpen={(s) => open(s, true)} />
        ) : (
          <SetupScreen shared={shared} badLink={badLink} onOpen={(s) => { setShared(null); setBadLink(false); open(s) }} onResume={(id) => go(gameHash(id))} onOpenSemantic={() => go('#/contexto')} />
        )}
        <UpdateToast />
      </SettingsContext.Provider>
    </I18nProvider>
  )
}
