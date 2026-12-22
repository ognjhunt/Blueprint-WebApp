import type { InternalTestMarker } from "../utils/internalTestJob";
import type { EncryptableString } from "./field-encryption";
import type {
  BuyerChannelSource,
  BuyerChannelSourceCaptureMode,
} from "../../client/src/lib/demandAttribution";
import type { DemandCityKey } from "../../client/src/lib/cityDemandMessaging";
import type { LegalAcceptanceRecord } from "../../client/src/lib/legalAcceptance";
import type { ArrivalSource } from "../../client/src/lib/arrivalSource";
import type { SiteMatchSummaryRecord } from "../utils/siteMatchRun";
import type { CaptureMode } from "../../client/src/data/siteTaskQualification";
import type { CaptureRegion } from "../../client/src/data/captureResidency";
import type { GateAnswerSources } from "../../client/src/lib/gateProvenance";

// R047: server-derived Terms of Service / Privacy Policy acceptance record.
// `accepted_at` is a Firestore server timestamp on the real write path and an
// ISO string on the dev fallback log.
export type TermsAcceptanceRecord = LegalAcceptanceRecord<
  FirebaseFirestore.Timestamp | FirebaseFirestore.FieldValue | string | null
>;

/**
 * Types for the site-specific capture and world-model intake and review system.
 */

// Budget bucket options
export type BudgetBucket =
  | "<$50K"
  | "$50K-$300K"
  | "$300K-$1M"
  | ">$1M"
  | "Undecided/Unsure";

export type BuyerType = "site_operator" | "robot_team";

export type PilotOpportunityVisibility =
  | "private"
  | "anonymized"
  | "approved_robot_teams";

export type PilotOpportunityOutcome =
  | "not_requested"
  | "review_pending"
  | "evaluation_candidate"
  | "wrong_robot_class"
  | "economics_insufficient"
  | "missing_evidence";

export type PilotPermissionDisposition = "not_granted" | "negotiable" | "granted";

export interface PilotDataUsePermissions {
  evaluateExistingPolicy: "granted";
  siteSpecificAdaptation: PilotPermissionDisposition;
  retainImprovements: PilotPermissionDisposition;
  generalModelTraining: PilotPermissionDisposition;
}

export interface PilotOpportunityInput {
  requested: boolean;
  visibility: PilotOpportunityVisibility;
  approvedRobotTeamEmails?: string[];
  anonymizedSummary?: string | null;
  benchmarkProfile?: string | null;
  objectProfile?: string | null;
  operationalProfile?: string | null;
  integrationEnvironment?: string | null;
  rolloutReadiness?: string | null;
  dataUsePermissions: PilotDataUsePermissions;
}

export type CommercialRequestPath =
  | "world_model"
  | "hosted_evaluation"
  | "capture_access"
  | "site_claim";

export type ProofPathPreference =
  | "exact_site_required"
  | "adjacent_site_acceptable"
  | "need_guidance";

/**
 * An attested statement, as the client reports it.
 *
 * For recording rights, starting with footage attests the sentence quoted next
 * to the Start button (or the job link's labelled checkbox); the grant is only
 * real once it is recorded against the submission. Absent means the client
 * predated the field, which is stored as null — never as a grant.
 */
export interface ConsentAttestationInput {
  granted?: boolean;
  statementVersion?: string | null;
}

/** The attestation fact stored beside the submission. Queryable, not PII. */
export interface ConsentAttestationRecord {
  granted: boolean;
  /** The exact sentence version the operator agreed to. */
  statement_version: string | null;
  recorded_at_iso: string;
  /** Only on an internal test job's grant (`internal_test.v1`): Fullshift's own test footage, no person's acceptance. */
  basis?: "blueprint_internal_test";
}

export type RequestedLane =
  | "qualification"
  | "preview_simulation"
  | "deeper_evaluation"
  | "managed_tuning"
  | "data_licensing";

// Legacy compatibility aliases accepted on read and write during migration.
export type HelpWithOption =
  | "benchmark-packs"
  | "scene-library"
  | "dataset-packs"
  | "custom-capture"
  | "pilot-exchange-location-brief"
  | "pilot-exchange-policy-submission"
  | "pilot-exchange-data-licensing";

export type QualificationState =
  | "submitted"
  | "capture_requested"
  | "qa_passed"
  | "needs_more_evidence"
  | "in_review"
  | "qualified_ready"
  | "qualified_risky"
  | "needs_refresh"
  | "not_ready_yet";

export type OpportunityState =
  | "not_applicable"
  | "handoff_ready"
  | "escalated_to_geometry"
  | "escalated_to_validation";

// Request status is retained as a compatibility mirror of qualification state.
export type RequestStatus = QualificationState;

export interface PlaceLocationMetadata {
  source?: "google_places" | "manual" | string | null;
  placeId?: string | null;
  formattedAddress?: string | null;
  lat?: number | null;
  lng?: number | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  postalCode?: string | null;
}

export type DisplayAdvisoryScanHint =
  | "slow_down"
  | "hold_steady"
  | "turn_left"
  | "turn_right"
  | "capture_doorway"
  | "scan_corners"
  | "finish_when_complete";

export interface DisplayCaptureMetadata {
  targetName?: string | null;
  addressLabel?: string | null;
  requestId?: string | null;
  captureJobId?: string | null;
  captureBrief?: string | null;
  privacyReminder?: string | null;
  allowedAdvisoryHints?: DisplayAdvisoryScanHint[];
}

export interface RealSiteRobotEvalFitSiteCardInput {
  siteType?: string | null;
  knownGeometryAssets?: string | null;
  visualConditions?: string | null;
  dynamicConditions?: string | null;
  safetyConstraints?: string | null;
  robotRelevantMetadata?: string | null;
}

export interface RealSiteRobotEvalFitTaskCardInput {
  task?: string | null;
  startState?: string | null;
  successDefinition?: string | null;
  failureDefinition?: string | null;
  requiredMetrics?: string | null;
}

export interface RealSiteRobotEvalFitScenarioCardInput {
  normalScenario?: string | null;
  variation?: string | null;
  edgeCase?: string | null;
  knownRisk?: string | null;
}

export interface RealSiteRobotEvalFitEvalCardInput {
  robotOrPolicyTested?: string | null;
  preferredReviewPath?: string | null;
  resultsValidationExpectations?: string | null;
  predictedVsActualHistory?: string | null;
}

export interface RealSiteRobotEvalFitInput {
  siteCardInput?: RealSiteRobotEvalFitSiteCardInput | null;
  taskCardInput?: RealSiteRobotEvalFitTaskCardInput | null;
  scenarioCardInput?: RealSiteRobotEvalFitScenarioCardInput | null;
  evalCardInput?: RealSiteRobotEvalFitEvalCardInput | null;
}

// Priority levels
export type RequestPriority = "low" | "normal" | "high";

// UTM tracking parameters
export interface UTMParams {
  source?: string | null;
  medium?: string | null;
  campaign?: string | null;
  term?: string | null;
  content?: string | null;
}

// Context data captured with the request
export interface RequestContext {
  sourcePageUrl: string;
  referrer?: string | null;
  demandCity?: DemandCityKey | null;
  buyerChannelSource?: BuyerChannelSource | null;
  buyerChannelSourceCaptureMode?: BuyerChannelSourceCaptureMode | null;
  buyerChannelSourceRaw?: string | null;
  utm: UTMParams;
  /** Where the site arrived from: `ref`, three utm tags and the referring host name, cleaned (`arrivalSource.ts`). */
  arrivalSource?: ArrivalSource | null;
  userAgent?: string | null;
  timezoneOffset?: number | null;
  locale?: string | null;
  ipHash?: string | null;
}

// Contact information
export interface ContactInfo {
  firstName: string;
  lastName: string;
  email: string;
  roleTitle: string;
  company: string;
}

// The actual request details
export interface RequestDetails {
  budgetBucket: BudgetBucket;
  requestedLanes: RequestedLane[];
  helpWith: HelpWithOption[];
  details?: string | null;
  buyerType: BuyerType;
  commercialRequestPath?: CommercialRequestPath | null;
  siteName: string;
  siteLocation: string;
  siteLocationMetadata?: PlaceLocationMetadata | null;
  taskStatement: string;
  /**
   * Structured qualifying answers from the site-task intake, keyed by the field
   * ids in `client/src/data/siteTaskQualification.ts`. Enum values only, which
   * is what makes the verdict on them reproducible and auditable.
   */
  siteTaskGates?: Record<string, string> | null;
  /**
   * Who records the walkthrough: `self_capture` or `site_visit`.
   *
   * Decides whether the service-area gate binds, and therefore whether capture
   * can be dispatched without anyone driving. Absent means the question predates
   * this field; readers fall back to `site_visit`, the stricter reading, rather
   * than assuming nobody has to travel.
   */
  capture_mode?: CaptureMode | null;
  /**
   * Which region the site is in, as the operator stated it.
   *
   * The beta's basis for collecting a walkthrough is region-scoped, so this is
   * what `decideCaptureDispatch` reads before issuing a capture invitation.
   * Absent means nobody was asked, which is a hold rather than a pass — see
   * `captureResidency.ts`.
   */
  capture_region?: CaptureRegion | null;
  /** Whether the operator says they already have footage. Decides what we say next. */
  has_existing_footage?: boolean | null;
  /** Answers to the spec-tier questions. These specify a task; they never gate it. */
  siteTaskSpec?: Record<string, string> | null;
  /** The free-text task description the narrative review reads against the gates. */
  taskDescription?: string | null;
  /** What goes wrong today — where the edge cases that break deployments live. */
  whatGoesWrong?: string | null;
  /**
   * Optional link to footage of the task. A link, never an upload: taking
   * worker footage before a consent record exists would bypass the machinery
   * `/governance` promises, and a link leaves custody with the site.
   */
  taskVideoUrl?: string | null;
  /** Every footage link the operator shared — the first also fills `taskVideoUrl`. */
  taskVideoUrls?: string[] | null;
  /** The recording-rights grant, recorded with the sentence version. Null = never asked. */
  consent_attestation?: ConsentAttestationRecord | null;
  /** Authority to submit prose; grants no recording, publication or match fee. */
  description_authority?: ConsentAttestationRecord | null;
  /** Explicit per-capture disclosure authority for Claude 3D authoring. */
  claude_authoring_consent?: ConsentAttestationRecord | null;
  /** Explicit per-capture disclosure authority for OpenAI managed-agent 3D authoring. */
  sol_agents_api_consent?: ConsentAttestationRecord | null;
  targetSiteType?: string | null;
  proofPathPreference?: ProofPathPreference | null;
  existingStackReviewWorkflow?: string | null;
  humanGateTopics?: string | null;
  workflowContext?: string | null;
  operatingConstraints?: string | null;
  privacySecurityConstraints?: string | null;
  knownBlockers?: string | null;
  targetRobotTeam?: string | null;
  captureRights?: string | null;
  derivedScenePermission?: string | null;
  datasetLicensingPermission?: string | null;
  payoutEligibility?: string | null;
  pilotOpportunity?: PilotOpportunityInput | null;
  displayCaptureMetadata?: DisplayCaptureMetadata | null;
  realSiteRobotEvalFit?: RealSiteRobotEvalFitInput | null;
}

// Owner assignment
export interface RequestOwner {
  uid?: string | null;
  email?: string | null;
}

// Enrichment data (can be added later)
export interface EnrichmentData {
  companyDomain?: string | null;
  companySize?: string | null;
  geo?: string | null;
  notes?: string | null;
}

// Event timestamps for tracking automations
export interface RequestEvents {
  confirmationEmailSentAt?: FirebaseFirestore.Timestamp | null;
  slackNotifiedAt?: FirebaseFirestore.Timestamp | null;
  crmSyncedAt?: FirebaseFirestore.Timestamp | null;
}

export interface DraftMessage {
  subject: string;
  body: string;
}

export type RequestQueueKey =
  | "inbound_request_review"
  | "exact_site_hosted_review_queue";

export type GrowthWedgeKey = "exact_site_hosted_review";

export interface OpsAutomationEnvelope {
  status?: string;
  queue?: RequestQueueKey | string;
  queue_label?: string | null;
  intent?: string;
  wedge_key?: GrowthWedgeKey | null;
  filter_tags?: string[];
  next_action?: string | null;
  recommended_path?: string | null;
  confidence?: number | null;
  requires_human_review?: boolean | null;
  block_reason_code?: string | null;
  retryable?: boolean | null;
  provider?: string | null;
  runtime?: string | null;
  model?: string | null;
  tool_mode?: string | null;
  execution_id?: string | null;
  session_key?: string | null;
  last_error?: string | null;
  last_attempt_at?: FirebaseFirestore.Timestamp | string | null;
  processed_at?: FirebaseFirestore.Timestamp | string | null;
  recommendation?: string | null;
  rationale?: string | null;
  market_fit_score?: number | null;
  device_fit_score?: number | null;
  invite_readiness_score?: number | null;
  market_summary?: string | null;
  market_context?: Record<string, unknown> | null;
  draft_email?: DraftMessage | null;
  qualification_state_recommendation?: QualificationState | null;
  opportunity_state_recommendation?: OpportunityState | null;
  missing_information?: string[];
  internal_summary?: string | null;
  buyer_follow_up?: DraftMessage | null;
}

export type CalendarDisposition =
  | "not_needed_yet"
  | "eligible_optional"
  | "recommended"
  | "required_before_next_step";

export type StructuredIntakeMode =
  | "structured_intake_first"
  | "calendar_accelerated";

export type ProofPathOutcome =
  | "exact_site"
  | "adjacent_site"
  | "scoped_follow_up"
  | "operator_handoff";

export type ProofReadyOutcome =
  | "proof_ready_intake"
  | "needs_clarification"
  | "operator_handoff";

export type SiteOperatorClaimOutcome =
  | "not_site_operator"
  | "site_claim_needs_detail"
  | "site_claim_needs_access_boundary"
  | "site_claim_access_boundary_ready";

export type AccessBoundaryOutcome =
  | "not_applicable"
  | "needs_access_rules"
  | "needs_privacy_security_boundary"
  | "needs_commercialization_boundary"
  | "access_boundary_defined";

export interface StructuredIntakeSummary {
  mode: StructuredIntakeMode;
  primary_cta: string;
  secondary_cta: string;
  calendar_disposition: CalendarDisposition;
  calendar_reasons: string[];
  missing_structured_fields: string[];
  missing_structured_field_labels: string[];
  owner_lane: string;
  recommended_path: string;
  next_action: string;
  routing_summary: string;
  calendar_summary: string;
  proof_path_summary: string;
  proof_ready_outcome: ProofReadyOutcome;
  proof_path_outcome: ProofPathOutcome;
  proof_readiness_score: number;
  proof_ready_criteria: string[];
  missing_proof_ready_fields: string[];
  site_operator_claim_outcome: SiteOperatorClaimOutcome;
  access_boundary_outcome: AccessBoundaryOutcome;
  site_claim_readiness_score: number;
  site_claim_criteria: string[];
  missing_site_claim_fields: string[];
  pilot_opportunity_outcome: PilotOpportunityOutcome;
  pilot_opportunity_gate_criteria: string[];
  missing_pilot_opportunity_fields: string[];
}

export interface PipelineArtifacts {
  readiness_decision_uri?: string | null;
  readiness_report_uri?: string | null;
  qualification_quality_report_uri?: string | null;
  qualification_summary_uri?: string | null;
  capture_quality_summary_uri?: string | null;
  rights_and_compliance_summary_uri?: string | null;
  capturer_payout_recommendation_uri?: string | null;
  privacy_processed_video_uri?: string | null;
  world_model_video_uri?: string | null;
  privacy_processing_manifest_uri?: string | null;
  privacy_verification_report_uri?: string | null;
  provider_run_manifest_uri?: string | null;
  preview_manifest_uri?: string | null;
  worldlabs_request_manifest_uri?: string | null;
  worldlabs_input_manifest_uri?: string | null;
  worldlabs_input_video_uri?: string | null;
  worldlabs_operation_manifest_uri?: string | null;
  worldlabs_world_manifest_uri?: string | null;
  worldlabs_preview_thumbnail_uri?: string | null;
  worldlabs_preview_pano_uri?: string | null;
  worldlabs_spz_manifest_uri?: string | null;
  worldlabs_collider_mesh_uri?: string | null;
  worldlabs_launch_url?: string | null;
  opportunity_handoff_uri?: string | null;
  human_actions_required_uri?: string | null;
  agent_review_bundle_uri?: string | null;
  agent_readiness_memo_uri?: string | null;
  dashboard_summary_uri?: string | null;
  scene_deployment_summary_uri?: string | null;
  launch_gate_summary_uri?: string | null;
  scene_memory_manifest_uri?: string | null;
  scene_memory_readiness_uri?: string | null;
  conditioning_bundle_uri?: string | null;
  preview_simulation_manifest_uri?: string | null;
  presentation_world_manifest_uri?: string | null;
  runtime_demo_manifest_uri?: string | null;
  authoritative_runtime_render_manifest_uri?: string | null;
  site_world_spec_uri?: string | null;
  site_world_registration_uri?: string | null;
  site_world_health_uri?: string | null;
  site_normalization_package_uri?: string | null;
  benchmark_suite_manifest_uri?: string | null;
  compatibility_matrix_uri?: string | null;
  recapture_diff_uri?: string | null;
  launchable_export_bundle_uri?: string | null;
  post_training_data_package_uri?: string | null;
  delivery_manifest_uri?: string | null;
  robot_eval_dataset_manifest_uri?: string | null;
  robot_eval_legacy_manifest_uri?: string | null;
  robot_eval_site_card_uri?: string | null;
  robot_eval_task_cards_uri?: string | null;
  robot_eval_scenario_cards_uri?: string | null;
  robot_eval_cards_uri?: string | null;
  robot_eval_annotation_backlog_uri?: string | null;
  robot_eval_proof_boundaries_uri?: string | null;
  robot_rights_packet_uri?: string | null;
  robot_rights_ledger_uri?: string | null;
  robot_task_ontology_v1_uri?: string | null;
  robot_task_library_uri?: string | null;
  robot_scenario_family_library_uri?: string | null;
  robot_scenario_library_uri?: string | null;
  robot_scoring_methodology_uri?: string | null;
  robot_eval_task_thresholds_uri?: string | null;
  robot_eval_publication_readiness_uri?: string | null;
  robot_eval_scene_asset_inventory_uri?: string | null;
  robot_eval_scene_asset_dependency_audit_uri?: string | null;
  robot_eval_scene_asset_preflight_uri?: string | null;
  robot_eval_scene_asset_inspection_uri?: string | null;
  robot_eval_scene_frame_estimate_uri?: string | null;
  robot_eval_collider_proxy_plan_uri?: string | null;
  robot_eval_cpu_scene_proxy_manifest_uri?: string | null;
  robot_eval_cpu_preflight_scorecard_uri?: string | null;
  robot_eval_task_anchor_proposal_manifest_uri?: string | null;
  robot_eval_episode_spec_manifest_uri?: string | null;
  robot_eval_episode_specs_uri?: string | null;
  robot_eval_spawn_pose_validation_manifest_uri?: string | null;
  robot_eval_cpu_preflight_manifest_uri?: string | null;
  robot_eval_pre_gpu_readiness_summary_uri?: string | null;
  robot_eval_cpu_simulator_preflight_manifest_uri?: string | null;
  robot_eval_gpu_handoff_packet_uri?: string | null;
  robot_eval_gpu_owner_system_proof_schema_uri?: string | null;
  robot_eval_gpu_run_checklist_uri?: string | null;
  robot_eval_owner_gpu_simulator_execution_blocked_manifest_uri?: string | null;
  recorded_trace_eval_report_uri?: string | null;
  policy_eval_report_uri?: string | null;
  robot_pov_evidence_requirements_uri?: string | null;
  human_demo_evidence_requirements_uri?: string | null;
  robot_team_test_submission_modalities_uri?: string | null;
  robot_failure_taxonomy_uri?: string | null;
  prediction_outcome_ledger_uri?: string | null;
  prediction_vs_actual_summary_uri?: string | null;
  robot_eval_methodology_summary_uri?: string | null;
  robot_eval_job_request_uri?: string | null;
  robot_eval_scheduler_decision_uri?: string | null;
  robot_eval_worker_launch_plan_uri?: string | null;
  robot_eval_worker_manifest_uri?: string | null;
  robot_eval_gpu_provider_launch_request_uri?: string | null;
  robot_eval_gpu_provider_launcher_result_uri?: string | null;
  robot_eval_runpod_provider_adapter_result_uri?: string | null;
  robot_eval_gpu_cost_control_ledger_uri?: string | null;
  robot_eval_startup_architecture_audit_uri?: string | null;
  robot_eval_worker_runtime_manifest_uri?: string | null;
  robot_eval_worker_runtime_preflight_uri?: string | null;
  robot_eval_job_run_manifest_uri?: string | null;
  robot_eval_job_proof_boundary_uri?: string | null;
  robot_eval_job_blocked_manifest_uri?: string | null;
}

export type ProviderRunStatus =
  | "not_requested"
  | "queued"
  | "submitted"
  | "processing"
  | "succeeded"
  | "failed";

export interface ProviderRunSummary {
  provider_name?: string | null;
  provider_model?: string | null;
  provider_run_id?: string | null;
  status?: ProviderRunStatus | null;
  preview_manifest_uri?: string | null;
  operation_id?: string | null;
  world_id?: string | null;
  worldlabs_launch_url?: string | null;
  cost_usd?: number | null;
  latency_ms?: number | null;
  failure_reason?: string | null;
  provenance?: Record<string, unknown> | null;
}

export interface RobotEvalDatasetCardArtifactUris {
  post_training_data_package_uri?: string | null;
  delivery_manifest_uri?: string | null;
  manifest_uri?: string | null;
  legacy_manifest_uri?: string | null;
  site_card_uri?: string | null;
  task_cards_uri?: string | null;
  scenario_cards_uri?: string | null;
  eval_cards_uri?: string | null;
  annotation_backlog_uri?: string | null;
  proof_boundaries_uri?: string | null;
  rights_packet_uri?: string | null;
  rights_ledger_uri?: string | null;
  task_ontology_v1_uri?: string | null;
  task_library_uri?: string | null;
  scenario_family_library_uri?: string | null;
  scenario_library_uri?: string | null;
  scoring_methodology_uri?: string | null;
  task_thresholds_uri?: string | null;
  publication_readiness_uri?: string | null;
  scene_asset_inventory_uri?: string | null;
  scene_asset_dependency_audit_uri?: string | null;
  scene_asset_preflight_uri?: string | null;
  scene_asset_inspection_uri?: string | null;
  scene_frame_estimate_uri?: string | null;
  collider_proxy_plan_uri?: string | null;
  cpu_scene_proxy_manifest_uri?: string | null;
  cpu_preflight_scorecard_uri?: string | null;
  task_anchor_proposal_manifest_uri?: string | null;
  episode_spec_manifest_uri?: string | null;
  episode_specs_uri?: string | null;
  spawn_pose_validation_manifest_uri?: string | null;
  cpu_preflight_manifest_uri?: string | null;
  pre_gpu_readiness_summary_uri?: string | null;
  cpu_simulator_preflight_manifest_uri?: string | null;
  gpu_handoff_packet_uri?: string | null;
  gpu_owner_system_proof_schema_uri?: string | null;
  gpu_run_checklist_uri?: string | null;
  owner_gpu_simulator_execution_blocked_manifest_uri?: string | null;
  recorded_trace_eval_report_uri?: string | null;
  policy_eval_report_uri?: string | null;
  robot_team_test_submission_modalities_uri?: string | null;
  prediction_outcome_ledger_uri?: string | null;
  prediction_vs_actual_summary_uri?: string | null;
}

export interface RobotEvalDatasetSummary {
  dataset_state?: string | null;
  dataset_statuses?: string[];
  ready_to_evaluate_publishable?: boolean | null;
  publication_label?: string | null;
  required_artifact_status?: string | null;
  missing_required_artifacts?: string[];
  missing_proof_labels?: string[];
  task_count?: number | null;
  scenario_count?: number | null;
  site_card_count?: number | null;
  task_card_count?: number | null;
  scenario_card_count?: number | null;
  eval_card_count?: number | null;
  annotation_backlog_count?: number | null;
  prediction_record_count?: number | null;
  manifest_uri?: string | null;
  card_artifact_uris?: RobotEvalDatasetCardArtifactUris | null;
  claim_boundary?: Record<string, unknown> | null;
}

export interface RobotEvalJobSummary {
  status?: string | null;
  job_request_uri?: string | null;
  scheduler_decision_uri?: string | null;
  worker_launch_plan_uri?: string | null;
  worker_manifest_uri?: string | null;
  gpu_provider_launch_request_uri?: string | null;
  gpu_provider_launcher_result_uri?: string | null;
  runpod_provider_adapter_result_uri?: string | null;
  gpu_cost_control_ledger_uri?: string | null;
  startup_architecture_audit_uri?: string | null;
  worker_runtime_manifest_uri?: string | null;
  worker_runtime_preflight_uri?: string | null;
  job_run_manifest_uri?: string | null;
  proof_boundary_uri?: string | null;
  blocked_manifest_uri?: string | null;
  simulator_execution_proven?: boolean | null;
  rank_fidelity_result_proven?: boolean | null;
  public_claim_upgrade_allowed?: boolean | null;
}

export interface RobotEvalPreflightSummary {
  status?: string | null;
  scene_asset_preflight_status?: string | null;
  episode_spec_status?: string | null;
  episode_count?: number | null;
  cpu_simulator_preflight_status?: string | null;
  local_cpu_preflight_smoke_ran?: boolean | null;
  ready_for_owner_gpu_preflight?: boolean | null;
  owner_gpu_simulator_execution_proven?: boolean | null;
  dependency_warning_count?: number | null;
  missing_dependency_count?: number | null;
  remote_ref_count?: number | null;
  real_collider_proven?: boolean | null;
  proxy_estimated?: boolean | null;
  missing_collider?: boolean | null;
  review_required?: boolean | null;
  collider_backend_labels?: string[];
  collider_backend_blockers?: string[];
  install_instructions?: string[];
  scene_asset_inventory_uri?: string | null;
  scene_asset_dependency_audit_uri?: string | null;
  scene_asset_preflight_uri?: string | null;
  scene_asset_inspection_uri?: string | null;
  scene_frame_estimate_uri?: string | null;
  collider_proxy_plan_uri?: string | null;
  cpu_scene_proxy_manifest_uri?: string | null;
  cpu_preflight_scorecard_uri?: string | null;
  task_anchor_proposal_manifest_uri?: string | null;
  episode_spec_manifest_uri?: string | null;
  episode_specs_uri?: string | null;
  spawn_pose_validation_manifest_uri?: string | null;
  cpu_preflight_manifest_uri?: string | null;
  pre_gpu_readiness_summary_uri?: string | null;
  cpu_simulator_preflight_manifest_uri?: string | null;
  gpu_handoff_packet_uri?: string | null;
  gpu_owner_system_proof_schema_uri?: string | null;
  gpu_run_checklist_uri?: string | null;
  owner_gpu_simulator_execution_blocked_manifest_uri?: string | null;
  simulator_execution_proven?: boolean | null;
  rank_fidelity_result_proven?: boolean | null;
  non_ranking_operational_claim_validated?: boolean | null;
  public_claim_upgrade_allowed?: boolean | null;
}

export interface BuyerTrustScore {
  score: number;
  band: "high" | "medium" | "low";
  reasons: string[];
}

export interface RobotCapabilityEnvelope {
  embodiment_type?: string | null;
  minimum_path_width_m?: number | null;
  maximum_reach_m?: number | null;
  maximum_payload_kg?: number | null;
  sensor_requirements?: string[];
  controller_interface_assumptions?: string[];
  safety_envelope?: string[];
  facility_constraints?: string[];
}

export interface RightsAndComplianceSummary {
  consent_scope?: string[];
  export_entitlements?: string[];
  customer_specific_sharing?: string[];
  audit_trail_uri?: string | null;
  retention_policy?: string | null;
}

export type RequestCapturePolicyTier =
  | "approved_capture"
  | "review_required"
  | "permission_required"
  | "not_allowed";

export type RequestRightsStatus =
  | "unknown"
  | "verified"
  | "permission_required"
  | "blocked";

export type RequestQuoteStatus =
  | "not_started"
  | "buyer_ready"
  | "quoted"
  | "paid";

export type RequestCaptureStatus =
  | "not_requested"
  | "capture_requested"
  | "under_review"
  | "approved"
  | "needs_recapture"
  | "paid";

export interface BuyerReviewAccess {
  buyer_review_url?: string | null;
  token_issued_at?: FirebaseFirestore.Timestamp | string | null;
  last_sent_at?: FirebaseFirestore.Timestamp | string | null;
}

export interface ProofPathMilestones {
  exact_site_requested_at?: FirebaseFirestore.Timestamp | string | null;
  qualified_inbound_at?: FirebaseFirestore.Timestamp | string | null;
  proof_pack_delivered_at?: FirebaseFirestore.Timestamp | string | null;
  proof_pack_reviewed_at?: FirebaseFirestore.Timestamp | string | null;
  hosted_review_ready_at?: FirebaseFirestore.Timestamp | string | null;
  hosted_review_started_at?: FirebaseFirestore.Timestamp | string | null;
  hosted_review_follow_up_at?: FirebaseFirestore.Timestamp | string | null;
  artifact_handoff_delivered_at?: FirebaseFirestore.Timestamp | string | null;
  artifact_handoff_accepted_at?: FirebaseFirestore.Timestamp | string | null;
  human_commercial_handoff_at?: FirebaseFirestore.Timestamp | string | null;
}

export type ProofPathMilestoneKey =
  | "proof_pack_delivered"
  | "proof_pack_reviewed"
  | "hosted_review_ready"
  | "hosted_review_started"
  | "hosted_review_follow_up"
  | "artifact_handoff_delivered"
  | "artifact_handoff_accepted"
  | "human_commercial_handoff";

export interface OpsSummary {
  assigned_region_id?: string | null;
  rights_status?: RequestRightsStatus | null;
  capture_policy_tier?: RequestCapturePolicyTier | null;
  capture_status?: RequestCaptureStatus | null;
  recapture_reason?: string | null;
  quote_status?: RequestQuoteStatus | null;
  next_step?: string | null;
  last_buyer_ready_at?: FirebaseFirestore.Timestamp | string | null;
  proof_path?: ProofPathMilestones | null;
}

export interface PrivacyProcessingSummary {
  status?: string | null;
  mode?: string | null;
  fallback_used?: boolean | null;
  people_detected?: number | null;
  people_removed?: number | null;
  face_anonymized_segments?: string[];
  raw_retained?: boolean | null;
  fail_closed?: boolean | null;
}

export interface EvaluationReadinessSummary {
  qualification_state?: QualificationState;
  opportunity_state?: OpportunityState;
  capture_source?: string | null;
  capture_modality?: string | null;
  buyer_trust_score?: BuyerTrustScore;
  qualification_summary?: Record<string, unknown> | null;
  capture_quality_summary?: Record<string, unknown> | null;
  // PIPE-02: the rights/privacy verdict from the pipeline's rights_provenance_review.
  // The WebApp must gate buyer/reviewer-facing progression on the VERDICT, not on the
  // mere presence of a rights-report URI (a needs_review capture still emits the URI).
  rights_review_status?: "cleared" | "needs_review" | "blocked" | null;
  benchmark_coverage_status?: "missing" | "partial" | "ready" | null;
  benchmark_task_count?: number | null;
  export_readiness_status?: "missing" | "partial" | "ready" | null;
  recapture_status?: "not_requested" | "no_prior_baseline" | "unchanged" | "changed" | "review_required" | null;
  recapture_required?: boolean | null;
  freshness_date?: string | null;
  missing_evidence?: string[];
  privacy_processing?: PrivacyProcessingSummary;
  capability_envelope?: RobotCapabilityEnvelope;
  rights_and_compliance?: RightsAndComplianceSummary;
  exports_available?: string[];
  task_categories?: string[];
  runtime_label?: string | null;
  native_world_model_status?: "primary_ready" | "not_ready" | null;
  native_world_model_primary?: boolean | null;
  provider_fallback_preview_status?: "fallback_available" | "not_requested" | null;
  provider_fallback_only?: boolean | null;
  runtime_health_status?: string | null;
  runtime_launchable?: boolean | null;
  runtime_registration_status?: string | null;
  evaluation_prep_summary?: Record<string, unknown> | null;
  alpha_readiness?: Record<string, unknown> | null;
  robot_eval_dataset_summary?: RobotEvalDatasetSummary | null;
  robot_eval_job_summary?: RobotEvalJobSummary | null;
  robot_eval_preflight_summary?: RobotEvalPreflightSummary | null;
  preview_status?: ProviderRunStatus | "preview_unavailable" | null;
  provider_run?: ProviderRunSummary | null;
}

export type DerivedAssetStatus =
  | "not_requested"
  | "prep_ready"
  | "generating"
  | "generated"
  | "failed"
  | "review_required";

export interface DerivedAssetEntry {
  status: DerivedAssetStatus;
  manifest_uri?: string | null;
  artifact_uri?: string | null;
  updated_at?: FirebaseFirestore.Timestamp | string | null;
}

export interface DerivedAssetsAttachment {
  scene_memory?: DerivedAssetEntry;
  preview_simulation?: DerivedAssetEntry;
  validation_package?: DerivedAssetEntry;
  dataset_package?: DerivedAssetEntry;
  synced_at?: FirebaseFirestore.Timestamp | string | null;
}

export interface PipelineAttachment {
  buyer_request_id?: string | null;
  capture_job_id?: string | null;
  scene_id: string;
  capture_id: string;
  pipeline_prefix: string;
  artifacts: PipelineArtifacts;
  synced_at?: FirebaseFirestore.Timestamp | string | null;
  /** Older records carry the verdict here; the Pipeline now reports it on `evaluation_readiness`. */
  rights_review_status?: "cleared" | "needs_review" | "blocked" | null;
}

// The full inbound request document stored in Firestore
/**
 * The deterministic site-task verdict, persisted at submission time.
 *
 * Computed by `triageGateAnswers` in `client/src/lib/gateTriage.ts` from
 * the operator's own dropdown answers, before any model runs. It is stored
 * rather than recomputed downstream so the qualification agent can be told what
 * was already decided, and so an auditor can see the same verdict the operator
 * saw. The agent may lower the outcome this implies; it may never raise it.
 */
export interface SiteTaskTriageSummary {
  disposition: "qualified" | "needs_conversation" | "not_now";
  /** Gate field ids that blocked, e.g. "serviceArea", "sceneStability". */
  blocking_field_ids: string[];
  /** Blocking reasons in the operator's own words, with what would flip each. */
  blockers: string[];
  /** Marginal answers a form cannot settle — the agenda for a call. */
  open_questions: string[];
  /**
   * The gate ids behind `open_questions`, so a reader can ask what kind of
   * question each one is. Needed to tell a question about the room, which
   * footage answers better than a conversation, from one about the business,
   * which no camera answers. Absent on rows stored before this existed, and
   * readers must treat absent as "cannot tell" and keep the call.
   */
  open_question_field_ids?: string[];
  /** Gate ids left unanswered. A blank never counts as a pass. */
  unanswered_field_ids: string[];
  incomplete: boolean;
  evaluated_at: string;
  /**
   * Present only on a job whose site confirmed its task at submission (owner
   * decision 2026-11-07): the unanswered gates carried as disclosed unknowns,
   * which hold neither the screen nor an evaluation. Absent on every older job.
   */
  disclosed_unknown_field_ids?: string[];
  /**
   * Present when a screening call re-scored the site (`recordSiteTaskCallOutcome`):
   * which marginal answers the call settled, which answers it added, who
   * recorded it and why. Absent means the verdict is the form's alone.
   */
  call_resolution?: {
    cleared_field_ids: string[];
    answered_field_ids: string[];
    resolved_by: string;
    resolved_at: string;
    note: string;
  } | null;
}

/**
 * What the footage reader found, kept beside the gate verdict it bears on.
 *
 * Top-level rather than inside `request` for the same reason
 * `site_task_triage` is: these are derived findings about a submission, not
 * things the submitter told us, and the encryption boundary spreads the top
 * level so derived state survives a round trip intact.
 */
/**
 * The video reader's educated estimates of the job, so the site is never asked
 * to measure (`jobEstimatesSchema`). Estimates, never measurements; null where
 * the footage gave no basis.
 */
export interface SiteVideoJobEstimates {
  object: string | null;
  object_largest_side_m: number | null;
  object_mass_kg_low: number | null;
  object_mass_kg_high: number | null;
  object_surface: "matte" | "shiny" | "transparent" | "mixed" | null;
  /** What is done to the object. Absent on readings made before it was asked; read as null. */
  job_kind?: "pick_and_place" | "palletizing" | "machine_tending" | "transport" | "other" | null;
  /** Anything done to the object besides carrying it, as -ing words. Absent on older readings; read as []. */
  other_actions?: string[];
  pick_to_place_m: number | null;
  pick_height_m: number | null;
  place_height_m: number | null;
  front_clearance_m: number | null;
  other_items_likely: string[];
  cycle_seconds: number | null;
  basis: string | null;
}

export interface SiteVideoEvidenceSummary {
  status: "analysed" | "unreadable" | "skipped" | "failed";
  /** Null unless status is "analysed". */
  footage_status: "usable" | "partially_usable" | "unusable" | null;
  /** Fields where footage disagreed with the operator. The only part that moves a verdict. */
  contradictions: Array<{ field_id: string; observation: string; confidence: number }>;
  /** Fields where footage agreed. Recorded for the reviewer; changes nothing. */
  corroborations: Array<{ field_id: string; observation: string; confidence: number }>;
  /** What the reader looked for and could not see. */
  not_evidenced: string[];
  /** Cycle time measured off timestamps, not self-reported. */
  measured_cycle_seconds: number | null;
  measured_cycle_band: string | null;
  people_relationship_to_work: string | null;
  /** Footage centred on identifiable people. Routes to a human; never changes a verdict. */
  privacy_flag: boolean;
  summary: string | null;
  /** Absent on summaries written before estimates existed. */
  job_estimates?: SiteVideoJobEstimates | null;
  /** Populated when status is "unreadable" or "failed" — e.g. a share page rather than a file. */
  error_code: string | null;
  model: string | null;
  evaluated_at: string;
}

export interface InboundRequest {
  requestId: string;
  /** The kinds of robot the site wants (owner, 2026-12-01; `robotPreference.ts`), each once; absent: any kind. */
  robot_kinds_wanted?: string[];
  /** The job's optional start and end date (owner, 2026-12-08; `jobDates.ts`), YYYY-MM-DD each. */
  job_start_date?: string;
  job_end_date?: string;
  /**
   * The site account that owns the job, once saved to one: the claim route, or
   * a job started from a signed-in site workspace. This controls account
   * access; new capture ownership is bound separately before video arrives.
   */
  account_owner_uid?: string | null;
  /** Immutable source subject; account claims never rewrite it. */
  capture_owner_uid?: string;
  capture_owner_bound_at_iso?: string;
  /** Hash of the public form's private retry token; never store the token itself. */
  intake_retry_token_hash?: string | null;
  site_submission_id: string;
  buyer_request_id?: string | null;
  queue_key?: RequestQueueKey | null;
  growth_wedge?: GrowthWedgeKey | null;
  queue_tags?: string[];
  createdAt: FirebaseFirestore.Timestamp;
  status: RequestStatus;
  qualification_state: QualificationState;
  opportunity_state?: OpportunityState | null;
  priority: RequestPriority;
  owner: RequestOwner;
  contact: ContactInfo;
  request: RequestDetails;
  context: RequestContext;
  enrichment: EnrichmentData;
  events: RequestEvents;
  ops_automation?: OpsAutomationEnvelope;
  structured_intake?: StructuredIntakeSummary;
  site_task_triage?: SiteTaskTriageSummary | null;
  /**
   * Where each gate answer came from, keyed by field id.
   *
   * Absent for every submission that arrived through the form, and absent reads
   * as `operator_stated` — the site answered its own questions. It is populated
   * only when a request was converted from an outbound prospect, where some
   * answers are our hypothesis rather than anybody's statement, and it is what
   * keeps a guess from dispatching a capture.
   *
   * Top-level with the other derived state, so it survives the encryption round
   * trip: `contact` and `request` are rebuilt field by field, the rest is spread.
   */
  site_task_gate_sources?: GateAnswerSources | null;
  /**
   * The gate answers the operator confirmed with the brief (`confirmBrief`).
   * Read through `gateAnswersOnFile`, never directly: before confirmation the
   * answers on file are `request.siteTaskGates`.
   */
  siteTaskGates?: Record<string, string> | null;
  site_video_evidence?: SiteVideoEvidenceSummary | null;
  /**
   * The job estimates read off the site's uploaded walkthrough by its coverage
   * review (`capture-coverage.ts`), the one reading every website job gets.
   * They feed only robot fit and the readiness report, never qualification.
   */
  walkthrough_job_estimates?: { capture_id: string; job_estimates: SiteVideoJobEstimates; reviewed_at_iso: string } | null;
  /** The last match run against the robot-team registry. Derived, like the triage. */
  site_match?: SiteMatchSummaryRecord | null;
  human_review_required?: boolean | null;
  automation_confidence?: number | null;
  buyer_review_access?: BuyerReviewAccess;
  ops?: OpsSummary | null;
  pipeline?: PipelineAttachment;
  /**
   * When the operator confirmed the task brief we drafted.
   *
   * The attestation. Until this exists the gate answers are our reading of
   * their evidence rather than their statement of it, so nothing downstream
   * may treat the verdict as theirs.
   */
  site_task_brief_confirmed_at?: FirebaseFirestore.Timestamp | string | null;
  derived_assets?: DerivedAssetsAttachment;
  evaluation_readiness?: EvaluationReadinessSummary;
  // R047: recorded Terms of Service / Privacy Policy acceptance for the buyer/operator.
  terms_acceptance?: TermsAcceptanceRecord | null;
  /** The Privacy Policy version the job was submitted under, written once at creation (see inbound-request.ts). */
  privacy_version_at_submission?: string;
  /** An internal test job's marker, written once at creation by the internal route (`server/utils/internalTestJob.ts`). */
  internal_test?: InternalTestMarker;
  debug: {
    schemaVersion: number;
    autoCreatedByPipeline?: boolean;
  };
}

export interface ContactInfoStored {
  firstName: EncryptableString;
  lastName: EncryptableString;
  email: EncryptableString;
  roleTitle: EncryptableString;
  company: EncryptableString;
}

export interface PlaceLocationMetadataStored {
  source?: string | null;
  placeId?: EncryptableString | null;
  formattedAddress?: EncryptableString | null;
  lat?: number | null;
  lng?: number | null;
  city?: EncryptableString | null;
  state?: EncryptableString | null;
  country?: EncryptableString | null;
  postalCode?: EncryptableString | null;
}

export interface DisplayCaptureMetadataStored {
  targetName?: EncryptableString | null;
  addressLabel?: EncryptableString | null;
  requestId?: string | null;
  captureJobId?: string | null;
  captureBrief?: EncryptableString | null;
  privacyReminder?: EncryptableString | null;
  allowedAdvisoryHints?: DisplayAdvisoryScanHint[];
}

export interface RealSiteRobotEvalFitSiteCardInputStored {
  siteType?: EncryptableString | null;
  knownGeometryAssets?: EncryptableString | null;
  visualConditions?: EncryptableString | null;
  dynamicConditions?: EncryptableString | null;
  safetyConstraints?: EncryptableString | null;
  robotRelevantMetadata?: EncryptableString | null;
}

export interface RealSiteRobotEvalFitTaskCardInputStored {
  task?: EncryptableString | null;
  startState?: EncryptableString | null;
  successDefinition?: EncryptableString | null;
  failureDefinition?: EncryptableString | null;
  requiredMetrics?: EncryptableString | null;
}

export interface RealSiteRobotEvalFitScenarioCardInputStored {
  normalScenario?: EncryptableString | null;
  variation?: EncryptableString | null;
  edgeCase?: EncryptableString | null;
  knownRisk?: EncryptableString | null;
}

export interface RealSiteRobotEvalFitEvalCardInputStored {
  robotOrPolicyTested?: EncryptableString | null;
  preferredReviewPath?: EncryptableString | null;
  resultsValidationExpectations?: EncryptableString | null;
  predictedVsActualHistory?: EncryptableString | null;
}

export interface RealSiteRobotEvalFitInputStored {
  siteCardInput?: RealSiteRobotEvalFitSiteCardInputStored | null;
  taskCardInput?: RealSiteRobotEvalFitTaskCardInputStored | null;
  scenarioCardInput?: RealSiteRobotEvalFitScenarioCardInputStored | null;
  evalCardInput?: RealSiteRobotEvalFitEvalCardInputStored | null;
}

export interface PilotOpportunityInputStored {
  requested: boolean;
  visibility: PilotOpportunityVisibility;
  approvedRobotTeamEmails?: EncryptableString[];
  anonymizedSummary?: EncryptableString | null;
  benchmarkProfile?: EncryptableString | null;
  objectProfile?: EncryptableString | null;
  operationalProfile?: EncryptableString | null;
  integrationEnvironment?: EncryptableString | null;
  rolloutReadiness?: EncryptableString | null;
  dataUsePermissions: PilotDataUsePermissions;
}

export interface RequestDetailsStored {
  budgetBucket: BudgetBucket;
  requestedLanes: RequestedLane[];
  helpWith: HelpWithOption[];
  details?: EncryptableString | null;
  buyerType: BuyerType;
  commercialRequestPath?: CommercialRequestPath | null;
  siteName: EncryptableString;
  siteLocation: EncryptableString;
  siteLocationMetadata?: PlaceLocationMetadataStored | null;
  taskStatement: EncryptableString;
  /**
   * Enum tokens only (`austin_metro`, `stable`, …), so they are stored in the
   * clear: they carry no personal data, and a queryable gate answer is what
   * makes a re-run reproduce the same verdict. Losing these on write was why a
   * retried lead silently dropped its narrative review.
   */
  siteTaskGates?: Record<string, string> | null;
  /** An enum token like the gates, and stored in the clear for the same reason. */
  capture_mode?: CaptureMode | null;
  /** Also an enum token, also queryable: a residency hold has to be auditable. */
  capture_region?: CaptureRegion | null;
  /** Whether the site said it already holds footage. Drives reuse, not routing. */
  has_existing_footage?: boolean | null;
  siteTaskSpec?: Record<string, string> | null;
  /** Operator prose. Encrypted: a task description can name people and process. */
  taskDescription?: EncryptableString | null;
  whatGoesWrong?: EncryptableString | null;
  /** Encrypted — a footage link identifies the site and is shared in confidence. */
  taskVideoUrl?: EncryptableString | null;
  /** Each link encrypted in place, same reason as `taskVideoUrl`. */
  taskVideoUrls?: (EncryptableString | null)[] | null;
  /** The attestation fact: enum-like, queryable, and how a takedown proves its basis. */
  consent_attestation?: ConsentAttestationRecord | null;
  description_authority?: ConsentAttestationRecord | null;
  targetSiteType?: EncryptableString | null;
  proofPathPreference?: ProofPathPreference | null;
  existingStackReviewWorkflow?: EncryptableString | null;
  humanGateTopics?: EncryptableString | null;
  workflowContext?: EncryptableString | null;
  operatingConstraints?: EncryptableString | null;
  privacySecurityConstraints?: EncryptableString | null;
  knownBlockers?: EncryptableString | null;
  targetRobotTeam?: EncryptableString | null;
  captureRights?: EncryptableString | null;
  derivedScenePermission?: EncryptableString | null;
  datasetLicensingPermission?: EncryptableString | null;
  payoutEligibility?: EncryptableString | null;
  pilotOpportunity?: PilotOpportunityInputStored | null;
  displayCaptureMetadata?: DisplayCaptureMetadataStored | null;
  realSiteRobotEvalFit?: RealSiteRobotEvalFitInputStored | null;
}

export interface InboundRequestStored
  extends Omit<InboundRequest, "contact" | "request"> {
  contact: ContactInfoStored;
  request: RequestDetailsStored;
}

// Request payload from frontend form submission
export interface InboundRequestPayload {
  requestId: string;
  /** Optional capability for recovering this anonymous submission after a lost response. */
  retryToken?: string;
  firstName: string;
  lastName: string;
  company: string;
  roleTitle: string;
  email: string;
  /** Optional legacy commercial context; free intake and assessment never require it. */
  budgetBucket?: BudgetBucket;
  requestedLanes?: RequestedLane[];
  helpWith?: HelpWithOption[];
  buyerType?: BuyerType;
  commercialRequestPath?: CommercialRequestPath;
  siteName?: string;
  siteLocation?: string;
  siteLocationMetadata?: PlaceLocationMetadata | null;
  taskStatement?: string;
  /** Structured qualifying answers, keyed by field id. Enums only. */
  siteTaskGates?: Record<string, string> | null;
  /**
   * Where each gate answer came from, for a request converted from an outbound
   * prospect. Omitted by the public form, and omitted reads as operator-stated.
   *
   * Safe to accept from any caller: the only value that changes anything is
   * `inferred`, and `inferred` can only ever hold a dispatch. Nobody can use
   * this to get a capture started; they can only decline one for themselves.
   */
  gateAnswerSources?: Record<string, string> | null;
  /**
   * Who records the walkthrough: `self_capture` or `site_visit`. Decides
   * whether the service-area gate binds, because that gate is about our
   * driving rather than about the site. Absent means `site_visit`.
   */
  captureMode?: string | null;
  /**
   * Which region the site is in. Asked rather than parsed out of the location,
   * because a residency decision made on a guess reads as a clearance we never
   * had.
   */
  captureRegion?: string | null;
  /**
   * Where to send the record-only link when someone other than the submitter
   * will do the filming — a phone number or an email. Optional, and only acted
   * on for a self-capture in an approved region.
   */
  filmerContact?: string | null;
  /**
   * Whether the site says it already has footage or photographs.
   *
   * Changes what we tell them next, not which funnel they are in. Evidence they
   * already hold gets assessed for both purposes -- does it explain the job,
   * does it cover the work area -- and reused wherever it can be, because
   * making someone film twice for our workflow's benefit is our cost to bear.
   */
  hasExistingFootage?: boolean;
  /** Spec-tier answers. These specify a task; they never gate it. */
  siteTaskSpec?: Record<string, string> | null;
  /** Free-text task description, read by the narrative review against the gates. */
  taskDescription?: string | null;
  /** What goes wrong today. */
  whatGoesWrong?: string | null;
  /** Optional link to footage of the task. Never an upload — see RequestDetails. */
  taskVideoUrl?: string | null;
  /** Up to five footage links; the first mirrors into `taskVideoUrl`. */
  taskVideoUrls?: string[] | null;
  /** The recording-rights grant from the site forms. Absent = client predated the field. */
  consentAttestation?: ConsentAttestationInput | null;
  /** Description-only admission preserves the recording hold until a separate grant. */
  descriptionOnly?: boolean;
  descriptionAuthority?: ConsentAttestationInput | null;
  /** The one box on the site start form: "this is the task I want Blueprint to evaluate" (2026-11-07). */
  taskConfirmation?: ConsentAttestationInput | null;
  /** Optional success criteria the site typed with its task. */
  successCriteria?: { successDefinition?: string | null; successRate?: number | null; cycleTimeSeconds?: number | null } | null;
  /**
   * The kinds of robot the site wants (owner, 2026-12-01; `client/src/lib/robotPreference.ts`): a closed list of robot
   * kinds, each once; absent or empty is any kind. Anything else is refused.
   */
  robotKinds?: unknown;
  /**
   * The job's optional dates (owner, 2026-12-08; `client/src/lib/jobDates.ts`): `{ start, end }`, each YYYY-MM-DD or left
   * out, the end not before the start. Anything else is refused.
   */
  jobDates?: unknown;
  /**
   * The numbers a site typed for its estimate and changed (owner, 2026-12-16; `client/src/lib/jobNumbers.ts`): `{ people,
   * weekHours, perHour }`, each optional. Never the pay. Anything else is refused.
   */
  jobNumbers?: unknown;
  publicTaskListing?: { consent: boolean; statementVersion: string; details: import("../../client/src/types/taskBrowse").TaskListingDetails } | null;
  /** Only sent by the scoped Claude development-test website form. */
  claudeAuthoringConsent?: ConsentAttestationInput | null;
  /** Only sent by the scoped GPT-6.1 Sol managed-agent development-test website form. */
  solAgentsApiConsent?: ConsentAttestationInput | null;
  targetSiteType?: string;
  proofPathPreference?: ProofPathPreference;
  existingStackReviewWorkflow?: string;
  humanGateTopics?: string;
  workflowContext?: string;
  operatingConstraints?: string;
  privacySecurityConstraints?: string;
  knownBlockers?: string;
  targetRobotTeam?: string;
  captureRights?: string;
  derivedScenePermission?: string;
  datasetLicensingPermission?: string;
  payoutEligibility?: string;
  pilotOpportunity?: PilotOpportunityInput | null;
  displayCaptureMetadata?: DisplayCaptureMetadata | null;
  realSiteRobotEvalFit?: RealSiteRobotEvalFitInput | null;
  details?: string;
  // R047: marks the account-creation signup path (buyer/site-operator). The
  // Terms/Privacy acceptance gate below is enforced only for these submissions
  // so shared lead forms (contact, pilot exchange) are unaffected.
  accountSignup?: boolean;
  // R047: buyer/operator acceptance of Terms of Service + Privacy Policy at signup.
  // Used only as a required gate on the server; the persisted version/timestamp
  // are derived server-side, not trusted from these client-reported values.
  acceptedTerms?: boolean;
  termsVersion?: string;
  privacyVersion?: string;
  context: {
    sourcePageUrl: string;
    referrer?: string;
    demandCity?: DemandCityKey | null;
    buyerChannelSource?: BuyerChannelSource | null;
    buyerChannelSourceCaptureMode?: BuyerChannelSourceCaptureMode | null;
    buyerChannelSourceRaw?: string | null;
    utm: UTMParams;
    /** Where the site arrived from, as the browser sends it; cleaned before it is stored (`arrivalSource.ts`). */
    arrivalSource?: unknown;
    timezoneOffset?: number;
    locale?: string;
    userAgent?: string;
  };
  honeypot?: string; // Anti-bot honeypot field
}

// Note attached to a request
export interface RequestNote {
  id?: string;
  content: string;
  authorUid: string;
  authorEmail: string;
  createdAt: FirebaseFirestore.Timestamp;
}

// Lead routing configuration
export interface LeadRoutingRule {
  id: string;
  name: string;
  conditions: {
    budgetBuckets?: BudgetBucket[];
    helpWith?: HelpWithOption[];
    emailDomains?: string[];
  };
  assignTo: RequestOwner;
  priority?: RequestPriority;
  enabled: boolean;
}

// Response from submitInboundRequest endpoint
export interface SubmitInboundRequestResponse {
  /** Signed link to account setup for this saved site job. */
  claimUrl?: string | null;
  ok: boolean;
  requestId: string;
  siteSubmissionId?: string;
  status: RequestStatus;
  message?: string;
  /** Machine-readable refusal reason, e.g. `intake_global_daily_limit`. */
  code?: string;
  /** The form field a refusal is about, when the site can fix it there (`email`, or a text field sent as anything but text,
   * `field_invalid`); `code` then names the reason. */
  field?: "email" | "robotKinds" | "jobDates" | "jobNumbers" | (typeof import("../routes/inbound-request").INTAKE_TEXT_FIELDS)[number];
  /**
   * The site's own link to this submission, issued whatever the screen said.
   *
   * It used to arrive by email, minted only once a request had cleared and been
   * dispatched — so a site that already knew it had passed still had to go and
   * find an inbox for a link that existed a second after it pressed submit.
   *
   * Issued here instead, to everyone. Whether it opens an upload page or a
   * status page is decided live by `authorizeCaptureUpload` each time it is
   * opened, so a blocked site holds something real rather than a promise that
   * we will come back to them — which, for a condition that changes inside
   * their own building, was never a promise we could keep.
   *
   * Absent for robot teams, who have no capture, and absent when the store
   * could not mint it.
   */
  captureUrl?: string | null;
}

export interface SceneDashboardTask {
  task_text: string;
  capture_id: string;
  status: string;
  next_action: "advance to human signoff" | "recapture" | "redesign" | "defer";
  themes: string[];
  memo_path: string;
  memo_uri: string;
}

export interface SceneDashboardCategory {
  counts: {
    ready: number;
    risky: number;
    not_ready_yet: number;
  };
  tasks: SceneDashboardTask[];
}

export interface SceneDashboardSummary {
  schema_version: "v1";
  scene: string;
  site_type?: string;
  overview?: {
    capture_id: string;
    status: string;
    confidence: number | null;
    memo_path: string;
    memo_uri: string;
  };
  whole_home?: {
    capture_id: string;
    status: string;
    confidence: number | null;
    memo_path: string;
    memo_uri: string;
  };
  categories: Record<string, SceneDashboardCategory>;
  task_groups?: Record<string, SceneDashboardCategory>;
  theme_counts: Record<string, number>;
  action_counts: Record<string, number>;
  deployment_summary: {
    total_tasks: number;
    ready_now: number;
    needs_redesign: number;
    outside_robot_envelope: number;
  };
}

// Admin dashboard list item (subset of full InboundRequest)
export interface InboundRequestListItem {
  requestId: string;
  site_submission_id: string;
  buyer_request_id?: string | null;
  queue_key?: RequestQueueKey | null;
  growth_wedge?: GrowthWedgeKey | null;
  queue_tags?: string[];
  createdAt: string; // ISO string for client
  status: RequestStatus;
  qualification_state: QualificationState;
  opportunity_state: OpportunityState;
  priority: RequestPriority;
  contact: {
    firstName: string;
    lastName: string;
    email: string;
    company: string;
  };
  request: {
    budgetBucket: BudgetBucket;
    requestedLanes: RequestedLane[];
    helpWith: HelpWithOption[];
    buyerType: BuyerType;
    commercialRequestPath?: CommercialRequestPath | null;
    siteName: string;
    siteLocation: string;
    siteLocationMetadata?: PlaceLocationMetadata | null;
    taskStatement: string;
    proofPathPreference?: ProofPathPreference | null;
    pilotOpportunity?: PilotOpportunityInput | null;
    displayCaptureMetadata?: DisplayCaptureMetadata | null;
    realSiteRobotEvalFit?: RealSiteRobotEvalFitInput | null;
  };
  owner: RequestOwner;
  ops_automation?: OpsAutomationEnvelope;
  structured_intake?: StructuredIntakeSummary;
  site_task_triage?: SiteTaskTriageSummary | null;
  site_video_evidence?: SiteVideoEvidenceSummary | null;
  /** The last match run against the robot-team registry. Derived, like the triage. */
  site_match?: SiteMatchSummaryRecord | null;
  buyer_review_access?: BuyerReviewAccess;
  ops?: OpsSummary | null;
  pipeline?: PipelineAttachment;
  /**
   * When the operator confirmed the task brief we drafted.
   *
   * The attestation. Until this exists the gate answers are our reading of
   * their evidence rather than their statement of it, so nothing downstream
   * may treat the verdict as theirs.
   */
  site_task_brief_confirmed_at?: FirebaseFirestore.Timestamp | string | null;
  derived_assets?: DerivedAssetsAttachment;
  evaluation_readiness?: EvaluationReadinessSummary;
}

export interface UpdateRequestStatusPayload {
  requestId: string;
  qualification_state: QualificationState;
  opportunity_state?: OpportunityState;
  pilot_opportunity_outcome?: PilotOpportunityOutcome;
  note?: string;
}

// Owner assignment payload
export interface AssignRequestOwnerPayload {
  requestId: string;
  owner: RequestOwner;
}

// Add note payload
export interface AddRequestNotePayload {
  requestId: string;
  content: string;
}

export interface UpdateRequestOpsPayload {
  requestId: string;
  assigned_region_id?: string | null;
  rights_status?: RequestRightsStatus;
  capture_policy_tier?: RequestCapturePolicyTier;
  capture_status?: RequestCaptureStatus;
  recapture_reason?: string | null;
  quote_status?: RequestQuoteStatus;
  next_step?: string | null;
  proof_path_stage?: ProofPathMilestoneKey | null;
  proof_path_stage_action?: "mark" | "clear";
  note?: string;
}
