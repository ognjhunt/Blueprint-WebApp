#!/usr/bin/env bash
#
# Apply Firestore TTL policies for operational-exhaust collections.
#
# Idempotent: `gcloud firestore fields ttls update` converges on the desired
# state, so re-running is safe. TTL deletion is asynchronous (typically within
# 24h of expiry) and only removes documents whose TTL field holds a timestamp
# in the past.
#
# Covered collections:
#   - websiteMeasurements.expiresAt       (consented website events, 30 days)
#   - measurementStaffNetworks.expiresAt  (keyed hashes of staff networks, 7 days)
#   - creatorClientTelemetry.expires_at  (stamped by POST /v1/creator/client-telemetry,
#     default 90 days, tunable via BLUEPRINT_CREATOR_TELEMETRY_RETENTION_DAYS)
#   - idempotencyKeys.expiresAt          (already stamped by server/utils/idempotency.ts)
#   - stripeWebhookEvents.expires_at     (dedupe records only; stamped by
#     beginStripeWebhookEvent, default 180 days, tunable via
#     BLUEPRINT_STRIPE_WEBHOOK_EVENT_RETENTION_DAYS)
#   - durableDailyCaps.expires_at and durableDailyCapReceipts.expires_at
#     (per-UTC-day abuse and spend counters, server/utils/durableDailyCaps.ts;
#     kept 8 days past their day, then swept)
#
# Money-plane ledger collections (creatorPayouts, creatorPayoutDisbursements,
# buyerOrders) are permanent and must never get a TTL policy.
# sessionEvents (written by the iOS client) does not carry an expiry field
# yet; it is a follow-up in the BlueprintCapture repo.
#
# Usage:
#   ./scripts/apply_firestore_ttl_policies.sh [--project PROJECT_ID]
#
# Requires: gcloud authenticated with Firestore admin permissions.

set -euo pipefail

PROJECT_ID="${FIREBASE_PROJECT_ID:-blueprint-8c1ca}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --project)
      PROJECT_ID="$2"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      echo "Usage: $0 [--project PROJECT_ID]" >&2
      exit 1
      ;;
  esac
done

apply_ttl() {
  local collection_group="$1"
  local field="$2"
  echo "Enabling TTL on ${collection_group}.${field} (project ${PROJECT_ID})..."
  gcloud firestore fields ttls update "${field}" \
    --collection-group="${collection_group}" \
    --enable-ttl \
    --project="${PROJECT_ID}"
}

apply_ttl "creatorClientTelemetry" "expires_at"
apply_ttl "idempotencyKeys" "expiresAt"
apply_ttl "websiteMeasurements" "expiresAt"
apply_ttl "measurementStaffNetworks" "expiresAt"
apply_ttl "stripeWebhookEvents" "expires_at"
apply_ttl "durableDailyCaps" "expires_at"
apply_ttl "durableDailyCapReceipts" "expires_at"
# Queue transport docs only (SCALE2-01): the append-only stripeLedgerJournal
# and the dead-letter collection are money-plane records and get NO TTL.
apply_ttl "stripeWebhookQueue" "expires_at"

echo "Done. Verify with:"
echo "  gcloud firestore fields ttls list --project=${PROJECT_ID}"
