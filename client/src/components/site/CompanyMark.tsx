import { COMPANY_MARK_INK, companyInitials, companyTint } from "@/lib/companyMark";

/**
 * A company's mark: a rounded square with its initials on a tint chosen from its name (`companyMark.ts`). Shown only
 * beside the company's name, so it is hidden from screen readers: the name says it. The stylesheet draws the initials
 * from `data-initials`, so they add no text to the page's own words.
 *
 * `src` is for a later build, when Blueprint holds a clean copy of a company's own website icon. Nothing passes it
 * today: no company's icon is fetched, stored or shown, and a site's browser never calls a company's server.
 */
export function CompanyMark({ name, size = 44, src }: { name: string | null | undefined; size?: number; src?: string | null }) {
  const initials = companyInitials(name);
  const style = { width: size, height: size, background: companyTint(name), color: COMPANY_MARK_INK,
    fontSize: Math.round(size * (initials.length > 1 ? 0.36 : 0.42)) };
  return <span className="company-mark" aria-hidden="true" style={style} data-initials={initials || undefined}>
    {src ? <img src={src} alt="" width={size} height={size} /> : null}
  </span>;
}

export default CompanyMark;
