import { appOrigin } from "./appOrigin";
import { BRAND } from "../../client/src/data/brand";
import { COMPANY, COMPANY_POSTAL_LINE } from "../../client/src/data/company";
import { EMAIL_WORDMARK_WIDTH } from "../../client/src/components/site/brandDrawing";

export type Story = {
  heading: string; finding: string; why: string; question: string;
  image: "packing" | "stacking" | "picking" | "research";
  company: string; url: string; date: string; grade: "demo" | "trial";
};
export type Note =
  | { type: "progress"; story: Story }
  | { type: "roundup"; month: string; items: Story[] }
  | { type: "welcome"; reference: string }
  | { type: "offer"; company: string; url: string; summary: string };

export const welcomeIntro = "We’ll check new robot offers against your job. If we find a fit, you’ll see the terms before you decide whether to meet the team.";
export const welcomeAsk = "Do you manage this work?";
export const replyPrompt = "If you’d like, tell us your role and the city where the work happens. Leave out street addresses and private details.";
export const stillLooking = "We’re still looking for a provider for your job.";
export const offerCaution = "Confirm staffing, minimums, local availability and output with the company. These are published terms, not a quote.";
export const privateNotice = "This private link works once for 24 hours. Don’t forward it.";
const { ink, deep, accent } = BRAND.colors;
const muted = "#505b58";
const font = "Arial,Helvetica,sans-serif";
const table = '<table role="presentation" border="0" cellspacing="0" cellpadding="0" width="100%" style="border-spacing:0;table-layout:fixed">';
const esc = (s: string) => s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const href = (s: string) => s.startsWith("https://") || s.startsWith("mailto:") ? esc(s) : "#";
const link = (url: string, title: string) => `<a href="${href(url)}" style="color:${ink};text-decoration:underline;text-underline-offset:3px;font-weight:600">${esc(title)}</a>`;
const small = (content: string) => `<div style="font:13px/19px ${font};color:${muted};margin-top:10px">${content}</div>`;
const line = (copy: string) => `<p style="font:16px/24px ${font};margin:0;color:${ink}">${esc(copy).replaceAll("\n","<br>")}</p>`;
const eyebrow = (copy: string) => `<div style="font:700 11px/16px ${font};color:${deep};text-transform:uppercase;letter-spacing:1.1px;margin-bottom:6px">${esc(copy)}</div>`;
const title = (copy: string, secondary = false) => {
  const tag = secondary ? "h2" : "h1";
  return `<${tag} style="font:700 ${secondary ? "23px/26px" : "32px/35px"} ${font};color:${ink};letter-spacing:-1.1px;margin:0">${esc(copy)}</${tag}>`;
};
const button = (url: string, text: string) =>
  `<table role="presentation" class="action" border="0" cellspacing="0" cellpadding="0" style="margin-top:18px"><tr><td bgcolor="${ink}" style="border-radius:7px;mso-padding-alt:13px 20px;text-align:center"><a href="${href(url)}" style="display:block;padding:13px 20px;font:700 15px/20px ${font};color:#fff;text-decoration:none">${esc(text)} &nbsp;→</a></td></tr></table>`;
const aside = (label: string, text: string) =>
  `<div style="margin-top:18px;padding:14px 16px;background:#faf6ed;border-left:3px solid ${accent}">${eyebrow(label)}${line(text)}</div>`;
const imageAlt = {
  packing: "Illustration of a robot lowering a bottle into a box with other products.",
  stacking: "Illustration of a robot stacking cartons on a pallet.",
  picking: "Illustration of a gripper lifting a bag into a tote.",
  research: "Illustration of a robot gripper under a magnifying glass.",
  welcome: "An envelope with a check mark.", offer: "A new offer in an envelope.",
};

// The only network images are public, shared Fullshift artwork. No query strings,
// third-party thumbnails, per-reader pixels, job descriptions or signup identifiers.
export function renderNote(note: Note, delivery?: {
  access?: string; manage: string; stop: string; unsubscribe: string;
}) {
  const origin = delivery ? BRAND.origin : "";
  const art = (name: keyof typeof imageAlt) =>
    `<img width="560" alt="${imageAlt[name]}" src="${origin}/brand/notes/${name}.png" style="width:100%;display:block;height:auto;border:0;color:${muted};font:14px/20px ${font}">`;
  const access = delivery?.access ?? "#";
  const label = {progress:"Job update",roundup:"Monthly roundup",welcome:"Waitlist",offer:"Provider offer"}[note.type];
  const block = (body:string, pad = "22px 30px") => `<tr><td class="pad" style="padding:${pad};overflow-wrap:anywhere">${body}</td></tr>`;
  const picture = (name: keyof typeof imageAlt) => `<tr><td>${art(name)}</td></tr>`;
  const source = (s: Story) => small(link(s.url,"Read the source") + " &nbsp;·&nbsp; " + esc(s.date));
  const grade = (s: Story) => s.grade === "trial" ? "Customer trial" : "Robot demo";
  let body: string;
  switch (note.type) {
    case "progress": {
      const s = note.story;
      body = picture(s.image) + block(
        eyebrow(grade(s)) + title(s.heading) + '<div style="height:12px"></div>' + line(s.finding) + source(s)
        + aside("What to test next", s.why + " " + s.question)
        + small(esc(stillLooking)) + button(access,"Review saved answers") + small(privateNotice));
      break;
    }
    case "welcome": {
      const reply = "mailto:" + COMPANY.emails.hello + "?subject=" + encodeURIComponent("My role · " + note.reference);
      body = picture("welcome") + block(title("You’re on the list.") + '<div style="height:12px"></div>' + line(welcomeIntro)
        + aside(welcomeAsk, replyPrompt) + button(reply,"Tell us about your role")
        + small("Or reply with " + esc(note.reference) + ". Remove the quoted email first.")
        + small(link(access,"View or edit your answers") + "<br>" + privateNotice));
      break;
    }
    case "offer": {
      body = picture("offer") + block(eyebrow("New terms") + title(note.company)
        + aside("Published offer",note.summary) + small(esc(offerCaution))
        + small(link(note.url,"View company profile")) + button(access,"Review this offer")
        + small("You can ask for an introduction after you review the offer. We haven’t shared your request. " + privateNotice));
      break;
    }
    case "roundup": {
      body = block(eyebrow(note.month) + title("Robots at work"), "8px 30px 20px")
        + note.items.map(s => picture(s.image) + block(eyebrow(grade(s)) + title(s.heading, true)
          + '<div style="height:10px"></div>' + line(s.finding) + source(s) + aside("Before a trial",s.question))).join("")
        + block(line("Ask about full shifts and local support before you plan a trial.") + button(appOrigin() + "/post","Check a job for free")
          + small("You can leave the monthly roundup and keep your job alerts."),"0 30px 26px");
    }
  }
  const footer = delivery ? `<div style="font:13px/21px ${font};color:${muted};text-align:center;padding:18px 14px">
    ${link(delivery.manage,"Manage updates")} &nbsp;·&nbsp; ${link(delivery.unsubscribe,"Unsubscribe")} &nbsp;·&nbsp; ${link("mailto:"+COMPANY.emails.hello,"Contact us")}
    <br>${esc(COMPANY_POSTAL_LINE)}
    <div style="margin-top:10px;font:12px/17px ${font}">Use this stop code to change subscriptions or delete your request.</div>
    <div style="font:12px/16px monospace;word-break:break-all;overflow-wrap:anywhere">${esc(delivery.stop)}</div></div>` : "";
  // A sandboxed staff preview uses this exact artwork and copy with no live links or recipients.
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${label}</title>
    <style>@media(max-width:520px){.outer{padding:0!important}.pad{padding-left:21px!important;padding-right:21px!important}.action{width:100%!important}h1{font-size:28px!important;line-height:31px!important}}</style></head>
    <body bgcolor="#f5f4ef" style="margin:0;padding:0;background:#f5f4ef;color:${ink};font-family:${font};-webkit-text-size-adjust:100%">
    ${table}<tr><td align="center" class="outer" style="padding:24px 12px 8px">
    <!--[if mso]><table role="presentation" width="560"><tr><td><![endif]-->
    <div style="max-width:560px;margin:auto;text-align:left">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="table-layout:fixed;background:#fff;border-collapse:collapse">
    ${block(`${table}<tr><td valign="middle" width="119"><img src="${origin}${BRAND.emailMarkPath}" alt="" width="27" height="27" style="vertical-align:middle"><img src="${origin}${BRAND.emailWordmarkPath}" alt="${esc(BRAND.name)}" width="${Math.round(EMAIL_WORDMARK_WIDTH*.75)}" height="27" style="vertical-align:middle"></td><td valign="middle" align="right" style="font:600 13px/17px ${font};color:${muted}">${label}</td></tr></table>`,"18px 30px")}
    ${body}</table>${footer}</div><!--[if mso]></td></tr></table><![endif]-->
    </td></tr></table></body></html>`;
  return delivery ? html : html.replace(/href="[^"]*"/g, "");
}
