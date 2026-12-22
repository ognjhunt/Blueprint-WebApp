import { createContext, useContext } from "react";
import { useLocationProperty } from "wouter/use-browser-location";
import { landingExample, adExamples, type AdExample } from "./campaignTags";

export const PrerenderExample = createContext<AdExample | undefined>(undefined);
const currentExample = () => landingExample(window.location.search);

export function useLandingExample() {
  const built = useContext(PrerenderExample);
  // On hydration start with what the server actually sent, even when a static
  // host served the ordinary homepage. Then follow the URL, including Back.
  return useLocationProperty(currentExample, () => {
    if (typeof document === "undefined") return built;
    const rendered = document.getElementById("root")?.dataset.homeExample;
    return adExamples.find(key => key === rendered);
  });
}
