import en from './strings/en.js';

const tables = { en };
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
