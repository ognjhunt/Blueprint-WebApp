/**
 * The shared layout for application confirmations and transactional notices.
 *
 * Templates are written as plain text, which keeps them readable in code and
 * in every mail client. This turns that text into the branded HTML part and
 * gives the text part the same footer, so a message never arrives as a bare
 * wall of text or in a template from an older brand.
 *
 * The conversion is deliberately small:
 * - blank lines separate paragraphs; single newlines are line breaks;
 * - consecutive lines starting with "- " become a list;
 * - a paragraph that is only an https URL becomes a button. When the
 *   paragraph before it is a short label ending in ":" ("Open your task:"),
 *   that label becomes the button text instead of a separate line;
 * - any other URL is linked in place;
 * - a paragraph that starts with FINE_PRINT_MARK is fine print: smaller, muted, and moved after the button
 *   (bare bones, 2026-11-11: the standing note a site must read stays, set as fine print). The text part
 *   drops the mark;
 * - a paragraph that starts with ASK_MARK is what we need the reader to answer: a tinted panel with its first line as
 *   the heading, "1. " lines as numbered questions, and any other line in bold. The text part drops the mark;
 * - a text footer the template already carries ("--" and what follows, `TEXT_FOOTER_MARKER`) stays in the
 *   text part only: the HTML part has its own footer.
 * Everything else is escaped, so template text can never inject markup.
 */
import { BRAND } from "../../client/src/data/brand";
import { COMPANY, COMPANY_POSTAL_LINE } from "../../client/src/data/company";
import { EMAIL_LOGO_HEIGHT, EMAIL_WORDMARK_WIDTH } from "../../client/src/components/site/brandDrawing";

/** Reply-capable identity for customer job notices and correspondence. */
export const CUSTOMER_JOB_EMAIL_IDENTITY = Object.freeze({
  fromEmail: COMPANY.emails.hello,
  fromName: BRAND.name,
  replyTo: COMPANY.emails.hello,
});

export const EMAIL_SIGN_OFF = `— The ${BRAND.name} team`;

/** Marks a paragraph as fine print (see the module comment). Never shown to the reader. */
export const FINE_PRINT_MARK = "[fine] ";

/** A paragraph set as fine print. */
export function finePrint(text: string): string {
  return `${FINE_PRINT_MARK}${text}`;
}

/** Fine-print paragraphs after every other paragraph, in their order: an email reads idea, button, fine print. */
export function finePrintLast(text: string): string {
  const paragraphs = text.split(/\n{2,}/);
  const fine = paragraphs.filter((paragraph) => paragraph.startsWith(FINE_PRINT_MARK));
  if (!fine.length) return text;
  return [...paragraphs.filter((paragraph) => !paragraph.startsWith(FINE_PRINT_MARK)), ...fine].join("\n\n");
}

/** Marks a paragraph as questions for the reader (see the module comment). Never shown to the reader. */
const ASK_MARK = "[ask] ";

/** Questions the reader answers by replying, set apart from the rest of the email. */
export function askPanel(heading: string, questions: string[], how: string): string {
  return ASK_MARK + [heading, ...questions.map((question, index) => `${index + 1}. ${question}`), how].join("\n");
}

/** The text part: layout marks removed. */
export function withoutLayoutMarks(text: string): string {
  return text.split(FINE_PRINT_MARK).join("").split(ASK_MARK).join("");
}

/**
 * "Hi Dana," or plain "Hi,". Site records store "there" as a placeholder
 * first name when the form left it blank; nobody is greeted by it.
 */
export function emailGreeting(firstName?: string | null): string {
  const name = String(firstName ?? "").trim().split(/\s+/)[0] ?? "";
  return name && name.toLowerCase() !== "there" && name !== "—" ? `Hi ${name},` : "Hi,";
}

const TEXT_FOOTER_MARKER = "\n\n--\n";

/**
 * The one line every email carrying the site's private job link (the owner link, which opens the job without a password)
 * says, once, just above the link (finding G-07, owner 2026-11-29).
 */
export const SITE_PRIVATE_LINK_LINE = "This link opens your job without a password, so please don't forward it.";

// The site's colours (`BRAND.colors`, the `--site-*` tokens): ink text and an ink button with light text on a white card,
// on the paper ground. The orange is only in the logo: it is about 3:1 on white, too faint for text.
const INK = BRAND.colors.ink;
const MUTED = "#5b5e5a";
const LINK = BRAND.colors.ink;
const PAPER = BRAND.colors.paper;
const CARD = "#ffffff";
const RULE = "#dedbd2";
const FONT = "'Schibsted Grotesk','Helvetica Neue',Helvetica,Arial,sans-serif";
// The logo as two PNGs (Gmail shows no SVG), both painted on the card's white so in a dark mail client they read as one
// white label; written by `scripts/brand/render-assets.mjs` at 2x. The mark's image is its 36 px box; the name's image
// carries the gap to the mark and the name, as wide as the name needs (EMAIL_WORDMARK_WIDTH, from the logo's geometry)
// by 36. Mail clients that block images show the name's alt text, set in the old text style, and the complete message.
const LOGO_URL = `${BRAND.origin}${BRAND.emailMarkPath}`;
const WORDMARK_URL = `${BRAND.origin}${BRAND.emailWordmarkPath}`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const URL_PATTERN = /https:\/\/[^\s<>"')\]]+/g;

function linkify(escaped: string): string {
  return escaped.replace(URL_PATTERN, (url) => {
    const trimmed = url.replace(/[.,;:]+$/, "");
    const rest = url.slice(trimmed.length);
    return `<a class="email-link" href="${trimmed}" style="color:${LINK};text-decoration:underline;overflow-wrap:anywhere;word-break:break-word;">${trimmed}</a>${rest}`;
  });
}

function isBareUrl(paragraph: string): boolean {
  return /^https:\/\/\S+$/.test(paragraph.trim());
}

function buttonHtml(label: string, url: string): string {
  const safeUrl = escapeHtml(url);
  return `<table class="email-button" role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 12px;"><tr><td align="center" bgcolor="${INK}" style="background:${INK};border-radius:5px;mso-padding-alt:14px 24px;">`
    + `<a class="email-button-link" href="${safeUrl}" style="display:block;border:1px solid ${INK};border-radius:5px;padding:14px 24px;font-family:${FONT};font-size:16px;line-height:22px;font-weight:700;color:#ffffff;text-align:center;text-decoration:none;mso-padding-alt:0;">${escapeHtml(label)}</a>`
    + "</td></tr></table>"
    // The address itself, which can be copied when the button does not work (the text part carries it too).
    + `<p class="email-muted" style="margin:0 0 24px;font-family:${FONT};font-size:12px;line-height:1.6;color:${MUTED};overflow-wrap:anywhere;word-break:break-word;">If the button doesn't work, copy this link: `
    + `<a class="email-link" href="${safeUrl}" style="color:${LINK};text-decoration:underline;overflow-wrap:anywhere;word-break:break-word;">${safeUrl}</a></p>`;
}

function askHtml(paragraph: string): string {
  const [heading, ...lines] = paragraph.split("\n").map((line) => linkify(escapeHtml(line)));
  const font = `font-family:${FONT};color:${INK};overflow-wrap:anywhere;word-break:break-word;`;
  const rows = lines.map((line) => {
    const question = line.match(/^(\d+\.) (.+)$/);
    return question
      ? `<tr><td class="email-copy" width="24" valign="top" style="padding:0 0 10px;${font}font-size:17px;line-height:1.5;">${question[1]}</td>`
        + `<td class="email-copy" valign="top" style="padding:0 0 10px;${font}font-size:17px;line-height:1.5;">${question[2]}</td></tr>`
      : `<tr><td class="email-copy" colspan="2" style="padding:6px 0 0;${font}font-size:16px;line-height:1.5;font-weight:700;">${line}</td></tr>`;
  }).join("");
  return `<table class="email-ask" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 28px;"><tr>`
    + `<td class="email-ask-panel" bgcolor="${PAPER}" style="background:${PAPER};border:1px solid ${RULE};border-radius:5px;padding:20px 22px;">`
    + `<h2 class="email-copy" style="margin:0 0 14px;${font}font-size:20px;line-height:1.3;font-weight:700;">${heading}</h2>`
    + `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${rows}</table></td></tr></table>`;
}

function paragraphHtml(paragraph: string): string {
  if (paragraph.startsWith(ASK_MARK)) return askHtml(paragraph.slice(ASK_MARK.length));
  if (paragraph.startsWith(FINE_PRINT_MARK)) {
    const fine = paragraph.slice(FINE_PRINT_MARK.length).split("\n").map((line) => linkify(escapeHtml(line))).join("<br />");
    return `<p class="email-muted email-fine" style="margin:0 0 16px;font-family:${FONT};font-size:13px;line-height:1.55;color:${MUTED};overflow-wrap:anywhere;word-break:break-word;">${fine}</p>`;
  }
  const lines = paragraph.split("\n");
  if (lines.every((line) => /^\s*- /.test(line))) {
    const items = lines
      .map((line) => `<li style="margin:0 0 6px;">${linkify(escapeHtml(line.replace(/^\s*- /, "")))}</li>`)
      .join("");
    return `<ul class="email-copy" style="margin:0 0 20px;padding-left:20px;font-family:${FONT};font-size:16px;line-height:1.65;color:${INK};">${items}</ul>`;
  }
  const body = lines.map((line) => linkify(escapeHtml(line))).join("<br />");
  return `<p class="email-copy" style="margin:0 0 20px;font-family:${FONT};font-size:16px;line-height:1.65;color:${INK};overflow-wrap:anywhere;word-break:break-word;">${body}</p>`;
}

/** The body as HTML blocks, following the rules in the module comment. */
export function textToEmailHtml(text: string): string {
  const paragraphs = finePrintLast(text.replace(/\r\n/g, "\n")).replace(/\r\n/g, "\n").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const blocks: string[] = [];
  for (let index = 0; index < paragraphs.length; index += 1) {
    const paragraph = paragraphs[index];
    const next = paragraphs[index + 1];
    // "Label:\nhttps://…" in one paragraph, the shape most templates use.
    const inline = paragraph.match(/^([^\n]{1,60}):\n(https:\/\/\S+)$/);
    if (inline) {
      blocks.push(buttonHtml(inline[1], inline[2]));
      continue;
    }
    if (next && isBareUrl(next) && /^[^\n]{1,60}:$/.test(paragraph)) {
      blocks.push(buttonHtml(paragraph.slice(0, -1), next.trim()));
      index += 1;
      continue;
    }
    if (isBareUrl(paragraph)) {
      blocks.push(buttonHtml("Open your job page", paragraph.trim()));
      continue;
    }
    blocks.push(paragraphHtml(paragraph));
  }
  return blocks.join("\n");
}

/** The text before a footer the template carries itself (a commercial footer, for one): the HTML part draws its own. */
function withoutTextFooter(text: string): string {
  const at = text.replace(/\r\n/g, "\n").indexOf(TEXT_FOOTER_MARKER);
  return at === -1 ? text : text.replace(/\r\n/g, "\n").slice(0, at);
}

/** The same identity footer the HTML part carries, for the text part. */
export function withTextFooter(text: string): string {
  text = withoutLayoutMarks(finePrintLast(text));
  if (text.includes(TEXT_FOOTER_MARKER)) return text;
  return `${text.trimEnd()}${TEXT_FOOTER_MARKER}${COMPANY_POSTAL_LINE}\n${BRAND.origin}`;
}

export function renderBrandedEmailHtml(params: {
  subject: string;
  text: string;
  /** Shown instead of the default "Questions? Reply to this email…" line. */
  footerNote?: string;
  unsubscribeUrl?: string | null;
}): string {
  const footerNote = params.footerNote
    ?? `Questions? Reply to this email or write to ${COMPANY.emails.hello}.`;
  const unsubscribe = params.unsubscribeUrl
    ? `<br /><a class="email-muted" href="${escapeHtml(params.unsubscribeUrl)}" style="color:${MUTED};text-decoration:underline;">Unsubscribe</a>`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <meta name="supported-color-schemes" content="light dark" />
    <title>${escapeHtml(params.subject)}</title>
    <style>
      table { border-collapse: separate; border-spacing: 0; }
      @media only screen and (max-width: 480px) {
        .email-outer { padding:24px 12px !important; }
        .email-brand { padding:24px 22px 0 !important; }
        .email-content { padding:24px 22px 8px !important; }
        .email-heading { font-size:23px !important; }
        .email-button { width:100% !important; }
      }
      @media (prefers-color-scheme: dark) {
        .email-background { background:#121312 !important; }
        .email-card { background:${INK} !important; border-color:#3a3d3b !important; }
        .email-copy, .email-heading, .email-wordmark { color:${PAPER} !important; }
        .email-muted { color:#b9bbb6 !important; }
        .email-link { color:${BRAND.colors.mid} !important; }
        .email-ask-panel { background:#121312 !important; border-color:#3a3d3b !important; }
        .email-button td { background:${PAPER} !important; }
        .email-button-link { background:${PAPER} !important; border-color:${PAPER} !important; color:${INK} !important; }
      }
    </style>
  </head>
  <body class="email-background" style="margin:0;padding:0;background:${PAPER};-webkit-text-size-adjust:100%;">
    <table class="email-background" role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${PAPER}" style="background:${PAPER};">
      <tr>
        <td class="email-outer" align="center" style="padding:40px 16px;">
          <!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;table-layout:fixed;">
            <tr>
              <td class="email-card" bgcolor="${CARD}" style="background:${CARD};border:1px solid ${RULE};border-radius:5px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="table-layout:fixed;">
                  <tr>
                    <td class="email-brand" style="padding:32px 32px 0;">
                      <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
                        <td width="36" valign="middle"><img src="${LOGO_URL}" alt="" width="36" height="36" style="display:block;width:36px;height:36px;border:0;border-radius:3px 0 0 3px;" /></td>
                        <td class="email-wordmark" valign="middle" style="font-family:${FONT};font-size:24px;line-height:36px;font-weight:700;letter-spacing:-1px;color:${INK};"><img src="${WORDMARK_URL}" alt="${escapeHtml(BRAND.name)}" width="${EMAIL_WORDMARK_WIDTH}" height="${EMAIL_LOGO_HEIGHT}" style="display:block;width:${EMAIL_WORDMARK_WIDTH}px;height:${EMAIL_LOGO_HEIGHT}px;border:0;border-radius:0 3px 3px 0;" /></td>
                      </tr></table>
                    </td>
                  </tr>
                  <tr>
                    <td class="email-content" style="padding:28px 32px 12px;">
                      <h1 class="email-heading" style="margin:0 0 24px;font-family:${FONT};font-size:26px;line-height:1.25;font-weight:700;letter-spacing:-0.6px;color:${INK};overflow-wrap:anywhere;">${escapeHtml(params.subject)}</h1>
                      ${textToEmailHtml(withoutTextFooter(params.text))}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="email-muted" style="padding:24px 4px 0;font-family:${FONT};font-size:12px;line-height:1.7;color:${MUTED};">
                ${escapeHtml(footerNote)}<br />
                ${escapeHtml(COMPANY_POSTAL_LINE)}${unsubscribe}
              </td>
            </tr>
          </table>
          <!--[if mso]></td></tr></table><![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/** Both parts of a customer email from one plain-text template. */
export function brandedEmail(params: {
  subject: string;
  text: string;
  footerNote?: string;
  unsubscribeUrl?: string | null;
}): { text: string; html: string } {
  return {
    text: withTextFooter(params.text),
    html: renderBrandedEmailHtml(params),
  };
}
