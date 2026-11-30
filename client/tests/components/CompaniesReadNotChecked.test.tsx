import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CompaniesReadYourWords } from "@/components/site/SiteAnswer";
import { COMPANIES_READ_NOT_CHECKED, COMPANIES_READ_PENDING } from "@/lib/companiesRead";

/**
 * F-10 (owner, 2026-11-29): words the name check failed to read three times are said so on the site's page, with a hint
 * to reword them, in place of "being prepared"; before that, the line the page always had.
 */
describe("what companies read, after the name check failed three times", () => {
  it("says the words could not be checked yet and rewording may help, for the sentence and the success rule", () => {
    render(<CompaniesReadYourWords view={{ sentence: { pending: true, checkFailed: true }, successRule: { pending: true, checkFailed: true } }} />);
    const read = screen.getByRole("region", { name: "What companies read" });
    expect(within(read).getAllByText(COMPANIES_READ_NOT_CHECKED)).toHaveLength(2);
    expect(within(read).queryByText(COMPANIES_READ_PENDING)).toBeNull();
    expect(COMPANIES_READ_NOT_CHECKED).toBe("We could not check these words yet. Companies do not see them. Rewording may help.");
  });

  it("before that, says the words are being prepared", () => {
    render(<CompaniesReadYourWords view={{ sentence: { pending: true }, successRule: { pending: true, checkFailed: true } }} />);
    const read = screen.getByRole("region", { name: "What companies read" });
    expect(within(read).getByText(COMPANIES_READ_PENDING)).toBeVisible();
    expect(within(read).getByText(COMPANIES_READ_NOT_CHECKED)).toBeVisible();
  });
});
