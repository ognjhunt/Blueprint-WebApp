/**
 * Blueprint's mark and its drawn name, as the link home at the top of a page. Both are drawn inline, from the same paths
 * as `/brand/mark.svg` and `/brand/wordmark.svg`, so the name is in the page's first paint: as an image or a CSS
 * background it came about 0.4 s later, after its own request (phone audit, 2026-12-09). Bench (2026-12-11): the beam is
 * the site's amber and the lines take the text colour, as the reference draws them.
 */
import { BRAND } from "@/data/brand";

export function BrandLogo() {
  return <a className="ms-brand" href="/" aria-label={`${BRAND.name} home`}>
    <svg className="ms-brand-mark" viewBox="8 8.5 84 84" aria-hidden="true" focusable="false">
      <rect x="8" y="15" width="84" height="13" fill="var(--site-amber)" />
      <defs><clipPath id="bp-brand-mark-clip"><rect x="0" y="28" width="100" height="58" /></clipPath></defs>
      <path clipPath="url(#bp-brand-mark-clip)" d="M50.00 14.00L50.00 107.66M57.21 16.00L8.97 96.29M42.79 16.00L91.03 96.29" fill="none" stroke="currentColor" strokeWidth="12" />
    </svg>
    <svg className="ms-wordmark" viewBox="0 0 425.40 50.09" aria-hidden="true" focusable="false">
      <path fill="none" stroke="currentColor" strokeWidth="6.11" strokeLinecap="round" strokeLinejoin="round" d="M5.45 3.06L20.74 3.06A9.880 9.880 0 0 1 30.62 12.94L30.62 15.06A9.880 9.880 0 0 1 20.74 24.94L3.05 24.94L3.05 5.44A2.390 2.390 0 0 1 5.45 3.06ZM3.05 24.94L23.73 24.94A11.050 11.050 0 0 1 34.78 35.99L34.78 35.99A11.050 11.050 0 0 1 23.73 47.04L5.45 47.04A2.390 2.390 0 0 1 3.05 44.64L3.05 24.94ZM55.05 3.06L55.05 44.44A2.600 2.600 0 0 0 57.66 47.04L86.09 47.04M102.94 3.06L102.94 31.61A15.430 15.430 0 0 0 118.37 47.04L119.10 47.04A15.430 15.430 0 0 0 134.53 31.61L134.53 3.06M156.07 3.06L187.09 3.06M187.09 25.04L156.97 25.04A0.890 0.890 0 0 0 156.07 25.94L156.07 46.14A0.890 0.890 0 0 0 156.97 47.04L187.09 47.04M208.94 3.06L226.20 3.06A12.830 12.830 0 0 1 239.04 15.88L239.04 16.65A12.830 12.830 0 0 1 226.20 29.48L212.01 29.48A3.080 3.080 0 0 0 208.94 32.56L208.94 47.04M257.36 3.06L274.69 3.06A12.920 12.920 0 0 1 287.61 15.97L287.61 16.19A12.920 12.920 0 0 1 274.69 29.11L260.38 29.11A3.020 3.020 0 0 0 257.36 32.12L257.36 47.04M271.39 29.11L287.99 47.04M311.94 3.06L311.94 47.04M335.94 47.04L335.94 3.06L369.59 47.04L369.59 3.06M386.08 3.06L422.34 3.06M404.67 3.06L404.67 47.04" />
    </svg>
  </a>;
}
