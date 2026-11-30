import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ProofCodeForm, ProofRefusal, SiteProofCodeContext } from "@/components/site/ProofCode";
import { DescribedJobStatus } from "@/components/site/DescribedJob";
import { PROOF_CODE_ASK, PROOF_CODE_BUTTON, PROOF_CODE_DONE, PROOF_CODE_FIELD, PROOF_CODE_PRESS_AGAIN, PROOF_CODE_PROMPT,
  PROOF_CODE_TOO_MANY } from "@/lib/jobLinkEmail";
import { SITE_PROOF_REQUIRED } from "@/lib/siteIntroductions";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/**
 * The 6-digit code from the job's link email (stress test S-2, owner-approved 2026-11-30): one field on the job page while
 * the job waits for its proof, and beside a press refused for lack of proof on a page that can take a code.
 */
describe("the 6-digit code", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is one field on the job page while the job waits for its poster's proof, and sends the digits", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));
    const onChanged = vi.fn();
    render(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, waiting: "proof", askers: 0 }} onChanged={onChanged} codeEntry />);
    const field = screen.getByLabelText(PROOF_CODE_PROMPT);
    expect(field).toHaveAttribute("autocomplete", "one-time-code");
    expect(field).toHaveAttribute("inputmode", "numeric");
    fireEvent.change(field, { target: { value: "482 913" } });
    fireEvent.click(screen.getByRole("button", { name: PROOF_CODE_BUTTON }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(PROOF_CODE_DONE));
    expect(calls).toEqual([{ url: "/api/site-task-brief/tok/email-code", body: { code: "482913" } }]);
    expect(onChanged).toHaveBeenCalled();
  });

  it("is not offered without the page's say-so, nor once the job is listed", () => {
    const { rerender } = render(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, waiting: "proof", askers: 0 }}
      onChanged={() => undefined} />);
    expect(screen.queryByLabelText(PROOF_CODE_PROMPT)).toBeNull();
    rerender(<DescribedJobStatus token="tok" view={{ posted: true, listed: true, askers: 0 }} onChanged={() => undefined} codeEntry />);
    expect(screen.queryByLabelText(PROOF_CODE_PROMPT)).toBeNull();
  });

  // X2-2 (owner-approved 2026-11-30): the job's first email was held back, so no code was ever sent; the tab offers what
  // it offers for a held email, and no code field.
  it("is not offered while the job's first email is held back, since no code was sent", () => {
    render(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, waiting: "proof", emailHeld: true, sentTo: "site@example.test",
      askers: 0 }} onChanged={() => undefined} codeEntry />);
    expect(screen.queryByLabelText(PROOF_CODE_PROMPT)).toBeNull();
    expect(screen.getByTestId("described-status")).not.toHaveTextContent(/6-digit code/);
    expect(screen.getByRole("button", { name: "Email me a new link" })).toBeVisible();
  });

  it("says the server's refusal as it comes", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false, code: "poster_code_too_many",
      error: PROOF_CODE_TOO_MANY }), { status: 429 })));
    render(<ProofCodeForm token="tok" onProven={() => undefined} />);
    fireEvent.change(screen.getByLabelText(PROOF_CODE_PROMPT), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: PROOF_CODE_BUTTON }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(PROOF_CODE_TOO_MANY));
  });

  it("beside a refused press: the sentence next to the code field where the page can take one, else the old sentence", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })));
    const onProven = vi.fn();
    const { unmount } = render(<SiteProofCodeContext.Provider value={{ token: "tok", offered: true, onProven }}>
      <ProofRefusal />
    </SiteProofCodeContext.Provider>);
    expect(screen.getByRole("alert")).toHaveTextContent(PROOF_CODE_ASK);
    expect(PROOF_CODE_ASK).toBe("Enter the 6-digit code from the email, or open its link.");
    const field = screen.getByLabelText(PROOF_CODE_FIELD);
    fireEvent.change(field, { target: { value: "482913" } });
    fireEvent.click(screen.getByRole("button", { name: PROOF_CODE_BUTTON }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(PROOF_CODE_PRESS_AGAIN));
    expect(onProven).toHaveBeenCalled();
    unmount();
    render(<ProofRefusal />);
    expect(screen.getByRole("alert")).toHaveTextContent(SITE_PROOF_REQUIRED);
    expect(within(document.body).queryByLabelText(PROOF_CODE_FIELD)).toBeNull();
  });
});
