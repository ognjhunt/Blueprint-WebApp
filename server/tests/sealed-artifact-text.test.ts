// @vitest-environment node
// A digest is over what the producer sent. A schema that edits a value before the digest is checked (`.trim()`) turns a
// correctly sealed artifact with a trailing line break into a "digest mismatch" that sending it again cannot repair.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import canaryFixture from "./fixtures/pipeline-policy-canary-publication.v4.json";
import testbedFixture from "./fixtures/pipeline-testbed-publication-v2.json";
import { crossRuntimeArtifactDigest } from "../utils/crossRuntimeCanonical";
import { parsePipelinePolicyCanaryPublication } from "../utils/policyCanaryWebappSyncContract";
import { verifyProducerArtifact } from "../utils/producerCanonicalArtifact";
import { sealRigidTaskSuccessContract } from "../utils/rigidTaskSuccessContract";
import { siteTaskTestbedPublicationSchema } from "../utils/siteTaskTestbedContract";

/** The fixture with another decision question, sealed again as the producer would seal it. */
function sealedQuestion(question: string) {
  const publication = structuredClone(testbedFixture) as Record<string, any>;
  const previous = publication.decision_evidence_request.decision_question;
  publication.decision_evidence_request.decision_question = question;
  publication.decision_request_canonical_json = publication.decision_request_canonical_json
    .replace(`"decision_question":${JSON.stringify(previous)}`, `"decision_question":${JSON.stringify(question)}`);
  publication.decision_evidence_request.request_digest =
    `sha256:${createHash("sha256").update(publication.decision_request_canonical_json).digest("hex")}`;
  return publication;
}

function verifiesAfterParse(publication: Record<string, any>) {
  const parsed = siteTaskTestbedPublicationSchema.parse(publication) as Record<string, any>;
  return verifyProducerArtifact(parsed.decision_evidence_request, "request_digest", parsed.decision_request_canonical_json);
}

describe("sealed text is verified as sent", () => {
  const question = testbedFixture.decision_evidence_request.decision_question;

  it("accepts a sealed question that ends in a line break, unchanged", () => {
    expect(verifiesAfterParse(sealedQuestion(`${question}\n`))).toBe(true);
  });

  it("still refuses blank text and a changed character", () => {
    expect(siteTaskTestbedPublicationSchema.safeParse(sealedQuestion("  \n")).success).toBe(false);
    const changed = sealedQuestion(`${question}\n`);
    changed.decision_evidence_request.decision_question = `${question}!`;
    expect(verifiesAfterParse(changed)).toBe(false);
  });

  it("accepts a policy canary publication whose sealed text ends in a space", () => {
    const publication = structuredClone(canaryFixture) as Record<string, any>;
    const delivery = publication.result_delivery;
    const projection = publication.policy_canary_result;
    delivery.delivery_digest = crossRuntimeArtifactDigest(delivery, "delivery_digest");
    projection.result_delivery_digest = delivery.delivery_digest;
    projection.blockers = ["provider_capacity_unavailable "];
    projection.projection_digest = crossRuntimeArtifactDigest(projection, "projection_digest");
    projection.notification_delivery.run_result_digest = projection.report.result_digest;
    const blockers = parsePipelinePolicyCanaryPublication(publication);
    expect("blockers" in blockers ? blockers.blockers : [])
      .not.toContain("policy_canary_projection_digest_mismatch");
    expect("blockers" in blockers ? blockers.blockers : [])
      .not.toContain("policy_canary_publication_schema_invalid");
  });

  it("seals a success contract whose text ends in a space", () => {
    const sealed = sealRigidTaskSuccessContract({
      siteId: "site-1 ", taskId: "task-1", authorSource: "site_robot_team", authorId: "team-1\n",
      confirmationStatus: "proposal_only",
      criteria: {
        destination_containment: { mode: "required",
          position_bounds_world_m: { minimum: [-1, -1, 0.8], maximum: [1, 1, 1.2] } },
        orientation: { mode: "ignored", reference_xyzw: [0, 0, 0, 1], tolerance_rad: 0.1 },
        support: { height_mode: "required", height_interval_m: [0.8, 0.9], contact_mode: "required" },
        terminal_task_contact: { mode: "cleared" },
        gripper_state: { mode: "released", threshold_m: 0.035 },
        settling: { mode: "required", window_samples: 5, position_tolerance_m: 0.01, orientation_tolerance_rad: 0.05 },
        safety: { mode: "required" },
        motion: { movement_epsilon_m: 0.02, minimum_translation_m: null, minimum_lift_m: null },
        temporal_invariants: { schema_version: "rigid_task_event_ledger_expectation.v1",
          no_drop: { mode: "required", minimum_fall_m: 0.05 }, maximum_task_contact_force_n: null,
          forbidden_contact_classes: [], containment_excursions: "forbidden", workspace_excursions: "forbidden",
          maximum_retries: null, maximum_regrasps: null },
      },
    });
    expect(sealed.scope.site_id).toBe("site-1 ");
  });
});
