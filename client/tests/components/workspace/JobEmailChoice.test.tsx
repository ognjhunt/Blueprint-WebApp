import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UpdatePreferencesForm } from "@/components/workspace/UpdatePreferencesForm";
import type { UpdatePreferences } from "@/types/updatePreferences";

/**
 * Settings lets a deployment company narrow its new-job emails (owner-approved, 2026-11-30; finding C-18): "Every new job"
 * (the default) or "Only jobs that fit my deployment offer", and "Daily digest instead of one email per job". Without a
 * published offer it gets every job, and the form says so under the choice.
 */
const stored: UpdatePreferences = { newsletter: false, newJobAlerts: true, source: "settings", updatedAtIso: "2026-11-19T10:00:00.000Z",
  version: "optional-updates-v3" };

describe("which new jobs a company is emailed about", () => {
  it("defaults to every new job and one email per job, and saves the choice it sees", () => {
    const save = vi.fn();
    render(<UpdatePreferencesForm preferences={stored} pending={false} save={save} jobEmails offerPublished />);
    expect(screen.getByRole("group", { name: "Which new jobs" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Every new job" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Daily digest instead of one email per job" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Only jobs that fit my deployment offer" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Daily digest instead of one email per job" }));
    fireEvent.click(screen.getByRole("button", { name: "Save email choices" }));
    expect(save).toHaveBeenCalledWith({ newsletter: false, newJobAlerts: true, jobEmailJobs: "fits_offer", jobEmailDigest: true });
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("reads a saved choice back, and says a company with no published offer gets every job, with the way to publish one", () => {
    render(<UpdatePreferencesForm preferences={{ ...stored, jobEmailJobs: "fits_offer", jobEmailDigest: true }} pending={false} save={vi.fn()}
      jobEmails offerPublished={false} />);
    expect(screen.getByRole("radio", { name: "Only jobs that fit my deployment offer" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Daily digest instead of one email per job" })).toBeChecked();
    expect(screen.getByRole("note")).toHaveTextContent("You have no published deployment offer, so we email you about every new job until you publish one.");
    expect(screen.getByRole("link", { name: "Publish your deployment offer" })).toHaveAttribute("href", "/settings/deployment-offer");
  });

  it("shows a site none of it", () => {
    render(<UpdatePreferencesForm preferences={stored} pending={false} save={vi.fn()} jobEmails={false} />);
    expect(screen.queryByRole("group", { name: "Which new jobs" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Daily digest instead of one email per job" })).toBeNull();
  });
});
