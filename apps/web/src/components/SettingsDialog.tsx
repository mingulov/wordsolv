import type { JSX } from 'react'
import { useSettings } from '../App'
import { useI18n } from '../i18n'
import { deleteOwnData, downloadOwnData } from '../state/ownData'
import type { Settings } from '../state/types'
import { Sheet } from './Sheet'

export function SettingsDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const { t } = useI18n()
  const { settings, update } = useSettings()

  const wipe = (): void => {
    if (window.confirm(t('settings.wipeConfirm'))) void deleteOwnData().then(() => window.location.reload())
  }

  return (
    <Sheet title={t('dialog.settings')} onClose={onClose}>
      <div className="fields column">
        <label>
          {t('settings.uiLang')}
          <select data-testid="ui-lang" value={settings.uiLang} onChange={(e) => update({ uiLang: e.target.value as Settings['uiLang'] })}>
            <option value="ru">Русский</option>
            <option value="en">English</option>
          </select>
        </label>
        <label>
          {t('settings.theme')}
          <select data-testid="theme" value={settings.theme} onChange={(e) => update({ theme: e.target.value as Settings['theme'] })}>
            <option value="auto">{t('settings.theme.auto')}</option>
            <option value="light">{t('settings.theme.light')}</option>
            <option value="dark">{t('settings.theme.dark')}</option>
          </select>
        </label>
        <label>
          {t('settings.glyphs')}
          <input type="checkbox" data-testid="glyphs" checked={settings.glyphs} onChange={(e) => update({ glyphs: e.target.checked })} />
        </label>
      </div>
      <p className="dim">{t('settings.glyphsHint')}</p>
      <ul className="legend" data-cb="on">
        <li><span className="tile t2">А</span> {t('tile.green')}</li>
        <li><span className="tile t1">Б</span> {t('tile.yellow')}</li>
        <li><span className="tile t0">В</span> {t('tile.gray')}</li>
      </ul>
      <div className="actions"><button className="btn" onClick={downloadOwnData}>{t('settings.download')}</button></div>
      <div className="actions"><button className="btn danger" onClick={wipe}>{t('settings.wipe')}</button></div>
    </Sheet>
  )
}
