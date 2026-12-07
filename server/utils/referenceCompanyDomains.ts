/**
 * The website domains of the AI-robot deployment companies in `docs/reference/ai-robot-deployment-companies.md`
 * (groups A, B and C), kept in `server/data/aiRobotDeploymentDomains.json`. The automatic company rule approves an
 * application at once when its work email and its website are both at one of them (`companyCheck.ts`, tie
 * "reference_list"; owner, 2026-12-07). A test checks that the doc still names every domain here, and that none is a
 * personal email provider.
 */
import list from "../data/aiRobotDeploymentDomains.json";

export const REFERENCE_COMPANIES: ReadonlyArray<{ group: string; name: string; domain: string }> = list.companies;
const DOMAINS: ReadonlySet<string> = new Set(REFERENCE_COMPANIES.map(company => company.domain.toLowerCase()));

/** Whether this registrable domain is a listed company's own domain. */
export function onReferenceList(registrable: string | null | undefined): boolean {
  return DOMAINS.has(String(registrable ?? "").trim().toLowerCase());
}
