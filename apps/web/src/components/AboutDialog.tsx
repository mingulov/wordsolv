import type { JSX } from 'react'
import { useState } from 'react'
import type { GameState } from '@wordsolv/solver-core'
import { useI18n } from '../i18n'
import { copyText } from '../state/clipboard'
import { VERSION, bugReport } from '../state/report'
import { Sheet } from './Sheet'

const PROJECT = 'https://github.com/mingulov/wordsolv'

const Link = ({ to, children, testId }: { to: string; children: string; testId?: string }): JSX.Element => (
  <a href={to} target="_blank" rel="noreferrer" data-testid={testId}>{children}</a>
)

/** `game`: the open game, for a bug report. */
export function AboutDialog({ game, onClose }: { game?: GameState; onClose: () => void }): JSX.Element {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  return (
    <Sheet title={t('dialog.about')} onClose={onClose}>
      <p>{t('app.about')}</p>
      <p>{t('about.private')}</p>
      <p>{t('about.version', { version: VERSION })} · <Link to={PROJECT} testId="project-link">{t('about.project')}</Link></p>
      <div className="actions">
        <button className="btn" data-testid="report-copy" onClick={() => void copyText(bugReport(game)).then(setCopied)}>{t(copied ? 'dialog.copied' : 'about.report')}</button>
      </div>
      <p className="dim">{t('about.reportHint')}</p>
      <h3>{t('about.sources')}</h3>
      {/* The licences demand these names. Details: SOURCES.md of solver-core and semantic-core. */}
      <ul className="sources">
        <li><Link to="https://github.com/Harrix/Russian-Nouns">Russian-Nouns</Link>, Антон Сергиенко (MIT): {t('about.nouns')}</li>
        <li>ENABLE1 (public domain): {t('about.enable')}</li>
        <li><Link to="https://github.com/hermitdave/FrequencyWords">FrequencyWords</Link>, Hermit Dave (<Link to="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</Link>): {t('about.frequency')}</li>
        <li><Link to="https://rusvectores.org">RusVectōrēs</Link>, Андрей Кутузов, Елизавета Кузьменко (<Link to="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Link>): {t('about.vectors')}</li>
      </ul>
      <p className="dim">{t('about.licence')} <Link to={`${import.meta.env.BASE_URL}licenses.txt`}>{t('about.libraries')}</Link></p>
    </Sheet>
  )
}
