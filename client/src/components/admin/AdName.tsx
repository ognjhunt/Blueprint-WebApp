import { creativeNames } from "@/lib/campaignCosts";

export function AdName({ ad }: { ad: string }) {
  return <><strong>{creativeNames[ad] ?? "Meta ad"}</strong><small>Meta · {ad}</small></>;
}
