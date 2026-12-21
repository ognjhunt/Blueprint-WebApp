import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TextAlertsRow } from "@/components/site/TextAlertsRow";

it("does not go back to the code step when a read taken before the code was confirmed lands", async () => {
  const view = (state: "off" | "code_sent" | "on") => ({ available: true as const, state });
  const row = (state: "off" | "code_sent", send = vi.fn(async () => new Response(JSON.stringify({ textAlerts: view("on") })))) =>
    <TextAlertsRow view={view(state)} title="Text alerts" statement="Text me." statementVersion="v1" send={send} />;
  const send = vi.fn(async () => new Response(JSON.stringify({ textAlerts: view("on") })));
  const page = render(row("off", send));
  fireEvent.change(page.container.querySelector("input")!, { target: { value: "415 555 0132" } });
  fireEvent.submit(page.container.querySelector("form")!);
  await vi.waitFor(() => expect(page.container.querySelector("input")).toBeNull());
  const on = page.container.textContent;
  page.rerender(row("code_sent", send));
  expect(screen.getByRole("region", { name: "Text alerts" }).textContent).toBe(on);
});
