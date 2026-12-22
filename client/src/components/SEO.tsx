import { BRAND } from "@/data/brand";
import { Helmet } from "@/lib/helmet";

export type JsonLdValue = Record<string, unknown>;

interface SEOProps {
  title: string;
  description: string;
  canonical?: string;
  image?: string;
  type?: "website" | "article" | "product";
  noIndex?: boolean;
  jsonLd?: JsonLdValue | JsonLdValue[];
}

const BASE_URL = BRAND.origin;
// The one share image: current brand, 1200x630 PNG, which LinkedIn, Slack,
// Outlook and X all render. Pages use it unless they have a better one.
const DEFAULT_IMAGE = `${BASE_URL}${BRAND.shareImagePath}`;
// The share image shows the name and the home page's title.
const DEFAULT_IMAGE_ALT = `${BRAND.name} — Could a robot handle this task?`;
const SITE_NAME = BRAND.name;
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A title that still ends in a name the product had before: a page frozen under that name passes one. */
const PREVIOUS_NAME_ENDING = new RegExp(` \\| (?:${BRAND.previousNames.map(escapeRegExp).join("|")})$`);

/**
 * The tab title: the page's own title, then the name. A title that already names the product keeps its own shape; one
 * that ends in a previous name (as "Terms of Service | <previous name>" from a legal page that cannot change) ends in the
 * current name instead.
 */
export function pageTitle(title: string): string {
  const bare = title.replace(PREVIOUS_NAME_ENDING, "");
  return bare.includes(SITE_NAME) ? bare : `${bare} | ${SITE_NAME}`;
}

export function SEO({
  title,
  description,
  canonical,
  image = DEFAULT_IMAGE,
  type = "website",
  noIndex = false,
  jsonLd,
}: SEOProps) {
  const fullTitle = pageTitle(title);
  const canonicalUrl = canonical
    ? canonical.startsWith("http")
      ? canonical
      : `${BASE_URL}${canonical}`
    : undefined;
  const jsonLdItems = jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]) : [];

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />

      {/* Robots */}
      <meta
        name="robots"
        content={
          noIndex
            ? "noindex, nofollow"
            : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
        }
      />

      {/* Canonical URL */}
      {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}

      {/* Open Graph */}
      <meta property="og:type" content={type} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={image} />
      {image === DEFAULT_IMAGE && <meta property="og:image:width" content="1200" />}
      {image === DEFAULT_IMAGE && <meta property="og:image:height" content="630" />}
      <meta property="og:image:alt" content={image === DEFAULT_IMAGE ? DEFAULT_IMAGE_ALT : SITE_NAME} />
      <meta property="og:site_name" content={SITE_NAME} />
      {canonicalUrl && <meta property="og:url" content={canonicalUrl} />}

      {/* Twitter */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={image} />
      <meta name="twitter:image:alt" content={image === DEFAULT_IMAGE ? DEFAULT_IMAGE_ALT : SITE_NAME} />

      {jsonLdItems.map((item, index) => (
        <script key={`json-ld-${index}`} type="application/ld+json">
          {JSON.stringify(item)}
        </script>
      ))}
    </Helmet>
  );
}
