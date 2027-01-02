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

const CHROME_EXTRA: Record<string, Record<string, string>> = {
  ne: {
    'We take guest contributions on politics, economics, international affairs, society and sports. 700 to 1,200 words, one photograph if you have the rights to it.': 'हामी राजनीति, अर्थतन्त्र, अन्तर्राष्ट्रिय मामिला, समाज र खेलकुदमा अतिथि योगदान लिन्छौँ। ७०० देखि १,२०० शब्द, हक तपाईंसँग भए एक तस्बिर।',
    'Letter language': 'पत्रको भाषा',
    'Independent opinion publication with a daily news desk': 'दैनिक समाचार डेस्क रहेको स्वतन्त्र विचार प्रकाशन',
    'Most read news': 'सबैभन्दा बढी पढिएका समाचार',
  },
  hi: {
    'We take guest contributions on politics, economics, international affairs, society and sports. 700 to 1,200 words, one photograph if you have the rights to it.': 'हम राजनीति, अर्थशास्त्र, अंतरराष्ट्रीय मामलों, समाज और खेल पर अतिथि लेख लेते हैं। 700 से 1,200 शब्द, अधिकार आपके पास हो तो एक तस्वीर।',
    'Letter language': 'पत्र की भाषा',
    'Independent opinion publication with a daily news desk': 'दैनिक समाचार डेस्क वाला स्वतंत्र विचार प्रकाशन',
    'Most read news': 'सबसे अधिक पढ़े गए समाचार',
  },
  zh: {
    'We take guest contributions on politics, economics, international affairs, society and sports. 700 to 1,200 words, one photograph if you have the rights to it.': '我们征集政治、经济、国际关系、社会及体育方面的客座稿件。700至1,200词，如您拥有版权可附一张照片。',
    'Letter language': '邮件语言',
    'Independent opinion publication with a daily news desk': '设有每日新闻编辑部的独立观点刊物',
    'Most read news': '最多阅读的新闻',
  },
  es: {
    'We take guest contributions on politics, economics, international affairs, society and sports. 700 to 1,200 words, one photograph if you have the rights to it.': 'Aceptamos colaboraciones de invitados sobre política, economía, asuntos internacionales, sociedad y deportes. De 700 a 1.200 palabras, una fotografía si tiene los derechos.',
    'Letter language': 'Idioma de la carta',
    'Independent opinion publication with a daily news desk': 'Publicación independiente de opinión con redacción diaria de noticias',
    'Most read news': 'Noticias más leídas',
  },
  ru: {
    'We take guest contributions on politics, economics, international affairs, society and sports. 700 to 1,200 words, one photograph if you have the rights to it.': 'Мы принимаем авторские колонки о политике, экономике, международных делах, обществе и спорте. От 700 до 1200 слов, одна фотография, если у вас есть права на неё.',
    'Letter language': 'Язык рассылки',
    'Independent opinion publication with a daily news desk': 'Независимое издание мнений с ежедневным отделом новостей',
    'Most read news': 'Самые читаемые новости',
  },
  fr: {
    'We take guest contributions on politics, economics, international affairs, society and sports. 700 to 1,200 words, one photograph if you have the rights to it.': 'Nous acceptons des contributions extérieures sur la politique, l’économie, les affaires internationales, la société et le sport. De 700 à 1 200 mots, une photographie si vous en détenez les droits.',
    'Letter language': 'Langue de la lettre',
    'Independent opinion publication with a daily news desk': 'Publication indépendante d’opinion dotée d’une rédaction d’information quotidienne',
    'Most read news': 'Infos les plus lues',
  },
};
Object.entries(CHROME_EXTRA).forEach(([code, rows]) => {
  if (MAPS[code]) Object.assign(MAPS[code], rows);
  else MAPS[code] = { ...rows };
});
Object.assign(NE, CHROME_EXTRA.ne);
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
   own label and the dictionary carries every other edition.
   1.5 (the revised line) sets two main buttons, Opinions and News; Editorial is not a
   door of its own, it is a sub-section the Opinion editor opens (3.2). */
export const HOME_TAGS: [string, string, string?][] = [
  ['opinion', 'Opinion', 'विचार'],
  ['news', 'News', 'समाचार'],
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
  /* 1.5: an editorial is an Opinion sub-section, so its line carries the Opinion prefix
     the way a subject label does. */
  if (item.label === 'Editorial') return `${tr(lang, 'Opinion')}: ${tr(lang, 'Editorial')}`;
  if (item.label === 'Commentary') return tr(lang, 'Commentary');
  if (item.label === 'Guest contribution') return tr(lang, 'Guest Contribution');
  const sub = item.subject === 'International' ? 'International relations' : item.subject;
  return `${tr(lang, 'Opinion')}: ${tr(lang, sub)}`;
}

export interface CardTextSource {
  title: string;
  dek: string;
  title_card?: string;
  title_ne?: string;
  dek_ne?: string;
  lang?: string;
  texts?: Record<string, { title: string; dek: string }>;
}

/* Saved, desk-approved translations ride on the card payload; a reader's edition never
   mixes an unapproved copy into a headline (5.3, 5.10). */
export function txt(lang: Lang, item: CardTextSource) {
  const srcLang = (item.lang || 'en').toLowerCase();
  if (lang !== srcLang) {
    const saved = item.texts && item.texts[lang];
    if (saved && saved.title) {
      return { title: saved.title, dek: saved.dek || item.dek };
    }
  }
  const alt = lang === 'ne' && srcLang !== 'ne' && item.title_ne ? { title: item.title_ne, dek: item.dek_ne } : null;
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
