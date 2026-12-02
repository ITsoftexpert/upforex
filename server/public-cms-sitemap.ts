export interface CmsArticleVersion { slug: string; modifiedAt: string; }
function xmlText(value: string): string {
  if (/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[\da-f]+;)/i.test(value)) throw new Error('Invalid CMS sitemap entity');
  return value.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (_match, entity: string) => {
    if (!entity.startsWith('#')) return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string,string>)[entity.toLowerCase()];
    const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2),16) : Number(entity.slice(1));
    if (code <= 0 || code > 0x10ffff || code >= 0xd800 && code <= 0xdfff) throw new Error('Invalid CMS sitemap character');
    return String.fromCodePoint(code);
  });
}
/** Read the locked backend's complete, versioned public article inventory. */
export function cmsArticleVersions(xml: string): CmsArticleVersion[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Unsafe CMS sitemap');
  const document = /^\s*(?:<\?xml[^>]*>\s*)?<urlset\b([^>]*)>([\s\S]*)<\/urlset>\s*$/i.exec(xml);
  if (!document || !/\bxmlns=["']http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9["']/.test(document[1])) throw new Error('Incomplete CMS sitemap');
  const entries = [...document[2].matchAll(/<url\b[^>]*>([\s\S]*?)<\/url\s*>/gi)];
  if (document[2].replace(/<url\b[^>]*>[\s\S]*?<\/url\s*>/gi,'').trim()) throw new Error('Malformed CMS sitemap inventory');
  const articles: CmsArticleVersion[] = [], seen = new Set<string>();
  for (const entry of entries) {
    const locations = [...entry[1].matchAll(/<loc\b[^>]*>([^<]+)<\/loc\s*>/gi)];
    if (locations.length !== 1 || /<url\b/i.test(entry[1])) throw new Error('Invalid CMS sitemap URL');
    const url = new URL(xmlText(locations[0][1].trim()));
    if (!url.pathname.startsWith('/blogs/')) continue;
    if (url.origin !== 'https://www.upforex.com' || url.search || url.hash) throw new Error('Unexpected CMS article URL');
    const slug = decodeURIComponent(url.pathname.slice('/blogs/'.length));
    const dates = [...entry[1].matchAll(/<lastmod\b[^>]*>([^<]+)<\/lastmod\s*>/gi)];
    const modifiedAt = dates.length === 1 ? xmlText(dates[0][1].trim()) : '';
    if (!slug || slug.length > 500 || /[\u0000-\u001f\u007f]/.test(slug) || seen.has(slug) || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(modifiedAt) || !Number.isFinite(Date.parse(modifiedAt))) throw new Error('Invalid or duplicate CMS article version');
    seen.add(slug); articles.push({slug,modifiedAt});
    if (articles.length > 1000) throw new Error('Public CMS inventory exceeds limit');
  }
  if (!articles.length) throw new Error('Empty public CMS inventory');
  return articles;
}
