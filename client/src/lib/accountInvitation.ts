import { withCsrfHeader } from "./csrf";
export type AccountInvitation = { email: string; name: string; organization: string; workspaceType: "site_operator" | "robot_team"; returnTo: string;
  /** The invitation was used: an account already uses its address. */ accountExists?: boolean };
export async function invitationRequest<T>(path: "inspect" | "redeem" | "renew", invitation: string, details: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch(`/api/account-invitations/${path}`, { method: "POST", credentials: "include", headers: await withCsrfHeader({ "Content-Type": "application/json" }), body: JSON.stringify({ invitation, ...details }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || "We could not check your invitation. Please try again."), { code: data.code });
  return data as T;
}
