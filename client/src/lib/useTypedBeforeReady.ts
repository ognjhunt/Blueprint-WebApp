import { useLayoutEffect, type RefObject } from "react";

/**
 * A prerendered page takes typing before its script runs. A field React holds the value of starts empty, and its next
 * draw would write that over what was typed: what is in the field when React arrives is taken up as its value
 * (`LocationAutocomplete` does the same for the address).
 */
export function useTypedBeforeReady(field: RefObject<HTMLInputElement | HTMLTextAreaElement | null>, take: (typed: string) => void) {
  useLayoutEffect(() => {
    const typed = field.current?.value;
    if (typed) take(typed);
    // Once, as React arrives: later the field's value is React's own.
  }, []);
}
