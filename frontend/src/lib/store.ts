'use client';

const SAVED_KEY = 'news247.saved';
const LETTER_KEY = 'news247.letter';
const LANG_KEY = 'news247.lang';
const THEME_KEY = 'news247.theme';

function readList(key: string): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function savedIds(): string[] {
  return readList(SAVED_KEY);
}

export function isSaved(title: string): boolean {
  return savedIds().indexOf(title) !== -1;
}

export function toggleSave(title: string): boolean {
  const list = savedIds();
  const at = list.indexOf(title);
  if (at === -1) list.push(title);
  else list.splice(at, 1);
  localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  return at === -1;
}

/* An empty list is a choice the reader made, so it is kept rather than replaced. */
export function letterPrefs(defaults: string[]): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(LETTER_KEY) || 'null');
    return Array.isArray(stored) ? stored.map(String) : defaults;
  } catch {
    return defaults;
  }
}

export function saveLetterPrefs(list: string[]): void {
  localStorage.setItem(LETTER_KEY, JSON.stringify(list));
}

export { LANG_KEY, THEME_KEY };
