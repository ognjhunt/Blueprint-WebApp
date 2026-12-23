// @vitest-environment node
/**
 * Every customer email leaves in one branded layout, built from the plain-text
 * template, and never greets anyone as "there" or points at a dead page.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { BRAND } from "../../client/src/data/brand";
import { EMAIL_WORDMARK_WIDTH } from "../../client/src/components/site/brandDrawing";
import { CUSTOMER_JOB_EMAIL_IDENTITY, EMAIL_SIGN_OFF, askPanel, brandedEmail, emailGreeting, finePrint, textToEmailHtml, withTextFooter } from "../utils/emailLayout";

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/public");
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("the branded email layout", () => {
  it("turns a labelled link into a button and escapes template text", () => {
    const html = textToEmailHtml("Hi <b>Dana</b>,\n\nOpen your job:\nhttps://tryblueprint.io/capture-upload/abc");
    expect(html).toContain("Hi &lt;b&gt;Dana&lt;/b&gt;,");
    expect(html).toContain('href="https://tryblueprint.io/capture-upload/abc"');
    expect(html).toContain(">Open your job</a>");
    expect(html).not.toContain("Open your job:");
  });

  it("renders dash lines as a list and links inline URLs", () => {
    const html = textToEmailHtml("Missing views:\n\n- the left bench\n- the exit door\n\nSee https://tryblueprint.io/pricing.");
    expect(html).toMatch(/<ul[^>]*><li[^>]*>the left bench<\/li><li[^>]*>the exit door<\/li><\/ul>/);
    expect(html).toMatch(/<a\b[^>]*href="https:\/\/tryblueprint.io\/pricing"/);
  });

  it("gives both parts the same company identity", () => {
    const message = brandedEmail({ subject: "s", text: "Body." });
    expect(message.text).toBe("Body.\n\n--\nFullshift Robotics · 6801 Burnet Rd, Austin, TX 78757\nhttps://tryblueprint.io");
    expect(message.html).toContain("Fullshift Robotics · 6801 Burnet Rd, Austin, TX 78757");
    expect(withTextFooter(message.text)).toBe(message.text);
  });

  it("keeps the private link and security wording intact in both parts", () => {
    const url = `https://tryblueprint.io/capture-upload/${"signed-token_".repeat(35)}?role=owner&version=1`;
    const text = `It opens your site's job without a password, so please don't forward it.\n\nOpen your job:\n${url}\n\n— The Fullshift team`;
    const message = brandedEmail({ subject: "Your Fullshift job", text });
    expect(message.text).toBe(withTextFooter(text));
    expect(message.html).toContain("without a password, so please don&#39;t forward it.");
    // The visible fallback and button lead to the exact same owner-scoped URL.
    const links = [...message.html.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
    expect(links).toEqual([url.replace(/&/g, "&amp;"), url.replace(/&/g, "&amp;")]);
  });

  // e-031: under each button, the address itself, which a reader can copy when the button does not work.
  it("puts the address itself under each button", () => {
    const html = textToEmailHtml("Open your job:\nhttps://tryblueprint.io/capture-upload/abc");
    expect(html).toContain("If the button doesn't work, copy this link: ");
    expect(html).toMatch(/copy this link: <a [^>]*href="https:\/\/tryblueprint\.io\/capture-upload\/abc"[^>]*>https:\/\/tryblueprint\.io\/capture-upload\/abc<\/a><\/p>/);
    expect(html).not.toContain("use this link: ");
  });

  // e-008: a footer the template carries (the new-job email's commercial footer) stays in the text part only.
  it("keeps a template's own text footer out of the HTML part", () => {
    const text = "A site has posted a new job.\n\n--\nFullshift Robotics · 6801 Burnet Rd, Austin, TX 78757\n"
      + "Privacy: https://tryblueprint.io/privacy\nUnsubscribe from new-job emails and Fullshift updates: https://tryblueprint.io/api/growth/email/unsubscribe?email=a%40b.co";
    const message = brandedEmail({ subject: "New job on Fullshift", text, unsubscribeUrl: "https://tryblueprint.io/api/growth/email/unsubscribe?email=a%40b.co" });
    expect(message.text).toBe(text);
    expect(message.html).toContain("A site has posted a new job.");
    expect(message.html).not.toMatch(/Privacy: |Unsubscribe from |a%40b\.co<\/a>/);
    expect(message.html).toContain(">Unsubscribe</a>");
  });

  it("escapes the visible heading and footer and preserves optional unsubscribe", () => {
    const message = brandedEmail({
      subject: 'Received <script>alert("x")</script>',
      text: "Body.",
      footerNote: "Reply to <ops>.",
      unsubscribeUrl: "https://tryblueprint.io/email-preferences?token=existing&action=unsubscribe",
    });
    expect(message.html).toMatch(/<h1[^>]*>Received &lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;<\/h1>/);
    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("Reply to &lt;ops&gt;.");
    expect(message.html).toContain('href="https://tryblueprint.io/email-preferences?token=existing&amp;action=unsubscribe"');
    expect(message.html).toContain(">Unsubscribe</a>");
    expect(brandedEmail({ subject: "Receipt", text: "Body." }).html).not.toContain(">Unsubscribe</a>");
  });

  it("keeps sender identity and message readable independently of the logo", () => {
    const message = brandedEmail({ subject: "We received your walkthrough", text: "Your walkthrough arrived safely." });
    const withoutImages = message.html.replace(/<img\b[^>]*>/g, "");
    // The name is a PNG (Gmail shows no SVG) drawn at 2x; blocked images fall back to its alt text, the product's name. The
    // text part names the company behind it.
    expect(message.html).toMatch(new RegExp(`class="email-wordmark"[^>]*><img src="${escapeRegExp(BRAND.origin + BRAND.emailWordmarkPath)}" alt="${BRAND.name}" width="${EMAIL_WORDMARK_WIDTH}" height="36"`));
    expect(message.text).toContain("Fullshift Robotics");
    expect(withoutImages).toContain("Your walkthrough arrived safely.");
    expect(withoutImages).toContain("6801 Burnet Rd, Austin, TX 78757");
    expect(message.html).toContain(`src="${BRAND.origin}${BRAND.emailMarkPath}" alt="" width="36" height="36"`);
    // Every image the email asks for is a file the site serves.
    for (const [, src] of message.html.matchAll(/<img src="([^"]+)"/g))
      expect(existsSync(path.join(publicDir, src.slice(BRAND.origin.length))), src).toBe(true);
  });

  it("is in the brand's colours: an ink button with light text on a white card, on the paper ground", () => {
    const html = brandedEmail({ subject: "s", text: "Open your job:\nhttps://tryblueprint.io/capture-upload/abc" }).html;
    expect(html).toContain(`bgcolor="${BRAND.colors.ink}" style="background:${BRAND.colors.ink};`);
    expect(html).toMatch(/class="email-button-link"[^>]*color:#ffffff;/);
    expect(html).toContain(`<body class="email-background" style="margin:0;padding:0;background:${BRAND.colors.paper};`);
    expect(html).toContain('class="email-card" bgcolor="#ffffff"');
    // The orange is for the logo, never for words: it is about 3:1 on white.
    expect(html.toLowerCase()).not.toContain(BRAND.colors.accent.toLowerCase());
    // Dark mail clients: the button turns paper with ink words, links peach.
    expect(html).toContain(`.email-button-link { background:${BRAND.colors.paper} !important; border-color:${BRAND.colors.paper} !important; color:${BRAND.colors.ink} !important; }`);
    expect(html).toContain(`.email-link { color:${BRAND.colors.mid} !important; }`);
  });

  it("signs off as the product and sends from its name", () => {
    expect(EMAIL_SIGN_OFF).toBe(`— The ${BRAND.name} team`);
    expect(CUSTOMER_JOB_EMAIL_IDENTITY.fromName).toBe(BRAND.name);
  });

  it("never greets anyone by a placeholder", () => {
    expect(emailGreeting("Dana Smith")).toBe("Hi Dana,");
    expect(emailGreeting("there")).toBe("Hi,");
    expect(emailGreeting("")).toBe("Hi,");
    expect(emailGreeting(null)).toBe("Hi,");
  });
});

describe("the request confirmation", () => {
  it("is plain, links only to live pages, and carries no internal terms", async () => {
    const { requestConfirmationText } = await import("../routes/inbound-request");
    for (const buyerType of ["robot_team", "site_operator"]) {
      const text = requestConfirmationText({ firstName: "", buyerType });
      expect(text.startsWith("Hi,\n")).toBe(true);
      expect(text).toContain("https://tryblueprint.io/how-it-works");
      expect(text).not.toMatch(/\/product|\/proof|provider execution|rights clearance|boundar|there,/i);
      expect(text).not.toMatch(/cost|price|pay|evaluat/i);
    }
  });

  it("sets questions apart in a panel, numbered, and drops the mark from the text part", () => {
    const text = ["You’re in.", askPanel("Two quick questions", ["Do you run this work?", "Which <site>?"], "Just reply to this email.")].join("\n\n");
    const html = textToEmailHtml(text);
    expect(html).toMatch(/class="email-ask-panel"[\s\S]*<h2[^>]*>Two quick questions<\/h2>[\s\S]*>1\.<\/td><td[^>]*>Do you run this work\?<\/td>[\s\S]*>Which &lt;site&gt;\?<\/td>[\s\S]*font-weight:700;">Just reply to this email\.<\/td>/);
    expect(html).not.toContain("[ask]");
    expect(withTextFooter(text)).toContain("You’re in.\n\nTwo quick questions\n1. Do you run this work?\n2. Which <site>?\nJust reply to this email.");
  });

  // Bare bones (2026-11-11): a line the site must read but that is not the news is fine print, after the button.
  it("sets fine print small and muted after the button, and drops its mark from the text part", () => {
    const text = [finePrint("It does not certify performance or safety."), "Your answer is ready.", "See your answer:\nhttps://tryblueprint.io/capture-upload/abc"].join("\n\n");
    const html = textToEmailHtml(text);
    expect(html.indexOf("email-button")).toBeLessThan(html.indexOf("email-fine"));
    expect(html).toMatch(/class="email-muted email-fine" style="[^"]*font-size:13px[^"]*">It does not certify performance or safety\.<\/p>/);
    expect(html).not.toContain("[fine]");
    const message = brandedEmail({ subject: "Your answer", text });
    expect(message.text).not.toContain("[fine]");
    expect(message.text.startsWith("Your answer is ready.\n\nSee your answer:\nhttps://tryblueprint.io/capture-upload/abc\n\nIt does not certify performance or safety.")).toBe(true);
  });
});
