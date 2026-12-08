import { describe, expect, it } from "vitest";
import { singleFlightSaves } from "@/lib/singleFlightSaves";

const gate = () => { let open!: () => void; const promise = new Promise<void>(resolve => { open = resolve; }); return { promise, open }; };

describe("singleFlightSaves", () => {
  it("runs one save at a time, in the order the questions were first tapped", async () => {
    const line = singleFlightSaves();
    const log: string[] = [];
    let running = 0, most = 0;
    const save = (name: string) => async () => { running += 1; most = Math.max(most, running); log.push(name); await Promise.resolve(); running -= 1; };
    await Promise.all([line.push("timing", save("timing")), line.push("funding", save("funding")), line.push("decider", save("decider"))]);
    expect(log).toEqual(["timing", "funding", "decider"]);
    expect(most).toBe(1);
    expect(line.busy()).toBe(false);
  });

  it("lets a newer tap replace the one waiting, never the one running", async () => {
    const line = singleFlightSaves();
    const log: string[] = [];
    const hold = gate();
    const first = line.push("timing", async () => { log.push("timing:asap"); await hold.promise; });
    line.push("funding", async () => { log.push("funding:planned"); });
    line.push("funding", async () => { log.push("funding:approved"); });
    line.push("timing", async () => { log.push("timing:this_year"); });
    hold.open();
    await first;
    expect(log).toEqual(["timing:asap", "funding:approved", "timing:this_year"]);
  });

  it("goes on after a save that throws", async () => {
    const line = singleFlightSaves();
    const log: string[] = [];
    await Promise.all([line.push("a", async () => { throw new Error("no"); }), line.push("b", async () => { log.push("b"); })]);
    expect(log).toEqual(["b"]);
  });
});
