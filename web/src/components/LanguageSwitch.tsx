import { setUiLang, uiLang } from "../lib/i18n";
import { cx } from "./ui";

/** English / Hindi switch for the whole app. */
export function LanguageSwitch({ className }: { className?: string }) {
  return (
    <div role="group" aria-label="Language / भाषा" className={cx("flex rounded-full bg-slate-100 p-0.5 text-xs font-semibold", className)}>
      {(["en", "hi"] as const).map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={uiLang === l} onClick={() => uiLang !== l && setUiLang(l)} className={cx("flex-1 rounded-full px-3 py-1.5 transition", uiLang === l ? "bg-white text-ink-900 shadow-sm" : "text-slate-500 hover:text-slate-700")}>
          {l === "en" ? "English" : "हिन्दी"}
        </button>
      ))}
    </div>
  );
}
