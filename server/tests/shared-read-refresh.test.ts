// @vitest-environment node
/** `sharedRead.refresh`: a new answer read beside the kept one, never served past its time and never over a `forget`. */
import { expect, it } from "vitest";
import { sharedRead } from "../utils/sharedRead";

function counted() {
  let calls = 0, fail = false;
  const shared = sharedRead(async () => { calls += 1; if (fail) throw new Error("read failed"); return calls; }, 1000);
  return { shared, failNext: (value: boolean) => { fail = value; } };
}

it("swaps the new answer in, timed from when its read began", async () => {
  const { shared } = counted();
  expect(await shared.get(0)).toBe(1);
  await shared.refresh(900);
  expect(await shared.get(1500)).toBe(2);
  expect(await shared.get(1900)).toBe(3);
});

it("keeps the old answer only as long as it was to be kept when the refresh fails", async () => {
  const { shared, failNext } = counted();
  await shared.get(0);
  failNext(true);
  await expect(shared.refresh(900)).rejects.toThrow("read failed");
  expect(await shared.get(999)).toBe(1);
  await expect(shared.get(1000)).rejects.toThrow("read failed");
});

it("drops an answer whose read began before a forget, or before a newer read", async () => {
  const { shared } = counted();
  await shared.get(0);
  const forgotten = shared.refresh(500);
  shared.forget();
  await forgotten;
  expect(await shared.get(600)).toBe(3);
  const older = shared.refresh(500);
  await older;
  expect(await shared.get(700)).toBe(3);
});
