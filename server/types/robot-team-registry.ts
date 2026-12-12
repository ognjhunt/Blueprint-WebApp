import type { RobotEmbodiment } from "../../client/src/types/robotEmbodiment";

/**
 * The robot-team registry.
 *
 * ## Why a registry and not a document
 *
 * Matching a site task to a robot is constraint satisfaction, not similarity. A
 * system either lifts 18kg or it does not, and a prose document an agent
 * re-reads per lead cannot answer that reproducibly: it is unversioned,
 * unqueryable, drifts silently, cannot be tested, and costs more on every lead.
 * The two intakes were built with mirrored enums precisely so the comparison
 * could be mechanical — this is the store that makes it so.
 *
 * ## Provenance is per field, and it is load-bearing
 *
 * Two populations live here with very different trust. A team that applied
 * through `/contact/robot-team` told us their own numbers. A team we want to
 * approach has numbers we read off a press release. Third-party deployments
 * are never implied to be Blueprint customers or Blueprint-prepared work, and
 * every public figure carries a primary source and an evidence grade
 * (`server/tests/robot-team-seed.test.ts`, `client/tests/data/publicFigures.test.ts`). A registry that blurs "they told us" with "we
 * inferred" will eventually put a fabricated capability in an outbound email.
 *
 * So every field carries its own source, grade and observation date, and
 * `inferred` never reaches a claim — `matchTrustFloor` in the matcher treats it
 * as unknown for anything the site will read.
 */

/**
 * How a single capability figure came to be known.
 *
 * Ordered by how much weight a claim can carry:
 *
 * - `measured`      — Blueprint ran the evaluation. Beats anything claimed.
 * - `self_reported` — the team's own intake answer. Theirs to stand behind.
 * - `published`     — a primary source we can cite: a third party stated it in a
 *                     named public document, reproducible by opening the link.
 * - `inferred`      — a model's reading of public material. Useful for
 *                     prioritising outreach, never quotable to a site.
 */
export type CapabilityGrade = "measured" | "self_reported" | "published" | "inferred";

/** The grades that may appear in something a site operator reads. */
export const QUOTABLE_GRADES: readonly CapabilityGrade[] = [
  "measured",
  "self_reported",
  "published",
];

export interface FieldProvenance {
  grade: CapabilityGrade;
  /**
   * Where it came from. An intake request id, an evaluation run id, or a URL
   * for published material. Required — a grade without a source is a rumour
   * with a label on it.
   */
  source: string;
  observedAt: string;
  /** Set when a model proposed this value; names the task run that did. */
  proposedBy?: string | null;
}

/**
 * What a team can do, in the same bands the site intake asks about.
 *
 * Every field is nullable and every one means "nobody has told us" when null.
 * The enums are the ones in `client/src/data/robotTeamQualification.ts`; the
 * two numeric fields have no intake question yet and come from evaluation
 * records or published specs.
 */
export interface RobotCapability {
  payloadCapacity?: string | null;
  humanProximity?: string | null;
  cycleTime?: string | null;
  dutyCycle?: string | null;
  demonstratedSuccessRate?: string | null;
  lighting?: string | null;
  budgetBand?: string | null;
  objectHandling?: string | null;
  taskFamily?: string | null;
  embodiment?: string | null;
  /** Where the hardware is today, as reported by the team. */
  hardwareMaturity?: string | null;
  /** Physical envelope. Not asked at intake; sourced from specs or a run. */
  reachM?: number | null;
  pathWidthM?: number | null;
  /** Declared deployment and support scope, compared with the site's location. */
  deploymentGeography?: string | null;
  deploymentRegions?: string | null;
}

export type RobotCapabilityField = keyof RobotCapability;

/**
 * Where a team sits with us.
 *
 * `prospect` is the one to be careful with: it means we researched them and
 * they have not agreed to anything. Nothing about a prospect may be described
 * to a site as a Blueprint relationship.
 *
 * `engaged` is the only status that means supply, and it is earned, not set:
 * a team is `engaged` only while its `supplyAgreement` records all three
 * agreements (see `SUPPLY_AGREEMENT_TERMS`). A stored `engaged` without that
 * record is read back as the status it had before, so typing the word into a
 * document does not create a willing team. `server/utils/robotTeamSupply.ts`
 * owns the rule.
 */
export type RobotTeamStatus =
  /**
   * Registered itself through the API and has not been measured yet.
   *
   * Deliberately outside the default matchable set. Registration is open —
   * anyone can create a team and a key in one call — so if this status were
   * matchable, a name typed into a public endpoint would become supply we tell
   * sites about. A team enters the list sites see once a run has measured it,
   * which is the only claim about a robot we did not take somebody's word for.
   */
  | "self_registered"
  | "applied"
  | "prospect"
  | "engaged"
  | "declined";

/** A robot-team application's approval, as bound to the team it covers. */
export interface RobotTeamAccessApproval {
  /** The `robotTeamAccess` application (keyed by its approved email's hash). */
  accessRecordId: string;
  approvedBy: string | null;
  approvedAtIso: string | null;
  boundAtIso: string;
}

export interface RobotTeamRecord {
  id: string;
  name: string;
  /** Present when the team reached us through the robot-team intake. */
  inboundRequestId?: string | null;
  /** Which door they came through. `self_serve` answered no questions. */
  registrationSource?: "intake" | "self_serve";
  contactEmail?: string | null;
  website?: string | null;
  status: RobotTeamStatus;
  capability: RobotCapability;
  fieldProvenance: Partial<Record<RobotCapabilityField, FieldProvenance>>;
  /** The team's own words, kept for a human rather than for matching. */
  capabilityDescription?: string | null;
  evidenceBar?: string | null;
  /**
   * Intake-created records for the same contact email, when this self-serve
   * registration landed after an application. Pointers only: the key stays
   * bound to this record, and the intake record's answers are never readable
   * through it.
   */
  linkedIntakeTeamIds?: string[] | null;
  /**
   * The mirror pointer on the intake record. Ops reads either side and finds
   * the other, instead of deduping two unlinked rows by hand later.
   */
  selfServeTeamIds?: string[] | null;
  /**
   * On an intake row: the account-bound record the same team runs evaluations
   * under, written when the intake arrived from that signed-in account (or a
   * verified account email matched). A pointer only; see `robotTeamIdentity`.
   */
  canonicalTeamId?: string | null;
  /**
   * The verified Blueprint account this team belongs to. Planning works
   * without one; funding, switching spend on and confirming runs do not.
   * Written once by `bindTeamToAccount` and never moved.
   */
  accountUid?: string | null;
  accountEmail?: string | null;
  accountBoundAtIso?: string | null;
  /**
   * The reviewed robot-team application whose approval covers this team.
   * Early access belongs to the team: its bound account and its agent keys
   * see site jobs while that application stays approved, and declining the
   * application withdraws it. Written only by `bindAccessApprovalToTeam`.
   */
  accessApproval?: RobotTeamAccessApproval | null;
  /**
   * What the team agreed to, recorded by a named operator. The only thing that
   * makes a team `engaged`. Written only by `recordSupplyAgreement` and
   * `withdrawSupplyAgreement`.
   */
  supplyAgreement?: RobotTeamSupplyAgreement | null;
  /**
   * The status the team had when it became `engaged`, so a withdrawal returns
   * it there instead of guessing.
   */
  statusBeforeEngaged?: RobotTeamStatus | null;
  /**
   * The owner's outreach log for this record: who was written to, when, with
   * which message, on which go-ahead, and what they said. Admin only. It is
   * never read back through `getRobotTeam` or `listMatchableRobotTeams`, so no
   * match, site page, company page or public response can carry it. Being
   * contacted is not a relationship: it never changes `status`. Written only
   * by `recordRobotTeamOutreach`.
   */
  outreach?: RobotTeamOutreach | null;
  /** On a record the owner added by hand on the outreach page ("Add a company"): the signed-in staff member. */
  addedBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const ROBOT_TEAM_OUTREACH_SCHEMA_VERSION = "robot_team_outreach.v1" as const;
/** `web_form`: the company's own contact form, for companies reached only that way. */
export const ROBOT_TEAM_OUTREACH_CHANNELS = ["email", "web_form", "phone", "in_person", "other"] as const;
export type RobotTeamOutreachChannel = (typeof ROBOT_TEAM_OUTREACH_CHANNELS)[number];
/**
 * What they said. `would_look`: they said they would look at jobs, short of applying. `asked_to_stop` sets "do not
 * contact", which then stays set.
 */
export const ROBOT_TEAM_OUTREACH_ANSWERS = ["no_reply_yet", "replied", "would_look", "applied", "not_interested", "asked_to_stop"] as const;
export type RobotTeamOutreachAnswer = (typeof ROBOT_TEAM_OUTREACH_ANSWERS)[number];

/** The latest outreach state of one record. Dates are calendar days, `YYYY-MM-DD`. */
export interface RobotTeamOutreach {
  schemaVersion: typeof ROBOT_TEAM_OUTREACH_SCHEMA_VERSION;
  contactedOn: string | null;
  channel: RobotTeamOutreachChannel | null;
  /** The draft's version, for example `company-first.v1`. Never the message text. */
  messageVersion: string | null;
  /** The date of the owner's dated go-ahead entry this contact was sent under. */
  goAheadEntryOn: string | null;
  answer: RobotTeamOutreachAnswer | null;
  nextStep: string | null;
  nextStepOn: string | null;
  /** Once true it stays true: an opt-out is honoured and never removed. */
  doNotContact: boolean;
  doNotContactSince: string | null;
  /** The authenticated operator who wrote the latest change. Set by the server. */
  recordedBy: string;
  recordedAtIso: string;
}

/**
 * The three agreements a team must give before it counts as supply
 * (2026-10-14 beta launch audit, L4 and P0-7):
 *
 * - `supportedInterface` — it will run a policy on the recorded evaluation
 *   interface and, for its own robot, the declared robot manifest;
 * - `freeEvaluation` — it accepts a free evaluation on a real site job;
 * - `pilotIfPassed` — it will take the physical pilot if its evaluation passes.
 *
 * A passing evaluation shows the first two in practice and says nothing about
 * the third, which is the one a site acts on when it books.
 */
export const SUPPLY_AGREEMENT_TERMS = ["supportedInterface", "freeEvaluation", "pilotIfPassed"] as const;
export type SupplyAgreementTerm = (typeof SUPPLY_AGREEMENT_TERMS)[number];

/** Independent relationships; none by itself establishes runnable admission or a scoped proposal. */
export const ROBOT_TEAM_ROLES = ["technology", "evaluation", "delivery"] as const;
export type RobotTeamRole = (typeof ROBOT_TEAM_ROLES)[number];

export interface RobotTeamRoleReading {
  /** Recorded access to the agreed interface/setup, not a license or tested compatibility claim. */
  technologyInterfaceRecorded: boolean;
  evaluationParticipationRecorded: boolean;
  /** General recorded interest; actual availability, cost and support need a scoped proposal. */
  deliveryInterestRecorded: boolean;
  interfaceId: string | null;
}

export const SUPPLY_AGREEMENT_SCHEMA_VERSION = "robot_team_supply_agreement.v1" as const;

/** One agreement, as evidence about it, never as its content. */
export interface SupplyAgreementEntry {
  /** The calendar day the team agreed, `YYYY-MM-DD`. */
  agreedOn: string;
  /**
   * Where the agreement is kept: `scheme:identifier`, such as
   * `gmail-thread:18c2f0a1b2c3d4e5` or `signed-note:2026-10-20-team-a`. A
   * pointer a reviewer can open. Never the message text, never a personal
   * address.
   */
  evidenceRef: string;
  /** The authenticated operator who recorded it. Set by the server. */
  recordedBy: string;
  recordedAt: string;
  /** On `supportedInterface` only: the interface the team agreed to run on. */
  interfaceId?: string | null;
  /** Own-robot setup the team agreed to use; shape validation is not execution proof. */
  robotEmbodiment?: RobotEmbodiment | null;
}

export interface SupplyAgreementWithdrawal {
  /** The calendar day the team withdrew, `YYYY-MM-DD`. */
  withdrawnOn: string;
  evidenceRef: string;
  recordedBy: string;
  recordedAt: string;
}

export interface RobotTeamSupplyAgreement {
  schemaVersion: typeof SUPPLY_AGREEMENT_SCHEMA_VERSION;
  /** The current agreements. Emptied by a withdrawal. */
  terms: Partial<Record<SupplyAgreementTerm, SupplyAgreementEntry>>;
  /**
   * Agreements that ended, with the withdrawal that ended them, oldest first.
   * Kept so the record shows what a team once agreed to and when it stopped.
   */
  history?: Array<{
    terms: Partial<Record<SupplyAgreementTerm, SupplyAgreementEntry>>;
    withdrawal: SupplyAgreementWithdrawal;
  }>;
}

/**
 * A model's proposal to change a field, awaiting review.
 *
 * Nothing here auto-applies. The extraction agent reads public material and
 * writes proposals; a person accepts them. That is the same split the footage
 * reader uses — the model produces evidence, code and people decide — and it
 * is what keeps an inferred number from quietly becoming a claim.
 */
export interface CapabilityProposal {
  id: string;
  robotTeamId: string;
  field: RobotCapabilityField;
  /** What the registry holds now, so a reviewer sees the change, not the claim. */
  currentValue: string | number | null;
  proposedValue: string | number | null;
  grade: CapabilityGrade;
  source: string;
  /** The model's reasoning, for the reviewer. Never shown to a site. */
  rationale: string;
  confidence: number;
  status: "pending" | "accepted" | "rejected";
  proposedBy: string;
  proposedAt: string;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
}

export const ROBOT_TEAMS_COLLECTION = "robotTeams";
export const CAPABILITY_PROPOSALS_COLLECTION = "robotTeamCapabilityProposals";
/** Subcollection of a `robotTeams` record: every outreach change, oldest first by id. */
export const ROBOT_TEAM_OUTREACH_EVENTS_COLLECTION = "outreachEvents";
