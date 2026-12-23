// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StaffVisitTest } from "@/components/admin/StaffVisitTest";
import { adRegistry } from "@/lib/paidSource";
import { landingExample } from "@/lib/campaignTags";

it("offers a real link for each ad only after server acceptance and cookie persistence", async () => {
  const post = vi.fn(async (_path: string, _value: object) => true);
  render(<StaffVisitTest post={post} />);
  fireEvent.click(screen.getByText("Staff test mode"));
  fireEvent.click(screen.getByText("Start 30-minute test"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t confirm");
  expect(screen.queryByRole("link")).toBeNull();
  post.mockImplementation(async (_path, value) => {
    document.cookie = "enabled" in value && value.enabled ? "fs_staff_qa=signed; Path=/" : "fs_staff_qa=; Max-Age=0; Path=/";
    return true;
  });
  fireEvent.click(screen.getByText("Start 30-minute test"));
  await screen.findByRole("button", { name: "End test" });
  for (const row of adRegistry) {
    const link = screen.getByRole("link", { name: row.label }) as HTMLAnchorElement;
    expect(landingExample(link.search)).toBe(row.example);
    expect(link.search).not.toContain("signed");
  }
  fireEvent.click(screen.getByRole("button", { name: "End test" }));
  expect(await screen.findByText("Start 30-minute test")).toBeInTheDocument();
  expect(screen.queryByRole("link")).toBeNull();
  expect(post).toHaveBeenLastCalledWith("/api/admin/measurement/qa", { enabled: false });
});
