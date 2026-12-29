// A preview, local build or test can never dispatch a customer message.
export function demoUpdatesEnabled(env = process.env) {
  return (env.NODE_ENV === "test" || env.NODE_ENV === "development")
    && /^demo-blueprint-reliability(?:-a|-b)?$/.test(env.GOOGLE_CLOUD_PROJECT ?? "")
    && /^127\.0\.0\.1:\d+$/.test(env.FIRESTORE_EMULATOR_HOST ?? "")
    && /^127\.0\.0\.1:\d+$/.test(env.FIREBASE_AUTH_EMULATOR_HOST ?? "")
    && !env.FIELD_ENCRYPTION_KMS_KEY_NAME;
}

export function productionUpdatesEnabled(env = process.env) {
  return env.NODE_ENV === "production" && !!env.RENDER_SERVICE_ID
    && env.IS_PULL_REQUEST?.trim().toLowerCase() !== "true"
    && !env.FIRESTORE_EMULATOR_HOST && !env.FIREBASE_AUTH_EMULATOR_HOST
    && !env.BLUEPRINT_E2E && env.BLUEPRINT_DISABLE_OPS_AUTOMATION_SCHEDULER !== "1"
    && env.VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH !== "1";
}

// One server switch changes new intake and the answer UI together. It does not
// turn off an existing customer's right to stop a review. An Office outage after
// launch must never reactivate the previous list of public examples.
export function managedIntakeEnabled(env = process.env) {
  return demoUpdatesEnabled(env) || (productionUpdatesEnabled(env) && env.FULLSHIFT_FIRST_ROBOT === "1");
}

// A research-only rollout fails closed unless task delivery is explicitly allowed.
export function taskMailPaused(env = process.env) {
  return env.FULLSHIFT_TASK_MAIL_PAUSED === "1"
    || (env.FULLSHIFT_WEEKLY_RESEARCH === "1" && env.FULLSHIFT_TASK_MAIL_PAUSED !== "0");
}
