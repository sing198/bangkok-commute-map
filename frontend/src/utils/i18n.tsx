import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ListingResult, OfficePreset, Station } from '../types/commute';

export type Language = 'th' | 'en';

const LANG_STORAGE_KEY = 'bangkok-commute-map:lang';

function readInitialLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'th') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'th';
}

interface I18nContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  t: (th: string, en: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'th',
  setLang: () => {},
  t: (th) => th,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(readInitialLanguage);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback(
    (th: string, en: string) => (lang === 'en' ? en : th),
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export function pickText(lang: Language, th?: string | null, en?: string | null): string {
  const cleanTH = (th ?? '').trim();
  const cleanEN = (en ?? '').trim();
  if (lang === 'en') {
    return cleanEN || cleanTH;
  }
  return cleanTH || cleanEN;
}

export function getStationDisplayName(station: Station, lang: Language): string {
  return pickText(lang, station.name_th, station.name_en);
}

export function getListingDisplayTitle(
  listing: Pick<ListingResult, 'title_th' | 'title_en'>,
  lang: Language
): string {
  return pickText(lang, listing.title_th, listing.title_en);
}

export function getListingSubTitle(
  listing: Pick<ListingResult, 'title_th' | 'title_en'>,
  lang: Language
): string | null {
  const primary = getListingDisplayTitle(listing, lang);
  const secondary = lang === 'en' ? listing.title_th : listing.title_en;
  if (!secondary || secondary === primary) return null;
  return secondary;
}

export function getPresetDisplayName(preset: OfficePreset, lang: Language): string {
  return pickText(lang, preset.name_th, preset.name_en);
}

export function getPropertyTypeLabel(
  propertyType: 'condo' | 'apartment',
  lang: Language
): string {
  if (lang === 'en') {
    return propertyType === 'condo' ? 'Condo' : 'Apartment';
  }
  return propertyType === 'condo' ? 'คอนโด' : 'อพาร์ตเมนต์';
}
