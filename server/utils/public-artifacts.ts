import path from "node:path";
import { BRAND } from "../../client/src/data/brand";

export type SitemapRoute = {
  changefreq: "weekly" | "monthly" | "yearly";
  path: string;
  priority: number;
};

export const sitemapBaseUrl = BRAND.origin;

const staticSitemapRoutes: SitemapRoute[] = [
  { path: "/", changefreq: "weekly", priority: 1.0 },
  { path: "/jobs", changefreq: "monthly", priority: 0.7 },
  { path: "/companies", changefreq: "weekly", priority: 0.6 },
  { path: "/questions", changefreq: "monthly", priority: 0.8 },
  { path: "/post", changefreq: "monthly", priority: 0.8 },
  { path: "/contact/robot-team", changefreq: "monthly", priority: 0.7 },
  { path: "/privacy", changefreq: "yearly", priority: 0.3 },
  { path: "/terms", changefreq: "yearly", priority: 0.3 },
];

export const sitemapRoutes: SitemapRoute[] = staticSitemapRoutes;

export function getPublicAssetDir(isProduction: boolean) {
  return path.resolve(process.cwd(), isProduction ? "dist/public" : "client/public");
}

export function getPublicAssetPath(isProduction: boolean, fileName: string) {
  return path.join(getPublicAssetDir(isProduction), fileName);
}

export function getSitemapBuildDate() {
  const sourceDateEpoch = process.env.SOURCE_DATE_EPOCH;
  if (sourceDateEpoch && Number.isFinite(Number(sourceDateEpoch))) {
    return new Date(Number(sourceDateEpoch) * 1000).toISOString().slice(0, 10);
  }

  const sitemapLastModDate = process.env.SITEMAP_LASTMOD_DATE;
  if (sitemapLastModDate && sitemapLastModDate.trim()) {
    return new Date(`${sitemapLastModDate.trim()}T00:00:00.000Z`)
      .toISOString()
      .slice(0, 10);
  }

  return new Date().toISOString().slice(0, 10);
}

/** A page the sitemap lists beyond the static routes: an open job's public page (owner, 2026-12-08), with its own lastmod. */
export type SitemapExtraUrl = { path: string; lastmod: string; changefreq?: SitemapRoute["changefreq"]; priority?: number };

export function buildSitemapXml(buildDate = getSitemapBuildDate(), extra: readonly SitemapExtraUrl[] = []) {
  const entries: Array<SitemapRoute & { lastmod: string }> = [
    ...sitemapRoutes.map(route => ({ ...route, lastmod: buildDate })),
    ...extra.map(item => ({ path: item.path, lastmod: item.lastmod, changefreq: item.changefreq ?? "weekly", priority: item.priority ?? 0.5 })),
  ];
  const xml = entries
    .map(({ path: routePath, changefreq, priority, lastmod }) => {
      const loc = routePath === "/" ? `${sitemapBaseUrl}/` : `${sitemapBaseUrl}${routePath}`;
      return [
        "  <url>",
        `    <loc>${loc}</loc>`,
        `    <lastmod>${lastmod}</lastmod>`,
        `    <changefreq>${changefreq}</changefreq>`,
        `    <priority>${priority.toFixed(1)}</priority>`,
        "  </url>",
      ].join("\n");
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xml}\n</urlset>\n`;
}
