const DEVANAGARI_FONT_ID = 'samriddhi-devanagari-font';
const DEVANAGARI_HREF =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap';

/**
 * Dynamically loads Noto Sans Devanagari WOFF2 only when the user switches to Hindi.
 * Keeps initial English FCP free of extra Devanagari font subsets.
 */
export function ensureDevanagariFontLoaded(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(DEVANAGARI_FONT_ID)) return;
  const link = document.createElement('link');
  link.id = DEVANAGARI_FONT_ID;
  link.rel = 'stylesheet';
  link.href = DEVANAGARI_HREF;
  document.head.appendChild(link);
}
