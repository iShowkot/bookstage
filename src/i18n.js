import en from './strings/en.js';
import bn from './strings/bn.js';
import hi from './strings/hi.js';

const tables = { en, bn, hi };
export const LANGUAGES = [['en', 'English'], ['bn', 'বাংলা'], ['hi', 'हिन्दी']];
const KEY = 'bookstage-lang';

// Which language to show: the one the person chose here before, else the
// first of their browser's languages we have, else Bengali for anyone on
// Bangladesh time, else English.
export function pickLanguage() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && tables[saved]) return saved;
  } catch {}
  for (const l of navigator.languages || [navigator.language || 'en']) {
    const code = l.toLowerCase().split('-')[0];
    if (tables[code]) return code;
  }
  try {
    if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Dhaka') return 'bn';
  } catch {}
  return 'en';
}
export function chooseLanguage(code) {
  try {
    localStorage.setItem(KEY, code);
  } catch {}
}
let current = en;

export function setLanguage(code) {
  current = tables[code] || en;
  document.documentElement.lang = code in tables ? code : 'en';
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll('[data-t-label]')) el.setAttribute('aria-label', t(el.dataset.tLabel));
  for (const el of document.querySelectorAll('[data-t-title]')) el.title = t(el.dataset.tTitle);
}

export function t(key, vars) {
  let s = current[key] ?? en[key] ?? key;
  if (vars) for (const k in vars) s = s.replace(`{${k}}`, vars[k]);
  return s;
}
