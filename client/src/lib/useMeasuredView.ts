import { useEffect, type RefObject } from "react";
import { CHOICES_CHANGED, currentChoices } from "./measurementConsent";
import { measure } from "./visitMetrics";

/** A mounted form may be hidden inside a closed details element. Only count
 * actual intersections in a foreground tab, without capturing any content. */
export function useMeasuredView(ref: RefObject<HTMLElement | null>, event: "result_visible" | "signup_shown" | "waitlist_shown", active: boolean) {
  useEffect(() => {
    const target = ref.current;
    if (!target || !active || typeof IntersectionObserver === "undefined") return;
    let visible = false, sent = false;
    function observe() {
      if (sent || !visible || document.hidden || !currentChoices().analytics) return;
      measure(event);
      sent = true;
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.25;
      observe();
    }, { threshold: 0.25 });
    observer.observe(target);
    document.addEventListener("visibilitychange", observe);
    window.addEventListener(CHOICES_CHANGED, observe);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", observe);
      window.removeEventListener(CHOICES_CHANGED, observe);
    };
  }, [active, event, ref]);
}
