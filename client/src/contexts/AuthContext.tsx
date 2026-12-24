import * as React from "react"; // Import all of React as React
import { createContext, useContext } from "react"; // Keep these as is, or change to React.createContext etc. later if needed
import { useLocation } from "wouter";
import type { IdTokenResult, User as FirebaseUser } from "firebase/auth";
import type { UserData } from "@/lib/firebase";
import { resolveOperatorQaAuth } from "@/lib/operatorQaAuth";
import { onFirebaseClientLoaded } from "@/lib/firebaseLoadSignal";
// Loaded on demand: the draft module pulls in the job-detail code no first paint needs.
const clearSiteCaptureRecoveryForAccount = (uid: string) =>
  import("@/lib/siteCaptureDraft").then((m) => m.clearSiteCaptureRecoveryForAccount(uid));
import { BROWSE_JOBS_PATH, isApprovedDeploymentCompany } from "@/lib/robotTeamAccess";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwordPolicy";
import { schedulePostLoadIdleTask } from "@/lib/idleTask";
import { clearCompanyNoteDrafts } from "@/lib/companyNoteDraft";
import { readSession, removeSession, saveSession, SITE_DATA_NEEDED } from "@/lib/sessionValue";

interface AuthContextType {
  currentUser: FirebaseUser | null;
  userData: UserData | null;
  tokenClaims: IdTokenResult["claims"] | null;
  loading: boolean;
  /**
   * Nobody is named yet, and whether anybody is signed in here is still being found out. `loading` ends without an answer
   * when the sign-in is slow, so a page that would send a signed-out visitor away waits for this to end too.
   */
  authPending: boolean;
  /**
   * This browser held a saved Firebase session when the page loaded (`hasPersistedFirebaseAuthSession`, read before
   * Firebase starts and empties it for a moment), or has saved one since: an account is likely, nothing says which. A
   * page drawn while the sign-in loads may choose its signed-in layout from it, never show anything of the account. False
   * on the server and while React adopts a prerendered page (drawn for a visitor with no session), so that render matches
   * the page; the browser's own answer follows straight after. It stays true after a sign-out or a sign-in that answers
   * no account; `loading` and `currentUser` say those.
   */
  sessionHeld: boolean;
  signIn: (email: string, password: string) => Promise<string>;
  signUp: (email: string, password: string, name?: string) => Promise<string>;
  signInWithGoogle: () => Promise<string | void>;
  completeGoogleRedirect: () => Promise<void>;
  prepareGoogleSignIn: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextType | null>(null);

/** Said when the account's profile cannot be read (a permission error), which is a failure, not an access rule. */
const ACCOUNT_NOT_OPENED = "We couldn't open your account. Please try again, or write to hello@tryblueprint.io.";
/** Said when Google sign-in fails with nothing more specific to say. */
const GOOGLE_SIGN_IN_UNFINISHED = "Google sign-in didn't finish. Please try again.";
/** A message a person can read, or "" when it is a raw code or SDK text such as "Firebase: Error (auth/internal-error)." */
function readableMessage(message: unknown): string {
  return typeof message === "string" && message && !/firebase|auth\/|\(|\bError\b/i.test(message) ? message : "";
}

const viteEnv =
  typeof import.meta !== "undefined" && import.meta.env
    ? import.meta.env
    : ({} as Record<string, string | boolean | undefined>);

type FirebaseClientModule = typeof import("@/lib/firebase");

let firebaseClientModulePromise: Promise<FirebaseClientModule> | null = null;
let firebaseClientModule: FirebaseClientModule | null = null;

function loadFirebaseClientModule(): Promise<FirebaseClientModule> {
  if (typeof window === "undefined") {
    return Promise.reject(
      new Error("Firebase client module is only available in a browser runtime."),
    );
  }

  if (!firebaseClientModulePromise) {
    firebaseClientModulePromise = import("@/lib/firebase").then((module) => {
      firebaseClientModule = module;
      return module;
    }).catch((error) => {
      firebaseClientModulePromise = null;
      throw error;
    });
  }

  return firebaseClientModulePromise;
}

const authSensitivePathPatterns = [
  /^\/claim(?:\/|$)/,
  /^\/contact\/site-operator(?:\/|$)/,
  /^\/contact\/robot-team$/,
  /^\/jobs\//,
  /^\/portal(?:\/|$)/,
  /^\/settings(?:\/|$)/,
  /^\/requests\/[^/]+(?:\/|$)/,
];

const authRequiredPathPatterns = [
  /^\/app(?:\/|$)/,
  /^\/admin(?:\/|$)/,
  /^\/dashboard(?:\/|$)/,
  /^\/onboarding(?:\/|$)/,
];

/**
 * Pages that draw themselves while the sign-in is checked and read `loading` themselves. The start form is one (walk
 * finding F1, 2026-12-02): every site goes through it, it is prerendered and typed in at once, and waiting for the
 * sign-in here drew nothing over the prerendered page, then a second copy of the page under it once the sign-in came.
 * `/contact/robot-team` is the other prerendered page that waits for a sign-in: a signed-in company saw two copies of it
 * (stress test 2026-12-03, known gap). Its job list waits for the sign-in itself (`TaskBrowse`).
 */
const drawnWhileAuthLoadsPathPatterns = [/^\/contact\/site-operator\/?$/, /^\/contact\/robot-team\/?$/];

function isDrawnWhileAuthLoads(path: string) {
  return drawnWhileAuthLoadsPathPatterns.some((pattern) => pattern.test(path));
}

/**
 * Whether the page at this address reads the account's workspace (`useWorkspace`) as soon as it is drawn: `/app`, and
 * `/settings` but for its privacy page (`?privacy=1`).
 */
function readsWorkspaceOnArrival(pathname: string, search: string) {
  return /^\/app\/?$/.test(pathname) ||
    (/^\/settings\/?$/.test(pathname) && new URLSearchParams(search).get("privacy") !== "1");
}

/**
 * Starts the workspace read for the signed-in user as soon as the sign-in answers, alongside the account's record.
 * Measured on a throttled phone (2026-12-12), a deployment company's cold `/app`: the sign-in answered at 2.26 s, the
 * record read ran 2.29-2.47 s, and only then was the page drawn and its workspace read (2.60-2.76 s) sent; ready 2.81 s.
 * The page is still drawn only once the record is in (`ProtectedRoute`); its query picks up this read, made in the page's
 * one query client (`prefetchWorkspace`). The workspace code, the client and React Query are loaded on demand, here only
 * on those two pages, so other pages neither download nor run them; there the route's own preload at boot (`main.tsx`)
 * has usually brought them already. Fire and forget: a failure is left to the page's own query.
 */
function startWorkspaceRead(user: FirebaseUser) {
  void import("@/lib/workspace").then(({ prefetchWorkspace }) => prefetchWorkspace(user)).catch(() => {});
}

function isAuthSensitivePath(path: string) {
  return authSensitivePathPatterns.some((pattern) => pattern.test(path));
}

function isAuthRequiredPath(path: string) {
  return authRequiredPathPatterns.some((pattern) => pattern.test(path));
}

function storageHasFirebaseAuthSession(storage: Storage | null | undefined) {
  if (!storage) {
    return false;
  }

  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key && key.startsWith("firebase:authUser:")) {
        return true;
      }
    }
  } catch {
    return false;
  }

  return false;
}

function hasPersistedFirebaseAuthSession() {
  if (typeof window === "undefined") {
    return false;
  }

  // Reading `window.localStorage` itself throws where the browser blocks storage; it is read on every provider render.
  try {
    return (
      storageHasFirebaseAuthSession(window.localStorage) ||
      storageHasFirebaseAuthSession(window.sessionStorage)
    );
  } catch {
    return false;
  }
}

/** The saved session is read again on every provider render; nothing announces a change to it. */
const noSessionChanges = () => () => {};
/** A prerendered page is drawn for a visitor with no session. */
const noSessionOnServer = () => false;
/**
 * Whether this browser held a saved session when the page loaded: read once, as this module first runs, before any
 * Firebase code runs in the page. Firebase's start (`getAuth`: IndexedDB first, then local storage) moves a user it finds
 * in local storage into IndexedDB and deletes the local key; the provider's `setPersistence(browserLocalPersistence)`
 * moves it back only after reading and deleting it there. Read only live, a browser that held a session read "none"
 * in between. On a throttled phone (measured 2026-12-12, `/contact/robot-team` after "Accept and see jobs") Firebase,
 * started at boot (`startFirebaseEarly`), was in before React adopted the prerendered page: the page stayed the
 * visitor's until the sign-in answered, then moved into the board's loading layout in the same elements (CLS 0.051).
 */
const sessionHeldAtLoad = hasPersistedFirebaseAuthSession();
/** Held when the page loaded, or saved since (a sign-in on this page). `sessionHeld` and `startsSignInAtOnce` read it. */
const readSessionHeld = () => sessionHeldAtLoad || hasPersistedFirebaseAuthSession();

/**
 * Whether the page at `path` starts the sign-in as soon as it loads: a page that needs an account, or a page that reads
 * the sign-in in a browser that held a session in local or session storage when the page loaded, or has saved one since
 * (`readSessionHeld`). Never on the server. False for a first-time or signed-out visitor on a marketing page, who never
 * downloads the SDK. Read from storage alone, it turned false while Firebase's start had the session out of local storage
 * and true again once `setPersistence` put it back: each time the provider dropped its auth listener, added another and
 * read the account's record again, and a page that waits for the sign-in was drawn before the record came.
 */
function startsSignInAtOnce(path: string) {
  return (
    typeof window !== "undefined" &&
    (isAuthRequiredPath(path) || (isAuthSensitivePath(path) && readSessionHeld()))
  );
}

/**
 * Starts loading the Firebase client at boot, alongside the page's own chunk, on a page whose AuthProvider will start
 * the sign-in at once anyway (`startsSignInAtOnce`). Without it, Firebase started only from the provider's effect, after
 * React mounted, and a prerendered page mounts only once its chunk and stylesheet are in. Measured on a throttled phone
 * (4x CPU, 150 ms RTT, 1.6 Mbps), signed in, warm cache, `/contact/robot-team`: the page's chunks were in at 1.0 s, but
 * the Firebase chunks, already in the HTTP cache, were imported only at 1.26 s, so the sign-in (1.52-1.68 s), the
 * account's reads (1.70-1.91 s) and the job list (1.94-2.09 s) all waited on the page chunk.
 *
 * It goes through the same memoized loader, so the provider's later call gets this same download. A failure is left to
 * the provider's own call to report, as before; here it is only kept from being logged as unhandled. Does nothing on the
 * server, with the dev-only operator QA fake auth, or on any page the provider would not start at once.
 */
export function startFirebaseEarly(pathname: string): void {
  if (resolveOperatorQaAuth(viteEnv).enabled || !startsSignInAtOnce(pathname)) {
    return;
  }
  loadFirebaseClientModule().catch(() => {});
}

/**
 * Whether this browser may hold a Firebase session. The sync check covers
 * local persistence; the database check covers a session Firebase kept in
 * IndexedDB (its default before persistence is set). When the browser cannot
 * say, assume it may, which is how every page behaved before.
 */
async function mayHoldFirebaseSession(): Promise<boolean> {
  if (hasPersistedFirebaseAuthSession()) return true;
  try {
    if (typeof indexedDB === "undefined" || typeof indexedDB.databases !== "function") return true;
    const databases = await indexedDB.databases();
    return databases.some((database) => database.name === "firebaseLocalStorageDb");
  } catch {
    return true;
  }
}

/** Firebase's IndexedDB persistence (`indexedDBLocalPersistence`): its database, its store and its user key's prefix. */
const FIREBASE_IDB_NAME = "firebaseLocalStorageDb";
const FIREBASE_IDB_STORE = "firebaseLocalStorage";
const FIREBASE_USER_KEY_PREFIX = "firebase:authUser:";

/**
 * Whether this browser holds a Firebase user now: in local or session storage, or as a user record in Firebase's
 * IndexedDB store. Unlike `mayHoldFirebaseSession` it reads the store, so a browser that once loaded Firebase and holds no
 * user answers no without downloading the SDK. When the browser cannot say, it may: Firebase is asked.
 */
async function holdsFirebaseSession(): Promise<boolean> {
  if (hasPersistedFirebaseAuthSession()) return true;
  try {
    if (typeof indexedDB === "undefined" || typeof indexedDB.databases !== "function") return true;
    const databases = await indexedDB.databases();
    if (!databases.some((database) => database.name === FIREBASE_IDB_NAME)) return false;
    return await new Promise<boolean>((resolve) => {
      let created = false;
      const request = indexedDB.open(FIREBASE_IDB_NAME);
      // Gone since it was listed: never leave an empty database for Firebase to find.
      request.onupgradeneeded = () => { created = true; request.transaction?.abort(); };
      request.onerror = () => resolve(!created);
      request.onblocked = () => resolve(true);
      request.onsuccess = () => {
        const database = request.result;
        try {
          if (!database.objectStoreNames.contains(FIREBASE_IDB_STORE)) { database.close(); resolve(false); return; }
          const keys = database.transaction(FIREBASE_IDB_STORE, "readonly").objectStore(FIREBASE_IDB_STORE).getAllKeys();
          keys.onsuccess = () => {
            database.close();
            resolve(keys.result.some((key) => String(key).startsWith(FIREBASE_USER_KEY_PREFIX)));
          };
          keys.onerror = () => { database.close(); resolve(true); };
        } catch {
          database.close();
          resolve(true);
        }
      };
    });
  } catch {
    return true;
  }
}

/**
 * Runs `task` once Firebase is worth loading: after page load when this
 * browser may hold a session, or as soon as anything else loads the client (a
 * sign-in form, a claim page). A first-time visitor on a marketing page never
 * downloads the SDK.
 */
function whenFirebaseMayBeNeeded(task: () => void, noSession: () => void = () => {}): () => void {
  let settled = false;
  const run = () => {
    if (settled) return;
    settled = true;
    task();
  };
  const stopWatching = onFirebaseClientLoaded(run);
  const cancelIdle = schedulePostLoadIdleTask(() => {
    void mayHoldFirebaseSession().then((may) => {
      if (may) run();
      else if (!settled) noSession();
    });
  });
  return () => {
    settled = true;
    stopWatching();
    cancelIdle();
  };
}

export function useAuth() {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

/** The auth context when there is one; null on a page rendered without it. */
export function useOptionalAuth() {
  return React.useContext(AuthContext);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // VITE_BLUEPRINT_OPERATOR_QA_FAKE_AUTH is a dev-only bypass for local operator QA.
  const operatorQaAuth = React.useMemo(() => resolveOperatorQaAuth(viteEnv), []);
  const [location, setLocation] = useLocation();
  // `startFirebaseEarly` asks the same question at boot, so on these pages the download is usually under way already.
  // Asked once per page. A sign-in on the page (the claim form) saves a session and would turn the answer true, but the
  // listener the page started when it loaded Firebase for that form hears the sign-in already: running the effects below
  // again only dropped it for another, which read the account's record again. The next page asks afresh. Memoized to
  // save that work, not for correctness: asked again, the page would still get a listener.
  const initializeAuthImmediately = React.useMemo(
    () => !operatorQaAuth.enabled && startsSignInAtOnce(location),
    [location, operatorQaAuth.enabled],
  );

  // Set persistence to LOCAL
  React.useEffect(() => {
    if (typeof window === "undefined" || operatorQaAuth.enabled) {
      return;
    }

    const initPersistence = async () => {
      try {
        const { auth, browserLocalPersistence, firebasePersistence } =
          await loadFirebaseClientModule();
        await firebasePersistence(auth, browserLocalPersistence);
      } catch (error) {
        console.error("Error setting persistence:", error);
      }
    };
    if (initializeAuthImmediately) {
      void initPersistence();
      return;
    }

    return whenFirebaseMayBeNeeded(() => {
      void initPersistence();
    });
  }, [initializeAuthImmediately, operatorQaAuth.enabled]);
  const [currentUser, setCurrentUser] = React.useState<FirebaseUser | null>(
    operatorQaAuth.enabled ? (operatorQaAuth.currentUser as FirebaseUser) : null,
  );
  const previousDraftAccount = React.useRef<string | null>(currentUser?.uid || null);
  React.useEffect(() => {
    const next = currentUser?.uid || null;
    const previous = previousDraftAccount.current;
    if (previous && previous !== next) {
      void clearSiteCaptureRecoveryForAccount(previous).then((cleared) => {
        if (!cleared) console.warn("Saved recovery details for the previous account could not be cleared.");
      }).catch(() => {
        console.warn("Saved recovery details for the previous account could not be cleared.");
      });
    }
    previousDraftAccount.current = next;
  }, [currentUser?.uid]);
  const [userData, setUserData] = React.useState<UserData | null>(
    operatorQaAuth.enabled ? operatorQaAuth.userData : null,
  );
  const [tokenClaims, setTokenClaims] = React.useState<IdTokenResult["claims"] | null>(
    operatorQaAuth.enabled ? operatorQaAuth.tokenClaims : null,
  );
  // A page drawn while the sign-in loads (the start form) reads `loading` to know which account it is for, so `loading`
  // holds there until this browser's sign-in is known: a session found only after the form took up the signed-out copy
  // discarded what was typed (stress test 2026-12-03, known gap; `SiteCaptureStart`).
  const drawnWhileLoads = typeof window !== "undefined" && isDrawnWhileAuthLoads(location);
  const [loading, setLoading] = React.useState(
    operatorQaAuth.enabled ? false : initializeAuthImmediately || drawnWhileLoads,
  );
  /** The auth listener has answered once (a user or none), or this browser was found to hold no session. */
  const authStateKnown = React.useRef(false);
  /** The first signed-in user of this page load has been seen: the workspace read is started at most once. */
  const workspaceReadDecided = React.useRef(false);
  // Read through the external-store hook so that adopting a prerendered page (`hydrateRoot`) reads the server's answer,
  // no session, and re-renders with this browser's own straight after; a page drawn afresh reads the browser's at once.
  // The browser's answer is the one it had when the page loaded (`sessionHeldAtLoad`), whenever Firebase starts.
  const sessionHeld = React.useSyncExternalStore(noSessionChanges, readSessionHeld, noSessionOnServer);

  /** Whether the sign-in has answered, or this browser was found to hold no session before asking it. */
  const [signInFound, setSignInFound] = React.useState<"unknown" | "none_held" | "answered">(
    operatorQaAuth.enabled ? "answered" : "unknown",
  );
  const authPending = !currentUser && typeof window !== "undefined"
    && (signInFound === "unknown" || (signInFound === "none_held" && hasPersistedFirebaseAuthSession()));
  // The record and claims held are always the signed-in account's: they go with it in the same update, and a read that
  // lands for an account no longer signed in is dropped.
  const accountUid = React.useRef<string | null>(currentUser?.uid ?? null);
  const adoptUser = React.useCallback((user: FirebaseUser | null) => {
    const uid = user?.uid ?? null;
    if (uid !== accountUid.current) {
      accountUid.current = uid;
      setUserData(null);
      setTokenClaims(null);
    }
    setCurrentUser(user);
  }, []);
  const holdRecord = (uid: string, data: UserData | null) => {
    if (accountUid.current === uid) setUserData(data);
  };
  const holdClaims = async (user: FirebaseUser) => {
    const claims = (await user.getIdTokenResult().catch(() => null))?.claims || null;
    if (accountUid.current === user.uid) setTokenClaims(claims);
  };

  const normalizeUserData = React.useCallback((data: UserData | null) => {
    if (!data) {
      return null;
    }
    return {
      ...data,
      finishedOnboarding: data.finishedOnboarding ?? false,
    };
  }, []);

  const resolveRedirectPath = React.useCallback(
    async (data: UserData | null, user?: FirebaseUser): Promise<string> => {
      const isCapturer =
        data?.role === "capturer" || data?.roles?.includes("capturer") === true;
      let storedRedirect: string | null = null;
      try {
        storedRedirect = sessionStorage.getItem("redirectAfterAuth");
      } catch (storageError) {
        console.error("Unable to read redirectAfterAuth from sessionStorage:", storageError);
      }

      // The capture app is retired (2026-11-11): an account that still
      // carries the capturer role lands on the start page.
      if (isCapturer) {
        if (storedRedirect) {
          try {
            sessionStorage.removeItem("redirectAfterAuth");
          } catch (storageError) {
            console.error(
              "Unable to clear redirectAfterAuth from sessionStorage:",
              storageError,
            );
          }
        }
        return "/post";
      }

      if (storedRedirect) {
        try {
          sessionStorage.removeItem("redirectAfterAuth");
        } catch (storageError) {
          console.error(
            "Unable to clear redirectAfterAuth from sessionStorage:",
            storageError,
          );
        }
        // The setup checklist at /onboarding is retired (2026-11-20): it only forwards, so it is not a place to return to.
        if (!/^\/onboarding(?:[/?#]|$)/.test(storedRedirect)) return storedRedirect;
      }

      // An approved deployment company goes to Find jobs; every other account to its jobs, finished setup or not.
      if (user && await isApprovedDeploymentCompany(user)) return BROWSE_JOBS_PATH;
      return "/app";
    },
    [],
  );

  const navigateAfterAuth = React.useCallback(
    async (data: UserData | null, user?: FirebaseUser): Promise<string> => {
      const destination = await resolveRedirectPath(data, user);
      if (destination.startsWith("http")) {
        if (typeof window !== "undefined") {
          window.location.href = destination;
        } else {
          console.warn(
            "Attempted to redirect to an external URL without a window context:",
            destination,
          );
        }
      } else {
        // The sign-in page is replaced, not stacked under the destination: Back from the page signed in to goes to the
        // page before sign-in, never to a sign-in form for an account already signed in (stress test, 2026-11-24).
        setLocation(destination, { replace: true });
      }
      return destination;
    },
    [resolveRedirectPath, setLocation],
  );

  const ACCESS_DENIED_CODE = "auth/access-denied";
  const USER_DATA_MISSING_CODE = "auth/user-data-missing";

  const isPermissionDeniedError = (error: unknown): boolean => {
    if (!error || typeof error !== "object") {
      return false;
    }
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" && code.includes("permission-denied");
  };

  const createAccessDeniedError = () => {
    const accessError: any = new Error(
      ACCOUNT_NOT_OPENED,
    );
    accessError.code = ACCESS_DENIED_CODE;
    return accessError;
  };

  const createUserDataMissingError = () => {
    const dataError: any = new Error(
      "We created your account but couldn't finish loading it. Please try signing in again.",
    );
    dataError.code = USER_DATA_MISSING_CODE;
    return dataError;
  };

  React.useEffect(() => {
    if (operatorQaAuth.enabled) {
      setCurrentUser(operatorQaAuth.currentUser as FirebaseUser);
      setUserData(normalizeUserData(operatorQaAuth.userData));
      setTokenClaims(operatorQaAuth.tokenClaims);
      setLoading(false);
      return;
    }

    if (typeof window === "undefined") {
      setLoading(false);
      return;
    }

    let isMounted = true;
    let fallbackTimeout: ReturnType<typeof setTimeout> | null = null;
    let unsubscribe = () => {};

    const clearFallbackTimeout = () => {
      if (fallbackTimeout) {
        clearTimeout(fallbackTimeout);
        fallbackTimeout = null;
      }
    };

    const startAuthListener = () => {
      fallbackTimeout = setTimeout(() => {
        console.warn("Auth initialization timed out. Rendering app without auth state.");
        setLoading(false);
      }, 8000);

      void (async () => {
        try {
          const firebase = await loadFirebaseClientModule();
          unsubscribe = firebase.onAuthStateChanged(
            firebase.auth,
            async (user) => {
              if (!isMounted) {
                return;
              }

              setSignInFound("answered");
              adoptUser(user);
              if (user && !workspaceReadDecided.current) {
                workspaceReadDecided.current = true;
                if (readsWorkspaceOnArrival(window.location.pathname, window.location.search)) {
                  startWorkspaceRead(user);
                }
              }
              if (user) {
                try {
                  const [userData, tokenResult] = await Promise.all([
                    firebase.getUserData(user.uid),
                    user.getIdTokenResult().catch(() => null),
                  ]);
                  if (!isMounted || accountUid.current !== user.uid) {
                    return;
                  }
                  setUserData(normalizeUserData(userData));
                  setTokenClaims(tokenResult?.claims || null);
                } catch (error) {
                  console.error("Error fetching user data:", error);
                  // A newer answer's own read settles the page.
                  if (accountUid.current !== user.uid) {
                    return;
                  }
                }
              }
              authStateKnown.current = true;
              clearFallbackTimeout();
              setLoading(false);
            },
            (error) => {
              console.error("Auth state change listener error:", error);
              setSignInFound("answered");
              authStateKnown.current = true;
              clearFallbackTimeout();
              setLoading(false);
            },
          );
        } catch (error) {
          console.error("Failed to initialize auth state listener:", error);
          clearFallbackTimeout();
          if (isMounted) {
            setLoading(false);
          }
        }
      })();
    };

    let cancelScheduledAuthListener: () => void;
    if (initializeAuthImmediately) {
      startAuthListener();
      cancelScheduledAuthListener = () => {};
    } else if (drawnWhileLoads && !authStateKnown.current) {
      // The start form, reached with no session in local storage (loaded directly, or from a page where the listener has
      // not answered yet): ask now whether Firebase's IndexedDB holds one, rather than after page load, and hold
      // `loading` until that answer or the listener's.
      setLoading(true);
      let started = false;
      const start = () => {
        if (started || !isMounted) return;
        started = true;
        startAuthListener();
      };
      const stopWatching = onFirebaseClientLoaded(start);
      void holdsFirebaseSession().then((holds) => {
        if (!isMounted || started) return;
        if (holds) {
          start();
          return;
        }
        authStateKnown.current = true;
        setSignInFound("none_held");
        setLoading(false);
      });
      cancelScheduledAuthListener = () => {
        started = true;
        stopWatching();
      };
    } else {
      cancelScheduledAuthListener = whenFirebaseMayBeNeeded(startAuthListener,
        () => setSignInFound(found => found === "unknown" ? "none_held" : found));
      setLoading(false);
    }

    return () => {
      isMounted = false;
      cancelScheduledAuthListener();
      clearFallbackTimeout();
      unsubscribe();
    };
  }, [initializeAuthImmediately, drawnWhileLoads, normalizeUserData, adoptUser, operatorQaAuth]);

  async function signIn(email: string, password: string) {
    try {
      if (operatorQaAuth.enabled) {
        const normalizedUserData = normalizeUserData(operatorQaAuth.userData);
        setCurrentUser(operatorQaAuth.currentUser as FirebaseUser);
        setUserData(normalizedUserData);
        setTokenClaims(operatorQaAuth.tokenClaims);
        return await navigateAfterAuth(normalizedUserData, operatorQaAuth.currentUser as FirebaseUser);
      }

      const firebase = await loadFirebaseClientModule();
      const user = await firebase.loginWithEmailAndPassword(email, password);
      adoptUser(user);

      let userDataRecord: UserData | null = null;
      try {
        userDataRecord = await firebase.getUserData(user.uid);
      } catch (userDataError: any) {
        console.error("Error fetching user data after sign in:", userDataError);
        if (isPermissionDeniedError(userDataError)) {
          throw createAccessDeniedError();
        }
        throw new Error(
          "Failed to load user data. Please try signing in again.",
        );
      }

      if (!userDataRecord) {
        throw createUserDataMissingError();
      }

      const normalizedUserData = normalizeUserData(userDataRecord);
      holdRecord(user.uid, normalizedUserData);
      await holdClaims(user);
      return await navigateAfterAuth(normalizedUserData, user);
    } catch (error: any) {
      console.error("Sign in error:", {
        code: error.code,
        message: error.message,
      });
      throw new Error(getAuthErrorMessage(error.code) || error.message);
    }
  }

  async function signUp(email: string, password: string, name?: string) {
    try {
      if (operatorQaAuth.enabled) {
        const normalizedUserData = normalizeUserData(operatorQaAuth.userData);
        setCurrentUser(operatorQaAuth.currentUser as FirebaseUser);
        setUserData(normalizedUserData);
        setTokenClaims(operatorQaAuth.tokenClaims);
        return navigateAfterAuth(normalizedUserData);
      }

      const firebase = await loadFirebaseClientModule();
      const user = await firebase.registerWithEmailAndPassword(email, password, name);
      adoptUser(user);

      let userDataRecord: UserData | null = null;
      try {
        userDataRecord = await firebase.getUserData(user.uid);
      } catch (userDataError: any) {
        console.error(
          "Error creating/fetching user data after registration:",
          userDataError,
        );
        if (isPermissionDeniedError(userDataError)) {
          throw createAccessDeniedError();
        }
        throw new Error(
          "Account created but failed to set up user profile. Please try signing in again.",
        );
      }

      if (!userDataRecord) {
        throw createUserDataMissingError();
      }

      const normalizedUserData = normalizeUserData(userDataRecord);
      holdRecord(user.uid, normalizedUserData);
      await holdClaims(user);
      return navigateAfterAuth(normalizedUserData);
    } catch (error: any) {
      console.error("Sign up error:", {
        code: error.code,
        message: error.message,
      });
      throw new Error(getAuthErrorMessage(error.code) || error.message);
    }
  }

  const prepareGoogleSignIn = React.useCallback(async () => {
    if (!operatorQaAuth.enabled) await loadFirebaseClientModule();
  }, [operatorQaAuth.enabled]);

  async function finishGoogleSignIn(user: FirebaseUser) {
    const firebase = await loadFirebaseClientModule();
    adoptUser(user);
    let userDataRecord: UserData | null = null;

    try {
      userDataRecord = await firebase.getUserData(user.uid);
    } catch (userDataError: any) {
      console.error("Error fetching Google user data:", userDataError);
      if (isPermissionDeniedError(userDataError)) {
        throw createAccessDeniedError();
      }
      throw new Error(
        "We couldn't load your profile after signing in with Google. Please try again.",
      );
    }

    let createdProfile = false;

    if (!userDataRecord) {
      try {
        await firebase.createUserDocument(user, {
          name: user.displayName ?? undefined,
        });
        createdProfile = true;
      } catch (creationError: any) {
        console.error("Error creating user document after Google sign in:", creationError);
        if (isPermissionDeniedError(creationError)) {
          throw createAccessDeniedError();
        }
        throw new Error(
          "We couldn't finish setting up your profile after Google sign in. Please try again.",
        );
      }

      try {
        userDataRecord = await firebase.getUserData(user.uid);
      } catch (userDataFetchError: any) {
        console.error(
          "Error fetching user data after creating Google profile:",
          userDataFetchError,
        );
        if (isPermissionDeniedError(userDataFetchError)) {
          throw createAccessDeniedError();
        }
        throw new Error(
          "Your account was created, but we couldn't finish loading it. Please try signing in again.",
        );
      }
    }

    if (!userDataRecord) {
      throw createUserDataMissingError();
    }

    const normalizedUserData = normalizeUserData(userDataRecord);
    if (!normalizedUserData) {
      throw createUserDataMissingError();
    }

    const onboardingReadyUserData = createdProfile
      ? { ...normalizedUserData, finishedOnboarding: false }
      : normalizedUserData;

    holdRecord(user.uid, onboardingReadyUserData);
    await holdClaims(user);
    return navigateAfterAuth(onboardingReadyUserData, user);
  }

  async function beginGoogleRedirect(firebase: FirebaseClientModule) {
    if (!saveSession("googleRedirectPending", "1")) throw new Error(SITE_DATA_NEEDED);
    try {
      await firebase.startGoogleSignInRedirect();
    } catch (error) {
      removeSession("googleRedirectPending");
      throw error;
    }
  }

  async function signInWithGoogle() {
    try {
      if (operatorQaAuth.enabled) {
        const normalizedUserData = normalizeUserData(operatorQaAuth.userData);
        setCurrentUser(operatorQaAuth.currentUser as FirebaseUser);
        setUserData(normalizedUserData);
        setTokenClaims(operatorQaAuth.tokenClaims);
        return await navigateAfterAuth(normalizedUserData, operatorQaAuth.currentUser as FirebaseUser);
      }

      const firebase = firebaseClientModule;
      if (!firebase) {
        throw new Error("Google sign-in is still loading. Please try again.");
      }
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
      if (firebase.canUseGoogleRedirect && isMobile) {
        await beginGoogleRedirect(firebase);
        return;
      }

      // Desktop popup sign-in must start within the button's user gesture.
      try {
        return await finishGoogleSignIn(await firebase.signInWithGoogle());
      } catch (error: any) {
        if (error?.code !== "auth/popup-blocked" || !firebase.canUseGoogleRedirect) throw error;
        await beginGoogleRedirect(firebase);
      }
    } catch (error: any) {
      console.error("Google sign in error:", { code: error.code, message: error.message });
      const mapped = new Error(getAuthErrorMessage(error.code) || readableMessage(error.message) || GOOGLE_SIGN_IN_UNFINISHED);
      (mapped as Error & { code?: string }).code = error.code;
      throw mapped;
    }
  }

  async function completeGoogleRedirect() {
    if (operatorQaAuth.enabled || readSession("googleRedirectPending") !== "1") return;
    try {
      const firebase = await loadFirebaseClientModule();
      const user = await firebase.getGoogleRedirectUser() || firebase.auth.currentUser;
      if (!user) {
        throw new Error("Google sign-in was not completed. Please try again.");
      }
      await finishGoogleSignIn(user);
    } catch (error: any) {
      console.error("Google redirect sign in error:", { code: error.code, message: error.message });
      const mapped = new Error(getAuthErrorMessage(error.code) || readableMessage(error.message) || GOOGLE_SIGN_IN_UNFINISHED);
      (mapped as Error & { code?: string }).code = error.code;
      throw mapped;
    } finally {
      removeSession("googleRedirectPending");
    }
  }

  async function logout() {
    try {
      if (operatorQaAuth.enabled) {
        setCurrentUser(operatorQaAuth.currentUser as FirebaseUser);
        setUserData(normalizeUserData(operatorQaAuth.userData));
        setTokenClaims(operatorQaAuth.tokenClaims);
        return;
      }

      const firebase = await loadFirebaseClientModule();
      const leavingAccount = currentUser?.uid ?? null;
      // Explicit logout owns this cleanup; the SDK's null callback must not
      // duplicate it. Storage availability must never prevent signout.
      previousDraftAccount.current = null;
      try {
        await firebase.logOut();
      } catch (error) {
        previousDraftAccount.current = leavingAccount;
        throw error;
      }
      adoptUser(null);
      clearCompanyNoteDrafts();
      if (leavingAccount) {
        const cleared = await clearSiteCaptureRecoveryForAccount(leavingAccount).catch(() => false);
        if (!cleared) {
          throw Object.assign(new Error(
            "Signed out, but saved recovery details could not be cleared. Clear this browser's Fullshift site data.",
          ), { code: "auth/recovery-cleanup-incomplete" });
        }
      }
    } catch (error: any) {
      if (error?.code === "auth/recovery-cleanup-incomplete") throw error;
      console.error("Logout error:", {
        code: error.code,
        message: error.message,
      });
      throw new Error("Failed to sign out. Please try again.");
    }
  }

  function getAuthErrorMessage(code: string): string {
    switch (code) {
      case "auth/email-already-in-use":
        return "An account with this email already exists";
      case "auth/invalid-email":
        return "That email address does not look right.";
      case "auth/operation-not-allowed":
        return "Google sign-in isn't available here. Use your email and password.";
      case "auth/weak-password":
        return `Choose a password of ${MIN_PASSWORD_LENGTH} characters or more.`;
      case "auth/user-disabled":
        return "This account is disabled. Write to hello@tryblueprint.io and we will help.";
      // One sentence for every credential failure, so the page never says which half was wrong.
      case "auth/user-not-found":
      case "auth/wrong-password":
      case "auth/invalid-credential":
        return "That email and password do not match an account.";
      case "auth/too-many-requests":
        return "Too many attempts in a row. Wait a few minutes, then try again.";
      case "auth/popup-closed-by-user":
        return "Google sign-in was cancelled";
      case "auth/popup-blocked":
        return "This browser blocked Google sign-in.";
      case "auth/network-request-failed":
        return "We could not reach Fullshift. Check your connection and try again.";
      case ACCESS_DENIED_CODE:
      case "permission-denied":
        return ACCOUNT_NOT_OPENED;
      case USER_DATA_MISSING_CODE:
        return "We created your account but couldn't finish loading it. Please try signing in again.";
      default:
        return "";
    }
  }

  const value = {
    currentUser,
    userData,
    tokenClaims,
    loading,
    authPending,
    sessionHeld,
    signIn,
    signUp,
    signInWithGoogle,
    completeGoogleRedirect,
    prepareGoogleSignIn,
    logout,
  };

  return (
    <AuthContext.Provider value={value}>
      {(!loading || isDrawnWhileAuthLoads(location)) && children}
    </AuthContext.Provider>
  );
}
