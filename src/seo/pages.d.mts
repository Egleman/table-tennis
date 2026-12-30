export interface SeoFaqItem {
  q: string;
  a: string;
}

export interface SeoPagePreset {
  lang: 'ru' | 'en';
  mode: 'receive' | 'make_spin' | 'training';
  serve: string;
  rubber: 'inverted' | 'short_pips' | 'long_pips' | 'antispin';
}

export interface SeoPageDef {
  slug: string;
  altSlug: string;
  lang: 'ru' | 'en';
  title: string;
  description: string;
  keywords: string;
  h1: string;
  lead: string;
  howToRead: string;
  mistakes: string[];
  howToReturn: string;
  faq: SeoFaqItem[];
  preset: SeoPagePreset;
}

export declare const SEO_PAGES: SeoPageDef[];
