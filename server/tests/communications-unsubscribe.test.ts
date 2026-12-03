// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
// Sealed tokens the mocked `verifyUnsubscribeToken` opens: "sealed-ok" is the new-job email's footer link; "sealed-<scope>"
// is a link for that scope. Any other token does not open.
const SEALED_SCOPES: Record<string, string> = { "sealed-ok": "optional_updates", "sealed-all": "all",
  "sealed-growth_campaign": "growth_campaign", "sealed-lifecycle": "lifecycle" };
const ports = vi.hoisted(() => ({ get: null as any, post: null as any, record: vi.fn(),
  verify: vi.fn((token: string) => null as null | { email: string; scope: string }) }));
vi.mock("express", () => ({ Router: () => ({ get: (_path: string, handler: any) => { ports.get = handler; }, post: (_path: string, handler: any) => { ports.post = handler; } }) }));
vi.mock("../utils/email-suppression", () => ({ recordEmailSuppression: ports.record,
  OPTIONAL_UPDATES_EMAILS: "new-job emails and Blueprint updates", verifyUnsubscribeToken: ports.verify }));
import "../routes/email-preferences";
const response = () => { const res: any = { status: vi.fn(() => res), json: vi.fn(() => res), type: vi.fn(() => res), set: vi.fn(() => res), send: vi.fn(() => res) }; return res; };
beforeEach(() => {
  vi.clearAllMocks(); ports.record.mockResolvedValue({ persisted: true });
  ports.verify.mockImplementation((token: string) => token in SEALED_SCOPES ? { email: "ops@business.co", scope: SEALED_SCOPES[token] } : null);
});
describe("explicit public email opt-out", () => {
  it.each(["GET", "HEAD"])("displays confirmation for %s without changing suppression", async method => {
    const res = response(); await ports.get({ method, query: { token: "sealed-all" }, accepts: () => "html" }, res);
    expect(ports.record).not.toHaveBeenCalled(); expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith(expect.stringContaining('method="post" action="/api/growth/email/unsubscribe"'));
    expect(res.send).toHaveBeenCalledWith(expect.stringContaining('name="token" value="sealed-all"'));
    expect(res.send).toHaveBeenCalledWith(expect.stringContaining('name="confirmation" value="unsubscribe"'));
    expect(res.set).toHaveBeenCalledWith("Cache-Control", "no-store");
  });
  it("returns a read-only JSON confirmation requirement, never an unsubscribe receipt", async () => {
    const res = response(); await ports.get({ method: "GET", query: { token: "sealed-all" }, accepts: () => "json" }, res);
    expect(ports.record).not.toHaveBeenCalled(); expect(res.json).toHaveBeenCalledWith({ ok: true, confirmationRequired: true, email: "ops@business.co", scope: "all" });
  });
  it("escapes link metadata in the confirmation form", async () => {
    const res = response(); await ports.get({ method: "GET", query: { token: "sealed-all", campaignId: '\"><script>bad</script>', cadenceId: "a&b'" }, accepts: () => "html" }, res);
    const html = res.send.mock.calls[0][0];
    expect(html).not.toContain("<script>");
    expect(html).toContain('value="&quot;&gt;&lt;script&gt;bad&lt;/script&gt;"');
    expect(html).toContain('value="a&amp;b&#39;"'); expect(ports.record).not.toHaveBeenCalled();
  });
  it.each(["all", "growth_campaign", "lifecycle"])("records the deliberately confirmed %s scope its sealed link names", async scope => {
    const token = `sealed-${scope}`;
    const res = response(); await ports.post({ method: "POST", query: {}, body: { token, confirmation: "unsubscribe", campaignId: "campaign-1", cadenceId: "cadence-1" }, accepts: () => "json" }, res);
    expect(ports.record).toHaveBeenCalledWith({ email: "ops@business.co", scope, reason: "unsubscribe", source: "email_preferences_route", campaignId: "campaign-1", cadenceId: "cadence-1" });
    expect(res.status).toHaveBeenCalledWith(200); expect(res.json).toHaveBeenCalledWith({ ok: true, email: "ops@business.co", scope });
  });
  it.each(["missing", "token_mismatch"])("refuses %s confirmation without persistence", async kind => {
    const body: any = { token: "sealed-all", confirmation: "unsubscribe" };
    if (kind === "missing") delete body.confirmation;
    const query = kind === "token_mismatch" ? { token: "sealed-lifecycle" } : {};
    const res = response(); await ports.post({ method: "POST", query, body, accepts: () => "json" }, res);
    expect(res.status).toHaveBeenCalledWith(400); expect(ports.record).not.toHaveBeenCalled();
  });
  // Security audit, 2026-12-02: an address in the link is no proof of anything. Before, a POST naming any address with
  // the scope `all` stopped that address's offer requests, questions and offer notices, with no sign-in and no token.
  it.each(["all", "lifecycle", "growth_campaign", "optional_updates"])(
    "changes nothing for a link that names an address and the %s scope without a sealed token", async scope => {
      const post = response();
      await ports.post({ method: "POST", query: {}, body: { email: "victim@business.co", scope, confirmation: "unsubscribe" }, accepts: () => "json" }, post);
      expect(post.status).toHaveBeenCalledWith(400); expect(ports.record).not.toHaveBeenCalled();
      const page = response();
      await ports.get({ method: "GET", query: { email: "victim@business.co", scope }, accepts: () => "html" }, page);
      expect(page.status).toHaveBeenCalledWith(400); expect(ports.record).not.toHaveBeenCalled();
      expect(page.send).toHaveBeenCalledWith(expect.stringContaining("This unsubscribe link is incomplete. Use the link in your latest Blueprint email, or write to hello@tryblueprint.io."));
      expect(page.send.mock.calls[0][0]).not.toContain("victim@business.co");
    });
  // Launch copy (e-032 to e-035, f-104 to f-106): the page names the emails the link stops, never a scope's internal name,
  // and a browser is answered with a page, never raw JSON.
  it("names what the new-job email's link stops, and says it is done in the same words", async () => {
    const get = response(); await ports.get({ method: "GET", query: { token: "sealed-ok" }, accepts: () => "html" }, get);
    const page = get.send.mock.calls[0][0];
    expect(page).toContain("<h1>Unsubscribe from new-job emails and Blueprint updates?</h1><p>We'll stop sending them to ops@business.co.</p>");
    expect(page).toContain('value="unsubscribe">Unsubscribe</button>');
    expect(page).not.toMatch(/optional updates|opt-out|Confirm the preference/i);
    const post = response();
    await ports.post({ method: "POST", query: {}, body: { token: "sealed-ok", confirmation: "unsubscribe" }, accepts: () => "html" }, post);
    expect(post.type).toHaveBeenCalledWith("html");
    expect(post.send).toHaveBeenCalledWith(expect.stringContaining("<h1>You're unsubscribed. We won't send you new-job emails or Blueprint updates.</h1>"));
  });
  it.each(["all", "growth_campaign", "lifecycle"])("names a %s link plainly, by no internal name", async scope => {
    const res = response(); await ports.get({ method: "GET", query: { token: `sealed-${scope}` }, accepts: () => "html" }, res);
    const page = res.send.mock.calls[0][0], shown = page.slice(page.indexOf("<main>"), page.indexOf("<form"));
    expect(shown).toBe("<main><h1>Stop these emails from Blueprint?</h1><p>We'll stop sending this kind of email to ops@business.co. Nothing has changed yet.</p>\n      ");
    expect(shown).not.toContain(scope.replace("_", " "));
  });
  it("answers a browser with a page, not JSON, when the link is incomplete, changed or cannot be saved", async () => {
    const incomplete = response(); await ports.get({ method: "GET", query: {}, accepts: () => "html" }, incomplete);
    expect(incomplete.status).toHaveBeenCalledWith(400); expect(incomplete.json).not.toHaveBeenCalled();
    expect(incomplete.send).toHaveBeenCalledWith(expect.stringContaining("This unsubscribe link is incomplete. Use the link in your latest Blueprint email, or write to hello@tryblueprint.io."));
    const changed = response();
    await ports.post({ method: "POST", query: { token: "sealed-lifecycle" }, body: { token: "sealed-all", confirmation: "unsubscribe" }, accepts: () => "html" }, changed);
    expect(changed.status).toHaveBeenCalledWith(400); expect(changed.json).not.toHaveBeenCalled();
    expect(changed.send).toHaveBeenCalledWith(expect.stringContaining("This link changed. Open it again from the email."));
    ports.record.mockResolvedValue({ persisted: false }); const unsaved = response();
    await ports.post({ method: "POST", query: {}, body: { token: "sealed-all", confirmation: "unsubscribe" }, accepts: () => "html" }, unsaved);
    expect(unsaved.status).toHaveBeenCalledWith(503); expect(unsaved.json).not.toHaveBeenCalled();
    expect(unsaved.send).toHaveBeenCalledWith(expect.stringContaining("We couldn't save that just now. Open the link again shortly."));
  });
  it("reports unavailable persistence instead of claiming a confirmed opt-out succeeded", async () => {
    ports.record.mockResolvedValue({ persisted: false }); const res = response();
    await ports.post({ method: "POST", query: {}, body: { token: "sealed-all", confirmation: "unsubscribe" }, accepts: () => "json" }, res);
    expect(res.status).toHaveBeenCalledWith(503); expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ ok: false })); expect(res.send).not.toHaveBeenCalled();
  });
  it("takes the address and scope from the link's sealed token, and confirms with the token, not an address", async () => {
    const get = response(); await ports.get({ method: "GET", query: { token: "sealed-ok", email: "another@business.co", scope: "all" }, accepts: () => "html" }, get);
    const page = get.send.mock.calls[0][0];
    expect(page).toContain('name="token" value="sealed-ok"'); expect(page).not.toContain('name="email"');
    expect(page).toContain("We'll stop sending them to ops@business.co."); expect(ports.record).not.toHaveBeenCalled();
    const swapped = response();
    await ports.post({ method: "POST", query: { token: "sealed-ok" }, body: { token: "other", confirmation: "unsubscribe" }, accepts: () => "json" }, swapped);
    expect(swapped.status).toHaveBeenCalledWith(400); expect(ports.record).not.toHaveBeenCalled();
    const post = response();
    await ports.post({ method: "POST", query: {}, body: { token: "sealed-ok", email: "another@business.co", scope: "all", confirmation: "unsubscribe" }, accepts: () => "json" }, post);
    expect(ports.record).toHaveBeenCalledWith(expect.objectContaining({ email: "ops@business.co", scope: "optional_updates", reason: "unsubscribe" }));
    expect(post.status).toHaveBeenCalledWith(200);
  });
  it("refuses a token that does not open, without falling back to an address in the query", async () => {
    const res = response(); await ports.get({ method: "GET", query: { token: "forged", email: "ops@business.co" }, accepts: () => "html" }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.send).toHaveBeenCalledWith(expect.stringContaining("This unsubscribe link is incomplete."));
    const post = response();
    await ports.post({ method: "POST", query: {}, body: { token: "forged", email: "ops@business.co", scope: "all", confirmation: "unsubscribe" }, accepts: () => "json" }, post);
    expect(post.status).toHaveBeenCalledWith(400); expect(ports.record).not.toHaveBeenCalled();
  });
});
