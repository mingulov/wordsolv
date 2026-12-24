import type { JSX } from 'react'
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { en, type MsgKey } from './en'
import { ru } from './ru'

const tables = { en, ru } as const
export type UiLang = keyof typeof tables

type Values = Record<string, string | number>

export interface I18n {
  t: (key: MsgKey, values?: Values) => string
  /** A text with a count, in the right plural form. */
  n: (key: MsgKey, count: number) => string
  lang: UiLang
}

export function translator(lang: UiLang): I18n {
  const table: Record<MsgKey, string> = tables[lang]
  const rules = new Intl.PluralRules(lang)
  const fill = (text: string, values: Values): string =>
    text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole))
  return {
    lang,
    t: (key, values = {}) => fill(table[key], values),
    n: (key, count) => {
      const forms = table[key].split('|')
      const at = { one: 0, few: 1 }[rules.select(count) as string] ?? forms.length - 1
      return fill(forms[at], { n: count.toLocaleString(lang) })
    },
  }
}

const Ctx = createContext<I18n>(translator('en'))

export function I18nProvider({ lang, children }: { lang: UiLang; children: ReactNode }): JSX.Element {
  const value = useMemo(() => translator(lang), [lang])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useI18n(): I18n {
  return useContext(Ctx)
}
