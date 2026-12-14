import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UpdatePreferencesForm } from "@/components/workspace/UpdatePreferencesForm";
import type { UpdatePreferences } from "@/types/updatePreferences";

/**
 * Settings lets a deployment company narrow its new-job emails (owner-approved, 2026-11-30; finding C-18): "Every new job"
 * (the default) or "Only jobs that fit my deployment offer", and "Daily digest instead of one email per job". Without a
 * published offer it gets every job, and the form says so under the choice. A third choice (2026-12-14): "Only jobs that
 * match my job preferences".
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
    expect(screen.getByRole("note")).toHaveTextContent("With no published offer, you get every new job.");
    expect(screen.getByRole("link", { name: "Publish your deployment offer" })).toHaveAttribute("href", "/settings/deployment-offer");
  });

  // The "first yes" design, section 4 (2026-12-14): a third choice beside the two, chosen for the company when it saves its
  // job preferences on Find jobs; with none saved it gets every job, and the form says so with the way to them.
  it("offers only jobs that match the company's job preferences beside the two choices, and saves it", () => {
    const save = vi.fn();
    render(<UpdatePreferencesForm preferences={stored} pending={false} save={save} jobEmails offerPublished preferencesSaved />);
    expect(screen.getAllByRole("radio").map(radio => radio.getAttribute("value"))).toEqual(["every", "fits_offer", "fits_preferences"]);
    fireEvent.click(screen.getByRole("radio", { name: "Only jobs that match my job preferences" }));
    expect(screen.queryByRole("note")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save email choices" }));
    expect(save).toHaveBeenCalledWith({ newsletter: false, newJobAlerts: true, jobEmailJobs: "fits_preferences", jobEmailDigest: false });
  });

  it("says a company with no job preferences saved gets every job, with the way to them", () => {
    render(<UpdatePreferencesForm preferences={{ ...stored, jobEmailJobs: "fits_preferences" }} pending={false} save={vi.fn()}
      jobEmails offerPublished={false} preferencesSaved={false} />);
    expect(screen.getByRole("radio", { name: "Only jobs that match my job preferences" })).toBeChecked();
    expect(screen.getByRole("note")).toHaveTextContent("With no job preferences saved, you get every new job.");
    expect(screen.getByRole("link", { name: "Set your job preferences" })).toHaveAttribute("href", "#job-preferences");
  });

  it("shows a site none of it", () => {
    render(<UpdatePreferencesForm preferences={stored} pending={false} save={vi.fn()} jobEmails={false} />);
    expect(screen.queryByRole("group", { name: "Which new jobs" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Daily digest instead of one email per job" })).toBeNull();
  });
});
