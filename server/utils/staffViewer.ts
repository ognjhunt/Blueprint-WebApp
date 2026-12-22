import { createHash } from "node:crypto";

/**
 * The viewer every staff media address names: staff have no company approval for the media check to read. The id itself
 * grants nothing. Each media route verifies its ticket, signed over this id, before it asks who the viewer is, and only
 * a request verified as staff is given one.
 */
export const STAFF_MEDIA_VIEWER_ID = createHash("sha256").update("blueprint-staff-reader").digest("hex");
