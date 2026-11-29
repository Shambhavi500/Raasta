import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { dictionaries, type Language, type TranslationKey } from './translations'

const LANG_KEY = 'raasta:v2:lang'

interface I18nValue {
  lang: Language
  setLang: (lang: Language) => void
  t: (key: TranslationKey) => string
}

const I18nContext = createContext<I18nValue>({
  lang: 'en',
  setLang: () => undefined,
  t: key => dictionaries.en[key],
})

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY)
      return saved === 'mr' || saved === 'hi' || saved === 'en' ? saved : 'en'
    } catch {
      return 'en'
    }
  })

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  function setLang(next: Language) {
    setLangState(next)
    try {
      localStorage.setItem(LANG_KEY, next)
    } catch {
      // Ignore storage failures
    }
  }

  function t(key: TranslationKey): string {
    return dictionaries[lang][key] ?? dictionaries.en[key]
  }

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>
}

export function useI18n() {
  return useContext(I18nContext)
}
