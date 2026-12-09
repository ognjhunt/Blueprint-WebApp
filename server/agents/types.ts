import type { z } from "zod";

export type AgentProvider =
  | "openclaw"
  | "openai_responses"
  | "openai_agents_api"
  | "openai_agents_sdk"
  | "anthropic_agent_sdk"
  | "acp_harness"
  | "codex_local"
  // Native video understanding. Gemini is the only provider in the stack whose
  // API takes a video directly rather than pre-extracted frames, which is the
  // whole reason this lane exists.
  | "gemini_video";

export type AgentRuntime = AgentProvider;

export type AgentTaskKind =
  | "site_video_evidence"
  /** A bounded static-video answer to the upload-time privacy question only. */
  | "capture_video_privacy"
  /** Reads a site's task description into brief proposals the operator confirms. */
  | "site_task_brief_reading"
  /**
   * Whether the footage covers the work area well enough to build a scene, and
   * which views are missing if not.
   *
   * Separate from `site_video_evidence` because it answers a different question
   * about the same file. That one scores what the footage shows against what
   * the operator said; this one establishes what the footage *never showed* --
   * and absence is the harder claim, because it cannot be found by sampling
   * frames and hoping the missing thing was not in one of them.
   */
  | "capture_coverage"
  /** Ranks researched robot teams for one site job from their notes; internal, quote-checked. */
  | "robot_fit_ranking"
  /** Picks follow-up question topics for a site after it sent its task (tasks/site-task-follow-up.ts). */
  | "site_task_follow_up"
  /** Whether a deployment company's own home page shows it deploys robots (tasks/company-website-check.ts). */
  | "company_website_check"
  /** Finds the names and contact details left in a site's or a company's own words before the other side reads them
   * (tasks/free-text-redaction.ts). */
  | "free_text_redaction"
  /** Chooses one job's "At a glance" rows for deployment companies and where each value comes from (tasks/job-brief.ts). */
  | "job_brief"
  /** Turns one company's "Need more details" or "Not a fit" into a lesson for the next job of its kind
   * (tasks/job-brief-lesson.ts). */
  | "job_brief_lesson"
  /** Picks a job's summary line, four phrases copied from the site's sentence as companies read it
   * (tasks/job-summary-line.ts). */
  | "job_summary_line"
  /** Checks the summary line's chips plain code kept, one verdict and a one-line reason each, before companies read them
   * (tasks/job-summary-review.ts, owner 2026-12-01). */
  | "job_summary_review"
  /** Notes what the public home page of the company a site's work email names says about it, for Blueprint's private
   * use only (tasks/site-company-research.ts, owner 2026-12-01). */
  | "site_company_research"
  /** Points at the words on a deployment company's own public website that its offer's kinds, robots, heaviest item and
   * places rest on, at the company's own press (tasks/company-offer-draft.ts, owner 2026-12-09). */
  | "company_offer_draft";

export type AgentRunStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "pending_approval"
  | "cancelled";

export type RuntimeEventStatus = "info" | "success" | "warning" | "error";

export type AgentToolMode =
  | "none"
  | "api"
  | "mcp"
  | "shell"
  | "browser"
  | "mixed"
  | "local_tools"
  | "external_harness";

export type SessionDispatchMode = "collect" | "interrupt" | "steer";
export type AgentThreadPhase = "investigation" | "implementation" | "review_qa";

export type HarnessTarget = "codex" | "claude_code";

export type StartupPackOwnerScope = "workspace_admin" | "org";
export type StartupPackVisibility = "private" | "workspace" | "org";

export type StartupContextDocumentReference = {
  id: string;
  title: string;
  source_file_uri?: string;
  extraction_status?: string;
};

export type SensitiveAction =
  | "financial"
  | "payout"
  | "rights"
  | "licensing"
  | "preview_release"
  | "destructive"
  | "authenticated_browser"
  | "compliance";

export interface ToolPolicy {
  mode: AgentToolMode;
  prefer_direct_api: boolean;
  browser_fallback_allowed: boolean;
  isolated_runtime_required: boolean;
  allowed_mcp_servers: string[];
  allowed_domains: string[];
  allowed_actions: string[];
}

export interface ApprovalPolicy {
  require_human_approval: boolean;
  sensitive_actions: SensitiveAction[];
  allow_preapproval: boolean;
}

export interface SessionPolicy {
  dispatch_mode: SessionDispatchMode;
  lane: string;
  max_concurrent: number;
}

export interface OutcomeContract {
  objective: string;
  success_criteria: string[];
  self_checks: string[];
  proof_requirements: string[];
  pass_threshold: number;
  bounded_scope?: string;
  grader_name?: string;
}

export interface OutcomeCheckResult {
  label: string;
  passed: boolean;
  detail: string;
}

export interface OutcomeEvaluation {
  status: "pass" | "partial" | "fail";
  score: number;
  summary: string;
  checks: OutcomeCheckResult[];
}

export interface ExternalKnowledgeSource {
  title: string;
  url: string;
  description?: string;
  source_type?: string;
}

export interface CreativeContextReference {
  id: string;
  sku_name?: string;
  created_at?: string | null;
  rollout_variant?: string | null;
  research_topic?: string | null;
  storage_uri: string;
}

export interface StartupContextMetadata {
  startupPackIds?: string[];
  repoDocPaths?: string[];
  knowledgePagePaths?: string[];
  blueprintIds?: string[];
  documentIds?: string[];
  externalSources?: ExternalKnowledgeSource[];
  creativeContexts?: CreativeContextReference[];
  operatorNotes?: string;
  targetHarness?: HarnessTarget;
}

export interface KnowledgePageReference {
  path: string;
  title: string;
  page_kind?: string;
  owner?: string;
  authority?: string;
  review_status?: string;
  last_verified_at?: string | null;
}

export interface AgentTask<TInput = unknown> {
  kind: AgentTaskKind;
  input: TInput;
  provider?: AgentProvider;
  runtime?: AgentRuntime;
  model?: string;
  session_id?: string | null;
  session_key?: string | null;
  tool_policy?: Partial<ToolPolicy>;
  approval_policy?: Partial<ApprovalPolicy>;
  session_policy?: Partial<SessionPolicy>;
  outcome_contract?: Partial<OutcomeContract>;
  resume_from_run_id?: string | null;
  parent_run_id?: string | null;
  metadata?: Record<string, unknown>;
}

export interface StructuredTaskDefinition<TInput = unknown, TOutput = unknown> {
  kind: AgentTaskKind;
  default_provider: AgentProvider;
  default_runtime?: AgentRuntime;
  model_by_provider?: Partial<Record<AgentProvider, string>>;
  /** The Gemini video adapter defaults to agentic for existing tasks. */
  video_processing_mode?: "AGENTIC" | "STATIC";
  /** Optional fixed frame rate for a STATIC Gemini video task. */
  video_sampling_fps?: number;
  /** A fixed request ceiling; used to keep the privacy-only answer small. */
  video_max_output_tokens?: number;
  /**
   * A lane's own output ceiling. The OpenAI and Anthropic adapters use the
   * smaller of it and their shared ceiling for every request and reservation.
   */
  max_output_tokens_ceiling?: number;
  /**
   * How many correction requests an adapter may send after an answer that is
   * not valid for the output schema. Unset: the adapter's own limit.
   */
  max_output_corrections?: number;
  /**
   * "redacted": the stored run keeps lengths and a digest in place of the
   * task's input and the model's output text; cost, model, provider, status,
   * timings and failover fields are kept as they are, and a failure is kept
   * as its class, status and code with a digest of its message. Such a lane
   * runs at once: the runtime refuses it with a session, a session key, an
   * existing run, a resume or approval (`redacted_content_not_replayable`),
   * since those replay the stored input.
   */
  persist_content?: "redacted";
  output_schema: z.ZodType<TOutput>;
  build_prompt: (input: TInput) => string;
  build_outcome_contract?: (input: TInput) => OutcomeContract;
  tool_policy?: Partial<ToolPolicy>;
  approval_policy?: Partial<ApprovalPolicy>;
  session_policy?: Partial<SessionPolicy>;
}

export interface NormalizedAgentTask<TInput = unknown, TOutput = unknown>
  extends AgentTask<TInput> {
  provider: AgentProvider;
  runtime: AgentRuntime;
  model: string;
  tool_policy: ToolPolicy;
  approval_policy: ApprovalPolicy;
  session_policy: SessionPolicy;
  outcome_contract: OutcomeContract;
  definition: StructuredTaskDefinition<TInput, TOutput>;
  /**
   * Set by the runtime only, on the second attempt of a run that moved after
   * the first provider's request may have been charged: that request's
   * reservation, which the adapters count against the per-run cap.
   */
  prior_attempts_cost_usd?: number;
}

export interface AgentResult<TOutput = unknown> {
  status: AgentRunStatus;
  provider: AgentProvider;
  runtime: AgentRuntime;
  model: string;
  tool_mode: AgentToolMode;
  output?: TOutput;
  raw_output_text?: string;
  error?: string | null;
  requires_human_review: boolean;
  requires_approval: boolean;
  approval_reason?: string | null;
  openclaw_session_id?: string | null;
  openclaw_run_id?: string | null;
  artifacts?: Record<string, unknown> | null;
  logs?: Array<Record<string, unknown>> | null;
  continuation_state?: Record<string, unknown> | null;
}

export interface PersistedAgentSession {
  id: string;
  task_kind: AgentTaskKind;
  provider: AgentProvider;
  runtime: AgentRuntime;
  status: "active" | "idle" | "cancelled";
  title: string;
  session_key: string;
  created_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
  updated_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
  last_run_id?: string | null;
  agent_profile_id?: string | null;
  environment_profile_id?: string | null;
  latest_checkpoint_id?: string | null;
  metadata?: Record<string, unknown>;
}

export interface PersistedAgentRun {
  id: string;
  session_id?: string | null;
  session_key?: string | null;
  task_kind: AgentTaskKind;
  provider: AgentProvider;
  runtime: AgentRuntime;
  model: string;
  status: AgentRunStatus;
  dispatch_mode: SessionDispatchMode;
  input: unknown;
  output?: unknown;
  raw_output_text?: string | null;
  artifacts?: Record<string, unknown> | null;
  logs?: Array<Record<string, unknown>> | null;
  error?: string | null;
  approval_reason?: string | null;
  requires_human_review: boolean;
  parent_run_id?: string | null;
  openclaw_session_id?: string | null;
  openclaw_run_id?: string | null;
  dedupe_fingerprint?: string | null;
  /** The stored request the run's data was loaded from, set only by server code (runtime.ts PrivacyRequestBinding). */
  privacy_request_binding?: { request_id: string } | null;
  tool_policy: ToolPolicy;
  approval_policy: ApprovalPolicy;
  outcome_contract?: OutcomeContract | null;
  outcome_evaluation?: OutcomeEvaluation | null;
  metadata?: Record<string, unknown>;
  created_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
  updated_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
  started_at?: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string | null;
  completed_at?: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string | null;
  cancelled_at?: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string | null;
  resume_from_run_id?: string | null;
}

export interface StartupPackRecord {
  id: string;
  name: string;
  description?: string;
  repo_doc_paths: string[];
  knowledge_page_paths?: string[];
  blueprint_ids: string[];
  document_ids: string[];
  external_sources: ExternalKnowledgeSource[];
  creative_contexts?: CreativeContextReference[];
  operator_notes?: string;
  tool_policies?: Record<string, unknown>;
  owner_scope?: StartupPackOwnerScope;
  owner_id?: string | null;
  visibility?: StartupPackVisibility;
  version: number;
  created_by?: {
    uid?: string | null;
    email?: string | null;
  };
  updated_by?: {
    uid?: string | null;
    email?: string | null;
  };
  created_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
  updated_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
}

export type OpsDocumentExtractionStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed";

export type OpsDocumentIndexingStatus =
  | "not_started"
  | "completed"
  | "partial"
  | "failed";

export interface OpsDocumentRecord {
  id: string;
  title: string;
  source_file_uri: string;
  mime_type?: string | null;
  blueprint_ids: string[];
  startup_pack_ids: string[];
  extraction_status: OpsDocumentExtractionStatus;
  indexing_status: OpsDocumentIndexingStatus;
  extracted_summary?: string | null;
  extracted_text?: string | null;
  structured_result?: Record<string, unknown> | null;
  artifacts?: Record<string, unknown> | null;
  logs?: Array<Record<string, unknown>> | null;
  openclaw_session_id?: string | null;
  openclaw_run_id?: string | null;
  error?: string | null;
  created_by?: {
    uid?: string | null;
    email?: string | null;
  };
  updated_by?: {
    uid?: string | null;
    email?: string | null;
  };
  created_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
  updated_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
}

export interface AgentProfileRecord {
  id: string;
  key: string;
  name: string;
  description?: string;
  task_kind: AgentTaskKind;
  default_provider?: AgentProvider;
  default_runtime?: AgentRuntime;
  default_model?: string | null;
  lane?: string | null;
  default_environment_profile_id?: string | null;
  startup_context?: StartupContextMetadata;
  tool_policy?: Partial<ToolPolicy>;
  approval_policy?: Partial<ApprovalPolicy>;
  session_policy?: Partial<SessionPolicy>;
  outcome_contract?: OutcomeContract | null;
  capabilities?: string[];
  human_gates?: string[];
  allowed_subagent_profile_ids?: string[];
  built_in?: boolean;
  /** Set when the profile cannot be used; no session or run starts for it. */
  disabled_reason?: "agent_profile_provider_removed";
  /** The removed provider id the profile pinned (a removed id, never a key or value). */
  removed_provider?: string;
  created_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
  updated_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
}

export interface AgentEnvironmentProfileRecord {
  id: string;
  key: string;
  name: string;
  description?: string;
  lane: string;
  repo_mounts: string[];
  package_set: string[];
  secret_bindings: string[];
  startup_pack_ids?: string[];
  network_rules: {
    mode: "restricted" | "open" | "deny_list";
    allow_network: boolean;
    allow_domains: string[];
    deny_domains: string[];
  };
  runtime_constraints?: {
    isolated_runtime: boolean;
    checkpoint_on_failure: boolean;
    checkpoint_on_control: boolean;
  };
  tool_policy?: Partial<ToolPolicy>;
  approval_policy?: Partial<ApprovalPolicy>;
  session_policy?: Partial<SessionPolicy>;
  built_in?: boolean;
  created_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
  updated_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
}

export interface RuntimeEventRecord {
  id: string;
  session_id: string;
  run_id?: string | null;
  checkpoint_id?: string | null;
  kind: string;
  status: RuntimeEventStatus;
  summary: string;
  detail?: string | null;
  metadata?: Record<string, unknown>;
  created_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
}

export interface AgentCheckpointRecord {
  id: string;
  session_id: string;
  run_id?: string | null;
  session_key?: string | null;
  label: string;
  trigger: string;
  replayable: boolean;
  snapshot: Record<string, unknown>;
  created_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
}

export interface AgentCompactionRecord {
  id: string;
  source_session_id: string;
  source_run_id?: string | null;
  target_session_id?: string | null;
  target_run_id?: string | null;
  phase?: AgentThreadPhase | null;
  reason: string;
  status: "created" | "continued" | "failed";
  handoff_prompt: string;
  summary: string;
  metadata?: Record<string, unknown>;
  created_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
  updated_at: FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string;
}
