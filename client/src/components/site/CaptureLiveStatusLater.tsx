/**
 * The post form's live status line (`CaptureLiveStatus`), with its code apart from the form's: the form draws it only on
 * the screen after a job is saved, never while a site fills it in. In the form's code it was part of `/post`'s first
 * download, with the status reads it polls (`statusPolling.ts`) and what it shows (`SiteAdvisoryReport`,
 * `TaskOutcomeNotice`).
 *
 * The page fetches it at idle once loaded (`loadCaptureLiveStatus`, `PostJob.tsx`), so the saved screen draws it at once,
 * as before. Drawn before its code is in, it draws nothing until the code arrives, in a boundary of its own so the rest of
 * the saved screen is drawn at once; if the code cannot be fetched it draws nothing and asks again when drawn again
 * (`laterSection`), as the line draws nothing when it has no job to read.
 */
import { Suspense, type ComponentProps } from "react";
import { laterSection } from "@/lib/laterSection";
import type { CaptureLiveStatus as LoadedLiveStatus } from "./CaptureLiveStatus";

const LiveStatus = laterSection(() => import("./CaptureLiveStatus").then((module) => module.CaptureLiveStatus));

/** Fetches the line's code. Resolves once it is in, or could not be fetched in time; never rejects. */
export const loadCaptureLiveStatus = LiveStatus.load;

export function CaptureLiveStatus(props: ComponentProps<typeof LoadedLiveStatus>) {
  return <Suspense fallback={null}><LiveStatus {...props} /></Suspense>;
}
