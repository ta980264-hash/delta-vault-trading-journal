import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Language = "en" | "my";

const STORAGE_KEY = "delta-vault-language";

export type LanguageContextValue = {
  language: Language;
  isBurmese: boolean;
  setLanguage: (language: Language) => void;
  t: (english: string, burmese: string) => string;
  pick: (entry: { en: string; my: string }) => string;
};

const defaultLanguageContext: LanguageContextValue = {
  language: "en",
  isBurmese: false,
  setLanguage: () => {},
  t: (english) => english,
  pick: (entry) => entry.en,
};

const LanguageContext = createContext<LanguageContextValue>(defaultLanguageContext);

function readStoredLanguage(): Language {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "my" ? "my" : "en";
  } catch {
    return "en";
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>("en");

  useEffect(() => {
    setLanguageState(readStoredLanguage());
  }, []);

  useEffect(() => {
    document.documentElement.lang = language === "my" ? "my" : "en";
  }, [language]);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage can be blocked in private mode; the choice still applies for this session.
    }
  }, []);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      isBurmese: language === "my",
      setLanguage,
      t: (english, burmese) => (language === "my" ? burmese : english),
      pick: (entry) => (language === "my" ? entry.my : entry.en),
    }),
    [language, setLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

export const languageOptions: { value: Language; label: string }[] = [
  { value: "en", label: "English" },
  { value: "my", label: "မြန်မာ+Eng" },
];

// Display pairs for journal values that are stored in English to keep existing records readable.
const recordLabels: Record<string, { en: string; my: string }> = {
  "A+ — Followed my plan": { en: "A+ — Followed my plan", my: "A+ — အစီအစဉ်အတိုင်း လိုက်နာခဲ့သည်" },
  "A — Strong setup": { en: "A — Strong setup", my: "A — အားကောင်းသော Setup" },
  "B — Room to improve": { en: "B — Room to improve", my: "B — ပိုကောင်းလာနိုင်သည်" },
  "C — Outside my plan": { en: "C — Outside my plan", my: "C — အစီအစဉ်ပြင်ပ" },
  Calm: { en: "Calm", my: "အေးဆေးတည်ငြိမ်" },
  Focused: { en: "Focused", my: "အာရုံစူးစိုက်" },
  Confident: { en: "Confident", my: "ယုံကြည်မှုရှိ" },
  Hesitant: { en: "Hesitant", my: "တွန့်ဆုတ်" },
  FOMO: { en: "FOMO", my: "FOMO" },
  Frustrated: { en: "Frustrated", my: "စိတ်တိုနာကြည်း" },
  Win: { en: "Win", my: "အနိုင်" },
  Loss: { en: "Loss", my: "အရှုံး" },
  "Break-even": { en: "Break-even", my: "Break-even" },
  High: { en: "High", my: "မြင့်" },
  Medium: { en: "Medium", my: "အလယ်အလတ်" },
};

export function translateRecordLabel(value: string, language: Language): string {
  const entry = recordLabels[value];
  if (!entry) return value;
  return language === "my" ? entry.my : entry.en;
}

export function useRecordLabel(): (value: string) => string {
  const { language } = useLanguage();
  return (value: string) => translateRecordLabel(value, language);
}

export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { language, setLanguage } = useLanguage();
  return (
    <div className={`language-switch ${className}`.trim()} role="group" aria-label="Language">
      {languageOptions.map((option) => (
        <button
          key={option.value}
          type="button"
          className={language === option.value ? "selected" : ""}
          aria-pressed={language === option.value}
          aria-label={option.label}
          lang={option.value === "my" ? "my" : "en"}
          onClick={() => setLanguage(option.value)}
        >
          {option.value === "my" ? (
            <>
              <span className="lang-full">မြန်မာ+Eng</span>
              <span className="lang-short" aria-hidden="true">
                မြ
              </span>
            </>
          ) : (
            option.label
          )}
        </button>
      ))}
    </div>
  );
}
