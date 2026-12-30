/**
 * The calendar invite of a site visit (owner, 2026-12-08), an iCalendar file (RFC 5545, iTIP) carried by the confirmation
 * email as an attachment: `METHOD:REQUEST` with a stable UID per visit and a SEQUENCE that rises with each change, and
 * `METHOD:CANCEL` (same UID, higher SEQUENCE) when the visit is cancelled. It holds the time, length, the site's address
 * (both sides have it after meeting), the arrival line and rules, who is coming and what they will check. Times are written
 * in UTC. Fullshift keeps no calendar of anyone's availability and syncs no calendar: the file is the whole of it.
 */
import { createHash } from "node:crypto";

export const VISIT_CALENDAR_FILENAME = "site-visit.ics";
export const VISIT_CALENDAR_CONTENT_TYPE_REQUEST = "text/calendar; charset=UTF-8; method=REQUEST";
export const VISIT_CALENDAR_CONTENT_TYPE_CANCEL = "text/calendar; charset=UTF-8; method=CANCEL";
// Earlier visits retain their stored UID and organizer so replies, changes and cancellations match the original invite.
const organizerFor = (uid: string) => uid.endsWith("@tryblueprint.io") ? "hello@tryblueprint.io" : "hello@fullshift.us";

/** One UID for one visit (the Nth on an introduction): the same through every change of it, new for a visit after a cancelled one. */
export function visitUid(requestId: string, companyId: string, visitNo: number): string {
  return `visit-${createHash("sha256").update(`${requestId}:${companyId}:${visitNo}`).digest("hex").slice(0, 32)}@fullshift.us`;
}

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escapeText = (value: string) => value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** A content line folded at 75 octets, continuation lines starting with one space. */
function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  for (const char of line) {
    const limit = out.length === 0 ? 75 : 74;
    if (Buffer.byteLength(current + char) > limit) { out.push(current); current = char; } else current += char;
  }
  out.push(current);
  return out.join("\r\n ");
}

export interface VisitInviteInput {
  method: "REQUEST" | "CANCEL";
  uid: string;
  sequence: number;
  startIso: string;
  lengthMinutes: number;
  /** "Site visit with North Robotics". */
  summary: string;
  /** The site's address as both sides have it after meeting; omitted when the job holds none. */
  location?: string | null;
  /** Lines for the description: arrival, rules, who, what they will check, what they bring. */
  lines: readonly string[];
  /** The recipient's own address: the one attendee of the copy it gets. */
  attendee: string;
  nowIso: string;
}

export function buildVisitInvite(input: VisitInviteInput): string {
  const end = new Date(Date.parse(input.startIso) + input.lengthMinutes * 60_000).toISOString();
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Fullshift//Site visit//EN", "CALSCALE:GREGORIAN", `METHOD:${input.method}`,
    "BEGIN:VEVENT", `UID:${input.uid}`, `SEQUENCE:${input.sequence}`, `DTSTAMP:${stamp(input.nowIso)}`, `DTSTART:${stamp(input.startIso)}`,
    `DTEND:${stamp(end)}`, `SUMMARY:${escapeText(input.summary)}`,
    ...(input.location ? [`LOCATION:${escapeText(input.location)}`] : []),
    ...(input.lines.length ? [`DESCRIPTION:${escapeText(input.lines.join("\n"))}`] : []),
    `ORGANIZER;CN=Fullshift:mailto:${organizerFor(input.uid)}`,
    `ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:${input.attendee.replace(/[\r\n<>]/g, "")}`,
    `STATUS:${input.method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`, "TRANSP:OPAQUE", "END:VEVENT", "END:VCALENDAR"];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/** The attachment an outbox row carries (`OutboxEntry.attachments`): the file as base64. */
export function visitInviteAttachment(ics: string, method: "REQUEST" | "CANCEL") {
  return { filename: VISIT_CALENDAR_FILENAME, contentBase64: Buffer.from(ics, "utf8").toString("base64"),
    contentType: method === "CANCEL" ? VISIT_CALENDAR_CONTENT_TYPE_CANCEL : VISIT_CALENDAR_CONTENT_TYPE_REQUEST };
}
