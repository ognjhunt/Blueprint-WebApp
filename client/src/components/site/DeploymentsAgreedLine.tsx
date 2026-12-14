import { Handshake } from "lucide-react";
import { deploymentsAgreedCount, type DeploymentsAgreed } from "@/lib/finalTerms";

/**
 * "<n> deployments agreed on Fullshift", with a link to the company's public page when it has one; nothing for none. Its
 * own module: every company's card on the site's job page draws it, and the final terms around it (`FinalTerms.tsx`) are
 * downloaded only once the page shows them.
 */
export function DeploymentsAgreedLine({ deployments }: { deployments: DeploymentsAgreed | undefined }) {
  if (!deployments || deployments.count < 1) return null;
  return <p className="bare-helper deployments-agreed-line"><Handshake size={14} aria-hidden="true" />{" "}
    {deployments.companyPath ? <a className="ms-text-link" href={deployments.companyPath}>{deploymentsAgreedCount(deployments.count)}</a>
      : deploymentsAgreedCount(deployments.count)}</p>;
}
