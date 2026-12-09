import { IF_IT_STOPS_LABEL, IF_IT_STOPS_PARTS, sanitizeIfItStops, type IfItStops } from "@/lib/ifItStops";

const PART_LABELS: Readonly<Record<keyof IfItStops, string>> = { answer: "A person answers", onSite: "On site", pay: "Pay while stopped" };
export const IF_IT_STOPS_NOT_STATED = "Not stated";

/**
 * "If it stops": three optional selects, each starting at "Not stated", then the sentences of its list. Holds no state of
 * its own; `onChange` gets only the parts chosen, or undefined when none is. No part is required.
 */
export function IfItStopsFields({ value, onChange, idPrefix = "if-it-stops", legend = IF_IT_STOPS_LABEL }: { value: IfItStops | undefined;
  onChange: (next: IfItStops | undefined) => void; idPrefix?: string;
  /** The group's name where it sits: "If a robot stops" among a company's standing statements (`standsBehind.ts`). */
  legend?: string }) {
  const set = (key: keyof IfItStops, code: string) => onChange(sanitizeIfItStops({ ...value, [key]: code || undefined }));
  return <fieldset className="if-it-stops-fields"><legend>{legend}</legend>
    {IF_IT_STOPS_PARTS.map(({ key, list }) => <label key={key} htmlFor={`${idPrefix}-${key}`}>{PART_LABELS[key]}
      <select id={`${idPrefix}-${key}`} value={value?.[key] ?? ""} onChange={event => set(key, event.target.value)}>
        <option value="">{IF_IT_STOPS_NOT_STATED}</option>
        {list.map(item => <option key={item.code} value={item.code}>{item.sentence}</option>)}
      </select></label>)}
  </fieldset>;
}
