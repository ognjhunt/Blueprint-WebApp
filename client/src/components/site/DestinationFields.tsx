import { DESTINATION_NOTICE, DESTINATION_PERMISSION, type Destination } from "@/lib/taskUpdates";

export function destinationFrom(fields: FormData): Destination {
  const str = (key: string) => String(fields.get(key) ?? "").trim();
  const yesNo = (key: string) => str(key) ? str(key) === "yes" : undefined;
  return { name: str("receiver"), contact: str("receiverContact"), address: str("deliveryAddress"), hours: str("deliveryHours"), spot: str("spot"),
    doorInches: Number(str("doorInches")) || undefined, power: yesNo("power"), internet: yesNo("internet"), permission: DESTINATION_PERMISSION };
}

/** After somebody asked about a setup: who receives it and where it goes. Optional, and never an order. */
export function DestinationFields({ busy }: { busy: boolean }) {
  const text = (name: string, label: string, maxLength: number, placeholder?: string) => <label>{label}
    <input className="bare-input" name={name} required maxLength={maxLength} placeholder={placeholder} />
  </label>;
  const yesNo = (name: string, label: string) => <label>{label}
    <select className="bare-select" name={name}><option value="">Not sure</option><option value="yes">Yes</option><option value="no">No</option></select>
  </label>;
  return <div className="dj-match-card dj-match-body" role="group" aria-labelledby="destination-title" data-measure-ignore="">
    <h3 id="destination-title">Where would it go?</h3>
    <p>Optional. It helps us check that the setup fits. This isn’t an order.</p>
    {text("receiver", "Who receives it?", 100, "Name")}
    {text("receiverContact", "Their phone or email", 120)}
    {text("deliveryAddress", "Delivery address", 300, "Street, city, state and ZIP code")}
    {text("deliveryHours", "When can it be delivered?", 200, "Weekdays, 8 am to 3 pm")}
    {text("spot", "Where exactly will it stand?", 300, "Packing area, next to the second table")}
    <label>Narrowest door on the way in, in inches (optional)
      <input className="bare-input" name="doorInches" type="number" min="1" max="500" step="any" inputMode="decimal" />
    </label>
    <div className="dj-match-pair">
      {yesNo("power", "Power outlet there?")}
      {yesNo("internet", "Internet there?")}
    </div>
    <p className="dj-watch-privacy">{DESTINATION_NOTICE}</p>
    <button type="submit" className="dj-chip dj-chip-solid" disabled={busy}>{busy ? "Saving…" : "Save these details"}</button>
  </div>;
}
