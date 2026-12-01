/**
 * Work worth doing soon but not before the page is up: run when the browser
 * is idle (at most 2.5 s later), or after 1.5 s where idle callbacks are
 * missing. Each returns a function that cancels the task.
 */
export function scheduleIdleTask(task: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  if ("requestIdleCallback" in window) {
    const idleId = window.requestIdleCallback(task, { timeout: 2_500 });
    return () => window.cancelIdleCallback(idleId);
  }

  const timeoutId = globalThis.setTimeout(task, 1_500);
  return () => globalThis.clearTimeout(timeoutId);
}

/** As `scheduleIdleTask`, but only once the page has finished loading. */
export function schedulePostLoadIdleTask(task: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  if (document.readyState === "complete") {
    return scheduleIdleTask(task);
  }

  let cancelIdleTask = () => {};
  const runTask = () => {
    cancelIdleTask = scheduleIdleTask(task);
  };
  window.addEventListener("load", runTask, { once: true });

  return () => {
    window.removeEventListener("load", runTask);
    cancelIdleTask();
  };
}
