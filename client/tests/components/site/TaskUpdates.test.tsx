import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TaskUpdates } from "@/components/site/TaskUpdates";

vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (headers: object) => headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: object) => headers }));

let sent: any[];
beforeEach(() => {
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (_input: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ ok: true }), { status: 202 });
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-21T12:00:00Z"));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const form = () => render(<TaskUpdates task={{ kind: "palletizing", task: "Stack sealed cases.", source: "accepted" }} />);
function write(value: string) {
  fireEvent.click(screen.queryByRole("button", { name: "Edit update description" }) ?? screen.getByLabelText("Description for private updates"));
  fireEvent.change(screen.getByLabelText("Description for private updates"), { target: { value } });
}
async function send() {
  fireEvent.change(screen.getByLabelText("Email for updates"), { target: { value: "me@fixture.example" } });
  await act(async () => { fireEvent.submit(screen.getByLabelText("Email for updates").closest("form")!); });
}
const retry = () => fireEvent.click(screen.getByRole("button", { name: "Review answers or retry" }));

it("sends a description typed over two lines as one line", async () => {
  form();
  write("Stack sealed cases.\nWrap each pallet.");
  await send();
  expect(sent[0].task).toBe("Stack sealed cases. Wrap each pallet.");
});

it("says to wait when answers change right after a code was sent, which would not fit them", async () => {
  form();
  write("Stack sealed cases.");
  await send();
  retry();
  await send();
  expect(sent).toHaveLength(2);
  expect(screen.getByLabelText("Verification code")).toBeInTheDocument();
  retry();
  fireEvent.change(screen.getByLabelText("Job state (optional)"), { target: { value: "TX" } });
  await send();
  expect(sent).toHaveLength(2);
  expect(screen.getByRole("alert")).toHaveTextContent("Wait a minute, then send again.");
  vi.setSystemTime(new Date("2026-12-21T12:01:01Z"));
  await send();
  expect(sent).toHaveLength(3);
  expect(sent[2].state).toBe("TX");
});

it("puts the optional city with email and binds it to the verification request", async () => {
  form();
  const city = screen.getByLabelText("Job site city (optional)");
  expect(city).not.toBeRequired();
  fireEvent.change(city, { target: { value: "  Coeur   d’Alene " } });
  await send();
  expect(sent[0].city).toBe("Coeur d’Alene");
  retry();
  fireEvent.change(city, { target: { value: "Boise" } });
  await send();
  expect(sent).toHaveLength(1);
  expect(screen.getByRole("alert")).toHaveTextContent("Wait a minute");
});

it("accepts a blank city and explains how to correct invalid input", async () => {
  form();
  const city = screen.getByLabelText("Job site city (optional)");
  fireEvent.change(city, { target: { value: "21 Warehouse Road" } });
  await send();
  expect(sent).toHaveLength(0);
  expect(screen.getByRole("alert")).toHaveTextContent("Enter just the city name");
  fireEvent.change(city, { target: { value: "  " } });
  await send();
  expect(sent[0]).not.toHaveProperty("city");
});
