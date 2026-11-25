import { HI } from "./hi";

export type UiLang = "en" | "hi";
const KEY = "depioro-ui-lang";

const saved = (): UiLang => {
  try {
    return localStorage.getItem(KEY) === "hi" ? "hi" : "en";
  } catch {
    return "en";
  }
};

/** The app's language. Fixed until the page reloads, so tr() also works in constants outside components. */
export const uiLang: UiLang = saved();
export const dateLocale = uiLang === "hi" ? "hi-IN-u-nu-latn" : "en-IN";
document.documentElement.lang = uiLang;

export function setUiLang(lang: UiLang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    return; // storage is blocked: the choice cannot be kept
  }
  window.location.reload();
}

/** Translates English text (the key) and fills {placeholders}. Text without a translation stays in English. */
export function tr(text: string, vars?: Record<string, string | number>): string {
  const out = uiLang === "hi" ? (HI[text] ?? text) : text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : out;
}
