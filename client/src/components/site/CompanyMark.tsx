import { useState } from "react";
import { COMPANY_MARK_INK, companyInitials, companyTint } from "@/lib/companyMark";

/**
 * A company's mark: a rounded square with its initials on a tint chosen from its name (`companyMark.ts`). Shown only
 * beside the company's name, so it is hidden from screen readers: the name says it. The stylesheet draws the initials
 * from `data-initials`, so they add no text to the page's own words.
 *
 * `src`: the company's own website icon as Blueprint stores and serves it (`server/utils/companyMark.ts`), always a
 * Blueprint address, never the company's server. Without it, or once the image fails to load, the initials show.
 * Applicant rows never pass it: the response line names a company's name and website, not an icon.
 */
export function CompanyMark({ name, size = 44, src }: { name: string | null | undefined; size?: number; src?: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const shown = src && failed !== src ? src : null;
  const initials = companyInitials(name);
  // The initials in the site's ink (Bench, 2026-12-11), the stored ink where the page has no tokens.
  const style = { width: size, height: size, background: companyTint(name), color: `var(--site-ink, ${COMPANY_MARK_INK})`,
    fontSize: Math.round(size * (initials.length > 1 ? 0.36 : 0.42)) };
  return <span className="company-mark" aria-hidden="true" style={style} data-initials={!shown && initials ? initials : undefined}>
    {shown ? <img src={shown} alt="" width={size} height={size} decoding="async" onError={() => setFailed(shown)} /> : null}
  </span>;
}

export default CompanyMark;
