import data from '@/i18n/i18n.json';

export type Lang = 'en' | 'ne' | 'hi' | 'zh' | 'es' | 'ru' | 'fr';

export const LANG_CODES: Lang[] = ['en', 'ne', 'hi', 'zh', 'es', 'ru', 'fr'];

/* Right-to-left scripts are built into the direction switch even before Arabic ships (5.4). */
export const RTL_LANGS = new Set<string>(['ar', 'fa', 'he', 'ur']);

const NUM = data.i18n.numerals as {
  DIGITS: Partial<Record<Lang, string[]>>;
  MONTHS: Partial<Record<Lang, Record<string, string>>>;
};

const MAPS = data.i18n.maps as Record<string, Record<string, string>>;
const NE: Record<string, string> = { ...MAPS.ne };
for (const [k, v] of Object.entries(MAPS.neFile || {})) NE[k] = v;
const TABLES: Record<string, Record<string, string> | undefined> = {
  ne: NE,
  hi: MAPS.hi,
  zh: MAPS.zh,
  es: MAPS.es,
  ru: MAPS.ru,
  fr: MAPS.fr,
};
export { TABLES };

export const LANGS = data.taxonomies.LANGS as [string, string][];
export const AFFAIRS = data.taxonomies.AFFAIRS as string[];
export const CATS = data.taxonomies.CATS as string[];
export const LABELS = data.taxonomies.LABELS as string[];

/* The river's doors. The pair is [tag, label, nepali]: the Nepali half is the desk's
   own label and the dictionary carries every other edition. */
export const HOME_TAGS: [string, string, string?][] = [
  ['opinion', 'Opinion', 'विचार'],
  ['news', 'News', 'समाचार'],
  ['editorial', 'Editorial', 'सम्पादकीय'],
];
export const THOUSAND = (data.i18n.numerals as { THOUSAND: Record<string, string> }).THOUSAND;

/* Chrome strings only: the desk wrote a Nepali pair for the pieces themselves, so
   only `ne` reads the per-item half. Other editions read the filed original until
   a person files a linked edition of the piece. */
export function tr(lang: Lang, s: string): string {
  const table = TABLES[lang];
  return (table && table[s]) || s;
}

export function ui(lang: Lang, s: string): string {
  return lang === 'en' ? s : tr(lang, s);
}

/* The line above a headline (2.2): an Opinion label chosen by the Opinion Editor
   (or Opinion: subject by default), and a News label chosen by the News Editor. */
export function pieceLabelText(
  lang: Lang,
  item: { kind: string; label: string; subject: string; kicker?: string; tags?: string[] },
): string {
  if (item.kind === 'news') {
    if (item.kicker) return tr(lang, item.kicker);
    if ((item.tags || []).indexOf('breaking') !== -1) return tr(lang, 'Breaking');
    return tr(lang, 'News');
  }
  if (item.label === 'Featured by the Desk') return tr(lang, 'Featured by the Desk');
  if (item.label === 'Editorial') return tr(lang, 'Editorial');
  if (item.label === 'Commentary') return tr(lang, 'Commentary');
  if (item.label === 'Guest contribution') return tr(lang, 'Guest Contribution');
  const sub = item.subject === 'International' ? 'International relations' : item.subject;
  return `${tr(lang, 'Opinion')}: ${tr(lang, sub)}`;
}

/* The English the author filed, or the Nepali the desk wrote beside it. */
export function txt(lang: Lang, item: { title: string; dek: string; title_card?: string; title_ne?: string; dek_ne?: string }) {
  const alt = lang === 'ne' && item.title_ne ? { title: item.title_ne, dek: item.dek_ne } : null;
  return {
    /* A card wears the desk's short headline when it filed one; the article page keeps
       the full title. */
    title: (alt && alt.title) || item.title_card || item.title,
    dek: (alt && alt.dek) || item.dek,
  };
}

export function locNum(lang: Lang, n: number | string): string {
  const s = String(n);
  if (lang === 'en') return s;
  const digits = NUM.DIGITS[lang];
  if (!digits) return s;
  return s.replace(/\d/g, (d) => digits[Number(d)]);
}

const MONTH_ORDER = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function locDate(lang: Lang, when: string): string {
  if (!when) return '';
  if (lang === 'en') return when;
  const m = /^(\d{1,2}) ([A-Za-z]{3,9}) (\d{4})$/.exec(when.trim());
  if (!m) return locNum(lang, when);
  if (lang === 'zh') {
    const at = MONTH_ORDER.indexOf(m[2].slice(0, 3));
    if (at !== -1) return `${Number(m[3])}年${at + 1}月${Number(m[1])}日`;
  }
  const map = NUM.MONTHS[lang] || {};
  return `${locNum(lang, m[1])} ${map[m[2].slice(0, 3)] || m[2]} ${locNum(lang, m[3])}`;
}

export function fmtViews(lang: Lang, views: number): string {
  if (views < 1000 || lang === 'en') return String(views);
  const s = (views / 1000).toFixed(1).replace(/\.0$/, '');
  const unit = THOUSAND[lang];
  if (!unit) return String(views);
  return `${locNum(lang, s)}${lang === 'zh' ? '' : ' '}${unit}`;
}
