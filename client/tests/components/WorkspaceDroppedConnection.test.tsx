/** A lost connection on a signed-in page showed the browser's own words ("Failed to fetch"). */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Frame, type WorkspaceQuery } from "@/components/workspace/WorkspaceUI";
import { WorkspaceSetup } from "@/components/workspace/WorkspaceSetup";
import { WorkspaceRequestError } from "@/lib/workspaceRequest";

const account = vi.hoisted(() => ({ query: {} as Record<string, unknown> }));
vi.mock("@/lib/workspace", async () => ({
  WorkspaceRequestError: (await import("@/lib/workspaceRequest")).WorkspaceRequestError,
  useWorkspaceAccountSetup: () => account.query,
}));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>, SignOutButton: () => null }));

const frame = (error: Error) => <Frame active="home" title="Home"
  query={{ error, data: undefined, isLoading: false, isFetching: false, needsSetup: false, refetch: vi.fn() } as unknown as WorkspaceQuery}>page</Frame>;

it.each([
  [new TypeError("Failed to fetch"), "We could not load your account. Please try again."],
  [new WorkspaceRequestError("The request took too long. Please try again.", 408), "The request took too long. Please try again."],
])("says %s plainly on a signed-in page", (error, said) => {
  render(frame(error));
  expect(screen.getByRole("alert")).toHaveTextContent(said);
  expect(document.body).not.toHaveTextContent("Failed to fetch");
});

it("says so plainly when the account cannot be read for setting up", () => {
  account.query = { error: new TypeError("Failed to fetch"), isLoading: false, isFetching: false, refetch: vi.fn() };
  render(<WorkspaceSetup />);
  expect(screen.getByRole("alert")).toHaveTextContent("We could not load your account. Please try again.");
  expect(document.body).not.toHaveTextContent("Failed to fetch");
});
