import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { User } from "firebase/auth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stationImport, STATION_IMPORT_LIMIT } from "@/lib/companyStation";
import { PrivateStationSettings } from "@/components/workspace/PrivateStation";

const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/workspaceRequest", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/workspaceRequest")>(), workspaceRequest: send,
}));
const user = { uid: "owner" } as User;
const current = { version: 0, config: null, attachToReports: false };

beforeEach(() => { send.mockReset(); });
afterEach(cleanup);

describe("private station", () => {
  it("opens on demand, previews an export locally, then sends only reviewed fields with explicit opt-in", async () => {
    send.mockResolvedValueOnce(current).mockResolvedValueOnce({ version: 1, config: { robot: "Arm 3" }, attachToReports: true });
    render(<PrivateStationSettings user={user} />);
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Private station"));
    const picker = await screen.findByLabelText("Import setup (optional)");
    const exported = { robot: "Arm 3", serial: "ABC4567", network: "local", sdk: "v1.3", wristCamera: "Depth 42", token: "never" };
    fireEvent.change(picker, { target: { files: [new File([JSON.stringify(exported)], "inventory.json")] } });
    expect(await screen.findByText(/Unsupported fields were left out/)).toBeVisible();
    expect(screen.getByLabelText("Wrist camera")).toHaveValue("Depth 42");
    expect(send).toHaveBeenCalledTimes(1);
    const enable = screen.getByRole("checkbox");
    expect(enable).not.toBeChecked();
    fireEvent.click(enable);
    fireEvent.change(screen.getByLabelText("SDK and version"), { target: { value: "2.0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save station" }));
    expect(await screen.findByText("Station saved.")).toBeVisible();
    expect(send).toHaveBeenLastCalledWith(user, "/station", "PUT", { version: 0, attachToReports: true,
      config: { robot: "Arm 3", sdk: "2.0", wristCamera: "Depth 42" } }, expect.any(Object));
  });

  it("says beside the import that the company's own AI agent can write the file", async () => {
    send.mockResolvedValueOnce(current);
    render(<PrivateStationSettings user={user} />);
    fireEvent.click(screen.getByText("Private station"));
    await screen.findByLabelText("Import setup (optional)");
    expect(screen.getByRole("link", { name: "Fullshift Station folder" }).getAttribute("href")).toBe("https://github.com/ognjhunt/fullshift-station");
    expect(screen.getByText(/Tell it: “Give me the station file for the Fullshift website\.”/)).toBeTruthy();
  });

  it("requires confirmation to forget the saved station", async () => {
    send.mockResolvedValueOnce({ version: 2, config: { robot: "Model B" }, attachToReports: true })
      .mockResolvedValueOnce({ ...current, version: 3 });
    render(<PrivateStationSettings user={user} />);
    fireEvent.click(screen.getByText("Private station"));
    fireEvent.click(await screen.findByText("Remove station"));
    expect(send).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Remove all versions"));
    expect(await screen.findByText("Station and previous versions removed.")).toBeVisible();
    expect(send).toHaveBeenLastCalledWith(user, "/station", "PUT", { ...current, version: 2 }, expect.any(Object));
    expect(screen.getByLabelText("Robot model")).toHaveValue("");
  });

  it("ignores invalid or oversized files and never merges unknown JSON keys", () => {
    for (const value of ["null", "1", "[]", "{}", "bad", "a".repeat(STATION_IMPORT_LIMIT + 1),
      '{"robot":"example.com"}', '{"robot":"Serial 1245"}', '{"robot":{"name":"arm"}}']) {
      expect(stationImport(value)).toBeNull();
    }
    expect(stationImport('{"robot":"Model X","__proto__":{"attachToReports":true},"computer":"192.168.1.2"}'))
      .toEqual({ config: { robot: "Model X" }, omitted: 2 });
    expect(stationImport('{"robot":"Arm 7","computer":"Mac mini M4","sdk":"SN12345","controller":"AB-CD-EF-00-12-34"}'))
      .toEqual({ config: { robot: "Arm 7", computer: "Mac mini M4" }, omitted: 2 });
  });
});
