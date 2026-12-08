import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EmailMeACode, ProofCodeForm, ProofRefusal, SiteProofCodeContext } from "@/components/site/ProofCode";
import { DescribedJobStatus } from "@/components/site/DescribedJob";
import { EMAIL_ME_A_CODE, PROOF_CODE_ASK, PROOF_CODE_BUTTON, PROOF_CODE_DONE, PROOF_CODE_FIELD, PROOF_CODE_PROMPT,
  PROOF_CODE_TOO_MANY, codeAsked, proofCodeAsk } from "@/lib/jobLinkEmail";
import { SITE_PROOF_REQUIRED } from "@/lib/siteIntroductions";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/**
 * The 6-digit code from the job's link email (stress test S-2, owner-approved 2026-11-30; owner, 2026-12-02): asked for
 * where proof is needed, beside a press refused for lack of it (Accept, "Ask to meet", "Accept this offer"), with "Email me
 * a code" beside it, on any page without the job's proof. Never at the end of the taps or in the job's status.
 */
describe("the 6-digit code", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("takes the digits and sends them", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));
    const onProven = vi.fn();
    render(<ProofCodeForm token="tok" onProven={onProven} />);
    const field = screen.getByLabelText(PROOF_CODE_PROMPT);
    expect(field).toHaveAttribute("autocomplete", "one-time-code");
    expect(field).toHaveAttribute("inputmode", "numeric");
    fireEvent.change(field, { target: { value: "482 913" } });
    fireEvent.click(screen.getByRole("button", { name: PROOF_CODE_BUTTON }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(PROOF_CODE_DONE));
    expect(calls).toEqual([{ url: "/api/site-task-brief/tok/email-code", body: { code: "482913" } }]);
    expect(onProven).toHaveBeenCalled();
  });

  it("is not in the job's status, listed or not, proven poster or not", () => {
    const { rerender } = render(<DescribedJobStatus token="tok" view={{ posted: true, listed: true, unproven: true, askers: 0,
      sentTo: "site@example.test" }} onChanged={() => undefined} />);
    expect(screen.queryByLabelText(/6-digit code/)).toBeNull();
    rerender(<DescribedJobStatus token="tok" view={{ posted: true, listed: true, askers: 0 }} onChanged={() => undefined} />);
    expect(screen.queryByLabelText(/6-digit code/)).toBeNull();
  });

  it("says the server's refusal as it comes", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false, code: "poster_code_too_many",
      error: PROOF_CODE_TOO_MANY }), { status: 429 })));
    render(<ProofCodeForm token="tok" onProven={() => undefined} />);
    fireEvent.change(screen.getByLabelText(PROOF_CODE_PROMPT), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: PROOF_CODE_BUTTON }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(PROOF_CODE_TOO_MANY));
  });

  // Owner, 2026-12-02: "To accept, enter the 6-digit code we emailed to <address>", with "Email me a code".
  it("beside a refused press: what the code is for and where it went, the field and Email me a code; else the old sentence", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify({ ok: true }), { status: url.endsWith("/link-email") ? 202 : 200 });
    }));
    const onProven = vi.fn();
    const retry = vi.fn();
    const { unmount } = render(<SiteProofCodeContext.Provider value={{ token: "tok", offered: true, onProven, to: "site@example.test" }}>
      <ProofRefusal retry={retry} />
    </SiteProofCodeContext.Provider>);
    expect(screen.getByRole("alert")).toHaveTextContent("To accept, enter the 6-digit code we emailed to site@example.test.");
    fireEvent.click(screen.getByRole("button", { name: EMAIL_ME_A_CODE }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(codeAsked("site@example.test")));
    expect(calls).toEqual(["/api/site-task-brief/tok/link-email"]);
    const field = screen.getByLabelText(PROOF_CODE_FIELD);
    fireEvent.change(field, { target: { value: "482913" } });
    fireEvent.click(screen.getByRole("button", { name: PROOF_CODE_BUTTON }));
    await waitFor(() => expect(retry).toHaveBeenCalledTimes(1));
    expect(onProven).toHaveBeenCalled();
    expect(screen.queryByText(/press the button again/i)).toBeNull();
    unmount();
    render(<ProofRefusal retry={() => undefined} />);
    expect(screen.getByRole("alert")).toHaveTextContent(SITE_PROOF_REQUIRED);
    expect(within(document.body).queryByLabelText(PROOF_CODE_FIELD)).toBeNull();
  });

  it("carries out the refused press once after a correct code, and not after a wrong one", async () => {
    let ok = false;
    vi.stubGlobal("fetch", vi.fn(async () => ok ? new Response(JSON.stringify({ ok: true }), { status: 200 })
      : new Response(JSON.stringify({ ok: false, error: "That code is not right." }), { status: 403 })));
    const retry = vi.fn();
    render(<SiteProofCodeContext.Provider value={{ token: "tok", offered: true, onProven: () => undefined }}>
      <ProofRefusal retry={retry} />
    </SiteProofCodeContext.Provider>);
    fireEvent.change(screen.getByLabelText(PROOF_CODE_FIELD), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: PROOF_CODE_BUTTON }));
    await waitFor(() => expect(screen.getAllByRole("alert").some(node => /not right/.test(node.textContent ?? ""))).toBe(true));
    expect(retry).not.toHaveBeenCalled();
    ok = true;
    fireEvent.click(screen.getByRole("button", { name: PROOF_CODE_BUTTON }));
    await waitFor(() => expect(retry).toHaveBeenCalledTimes(1));
  });

  it("a code typed with no refused press keeps its own line", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })));
    render(<ProofCodeForm token="tok" onProven={() => undefined} />);
    fireEvent.change(screen.getByLabelText(PROOF_CODE_PROMPT), { target: { value: "482913" } });
    fireEvent.click(screen.getByRole("button", { name: PROOF_CODE_BUTTON }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(PROOF_CODE_DONE));
  });

  it("says Ask to meet for that press, no address where the page may not show it, and that no code went while one was held", () => {
    const { unmount } = render(<SiteProofCodeContext.Provider value={{ token: "tok", offered: true, onProven: () => undefined }}>
      <ProofRefusal action="meet" retry={() => undefined} />
    </SiteProofCodeContext.Provider>);
    expect(screen.getByRole("alert")).toHaveTextContent("To ask to meet, enter the 6-digit code we emailed you.");
    unmount();
    render(<SiteProofCodeContext.Provider value={{ token: "tok", offered: true, onProven: () => undefined, to: "site@example.test", held: true }}>
      <ProofRefusal retry={() => undefined} />
    </SiteProofCodeContext.Provider>);
    expect(screen.getByRole("alert")).toHaveTextContent(`To accept, press "${EMAIL_ME_A_CODE}" and enter the 6-digit code we email to site@example.test.`);
    expect(screen.getByRole("button", { name: EMAIL_ME_A_CODE })).toBeVisible();
    expect(PROOF_CODE_ASK).toBe(proofCodeAsk("accept", null));
  });

  it("Email me a code answers the same whether an email went or not, and says when it could not be sent", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    render(<EmailMeACode token="tok" />);
    fireEvent.click(screen.getByRole("button", { name: EMAIL_ME_A_CODE }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("We could not send that just now. Try again shortly."));
    expect(codeAsked(null)).toBe("We send the code only to the email address used for this job. Check your spam folder too.");
    expect(codeAsked("x@example.test")).not.toMatch(/on its way|sent you|will/i);
  });
});
