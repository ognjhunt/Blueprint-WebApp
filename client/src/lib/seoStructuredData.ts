import type { JsonLdValue } from "@/components/SEO";
import { BRAND } from "@/data/brand";
import { captureGroundedPublicCopy } from "./captureGroundedLanguage";
import { BRAND } from "../data/brand";

const BASE_URL = BRAND.origin;
const ORGANIZATION_ID = `${BASE_URL}/#organization`;
const WEBSITE_ID = `${BASE_URL}/#website`;

export type SeoBreadcrumbItem = {
  name: string;
  path: string;
};

function absoluteUrl(path: string) {
  if (path.startsWith("http")) {
    return path;
  }

  return path === "/" ? `${BASE_URL}/` : `${BASE_URL}${path}`;
}

export function organizationJsonLd(): JsonLdValue {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: BRAND.name,
    // The names the product had before, so search engines connect the old name with this one.
    alternateName: [...BRAND.previousNames],
    url: `${BASE_URL}/`,
    logo: `${BASE_URL}/brand/logo-512.png`,
    sameAs: ["https://www.linkedin.com/company/blueprintsim/"],
    description: captureGroundedPublicCopy.seoDescription,
  };
}

export function websiteJsonLd(): JsonLdValue {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: BRAND.name,
    alternateName: [...BRAND.previousNames],
    url: `${BASE_URL}/`,
    publisher: { "@id": ORGANIZATION_ID },
    inLanguage: "en-US",
  };
}

export function webPageJsonLd({
  path,
  name,
  description,
}: {
  path: string;
  name: string;
  description: string;
}): JsonLdValue {
  const url = absoluteUrl(path);
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name,
    description,
    isPartOf: { "@id": WEBSITE_ID },
    publisher: { "@id": ORGANIZATION_ID },
    inLanguage: "en-US",
  };
}

export function breadcrumbJsonLd(items: SeoBreadcrumbItem[]): JsonLdValue {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}
