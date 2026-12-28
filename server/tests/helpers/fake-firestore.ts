/**
 * In-memory Firestore fake for SCALE2-01 queue/journal tests.
 *
 * A shared in-memory Firestore fake with the query
 * features the webhook queue and reconciliation report need: range operators
 * (<=, >=), orderBy, and limit. Transactions buffer writes and commit
 * atomically after the callback resolves, mirroring Firestore semantics
 * closely enough to exercise reads-before-writes journal logic.
 */

export type StoredDoc = Record<string, unknown>;

/**
 * A real `FieldValue.increment(n)` (from `firebase-admin/firestore`), applied
 * as Firestore applies it in a merge: added to the number already there, or to
 * 0. Read by its shape, so a test that reloads its modules still matches it.
 */
function incrementOperand(value: unknown): number | null {
  if (!value || typeof value !== "object") return null;
  const transform = value as { methodName?: unknown; operand?: unknown };
  return transform.methodName === "FieldValue.increment" && typeof transform.operand === "number" ? transform.operand : null;
}

/**
 * What `FieldValue.delete()` resolves to here.
 *
 * A string rather than a symbol because documents are cloned through JSON,
 * which drops symbols — and a sentinel that silently disappears would make a
 * merge-with-delete look like a merge with nothing in it. Mock
 * `admin.firestore.FieldValue.delete` as `() => FAKE_FIELD_DELETE` and a merge
 * carrying it removes the field, as Firestore does.
 */
export const FAKE_FIELD_DELETE = "__FAKE_FIRESTORE_FIELD_DELETE__";

/**
 * What `FieldValue.arrayUnion(...)` resolves to here.
 *
 * A sentinel carrying the items; `deepMerge` resolves it against whatever
 * array is already in the field, the way Firestore does. A plain array would
 * overwrite, which is the one behaviour a union must not have.
 */
export function fakeArrayUnion(...items: unknown[]): Record<string, unknown> {
  return { __FAKE_ARRAY_UNION__: items };
}

function resolveArrayUnion(existing: unknown, value: unknown): unknown {
  const sentinel = value as { __FAKE_ARRAY_UNION__?: unknown[] };
  const items = Array.isArray(sentinel.__FAKE_ARRAY_UNION__)
    ? sentinel.__FAKE_ARRAY_UNION__
    : [];
  const base = Array.isArray(existing) ? existing : [];
  return [...base, ...items];
}

type SetOptions = { merge?: boolean; mergeFields?: string[] };

/**
 * `set` as Firestore applies it: `merge` deep-merges maps, `mergeFields`
 * replaces each named top-level field whole (and only those), and no option
 * replaces the document.
 */
function applySet(existing: StoredDoc, payload: StoredDoc, options?: SetOptions): StoredDoc {
  if (options?.mergeFields) {
    const next = clone(existing);
    for (const field of options.mergeFields) {
      if (field.includes(".")) throw new Error(`fake-firestore: nested mergeFields path ${field} not modelled`);
      if (!(field in payload)) throw new Error(`fake-firestore: mergeFields names ${field} without data`);
      const value = payload[field];
      if (value === FAKE_FIELD_DELETE) delete next[field];
      else next[field] = value === undefined ? undefined : clone(value);
    }
    return next;
  }
  return options?.merge ? deepMerge(existing, payload) : clone(payload);
}

export type FakeFirestoreState = {
  docs: Map<string, StoredDoc>;
  /**
   * Document reads as Firestore bills them, when a test sets this to an empty array: one entry per document read, named
   * by its collection path (a document's own id left out), and one for a query that finds nothing. Unset, nothing is kept.
   */
  readLog?: string[];
  /**
   * Billed operations, counted as Firestore bills them: one read per document
   * read, one per document a query returns (one for an empty query), one write
   * per document written. Passive; a test resets them to measure a step.
   */
  reads?: number;
  writes?: number;
};

export function createFakeFirestoreState(): FakeFirestoreState {
  return { docs: new Map(), reads: 0 };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function deepMerge(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...target };
  for (const [key, value] of Object.entries(source)) {
    if (value === FAKE_FIELD_DELETE) {
      delete merged[key];
      continue;
    }
    const operand = incrementOperand(value);
    if (operand !== null) {
      merged[key] = (typeof merged[key] === "number" ? merged[key] as number : 0) + operand;
      continue;
    }
    if (
      value !== null &&
      typeof value === "object" &&
      Array.isArray((value as { __FAKE_ARRAY_UNION__?: unknown[] }).__FAKE_ARRAY_UNION__)
    ) {
      merged[key] = resolveArrayUnion(merged[key], value);
      continue;
    }
    const existing = merged[key];
    if (isPlainObject(existing) && isPlainObject(value)) {
      merged[key] = deepMerge(existing, value);
      continue;
    }
    // A new map that carries an increment is merged into nothing, so the increment applies to 0.
    if (containsIncrement(value)) {
      merged[key] = deepMerge({}, value as Record<string, unknown>);
      continue;
    }
    merged[key] = clone(value);
  }
  return merged;
}

function containsIncrement(value: unknown): boolean {
  return Boolean(value) && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype
    && Object.values(value as Record<string, unknown>).some(entry => incrementOperand(entry) !== null || containsIncrement(entry));
}

type QueryFilter = { field: string; op: string; value: unknown };
type QueryOrder = { field: string; direction: "asc" | "desc" };

function compareValues(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() - b.getTime();
  }
  // A stored time is kept as its ISO text here; against a Date it compares as the time. Anything else matches neither side.
  if (b instanceof Date) return typeof a === "string" ? Date.parse(a) - b.getTime() : NaN;
  return String(a).localeCompare(String(b));
}

/**
 * Resolve a Firestore field path, including a dotted one.
 *
 * Real queries filter on `"site_task_triage.disposition"` and this fake read
 * it as a literal key, so every such query silently matched nothing. A query
 * that returns an empty set looks exactly like a query with no data behind it,
 * which is the worst way for a fake to be wrong.
 */
function fieldAt(data: StoredDoc, path: string): unknown {
  if (!path.includes(".")) return data[path];
  let cursor: unknown = data;
  for (const segment of path.split(".")) {
    if (!isPlainObject(cursor)) return undefined;
    cursor = cursor[segment];
  }
  return cursor;
}

function queryMatches(data: StoredDoc, filter: QueryFilter): boolean {
  const actual = fieldAt(data, filter.field);
  // As Firestore does, a range filter passes over a document that lacks the field (or holds null).
  if (actual == null && ["<=", ">=", "<", ">"].includes(filter.op)) return false;
  switch (filter.op) {
    case "==":
      return actual === filter.value;
    case "in":
      return Array.isArray(filter.value) && (filter.value as unknown[]).includes(actual);
    case "array-contains":
      return Array.isArray(actual) && actual.includes(filter.value);
    case "<=":
      return compareValues(actual, filter.value) <= 0;
    case ">=":
      return compareValues(actual, filter.value) >= 0;
    case "<":
      return compareValues(actual, filter.value) < 0;
    case ">":
      return compareValues(actual, filter.value) > 0;
    default:
      throw new Error(`Unsupported operator ${filter.op}`);
  }
}

export function createFakeFirestore(state: FakeFirestoreState) {
  let transactionTail: Promise<unknown> = Promise.resolve();
  const docKey = (collection: string, id: string) => `${collection}/${id}`;

  const readDoc = (collection: string, id: string): StoredDoc | undefined => {
    const stored = state.docs.get(docKey(collection, id));
    return stored ? clone(stored) : undefined;
  };
  const billWrites = (count: number) => { state.writes = (state.writes ?? 0) + count; };
  /** A billed read of one document (or of a query that found nothing) in `collection`, when the test counts them. */
  const countRead = (collection: string, documents = 1) => {
    state.reads = (state.reads ?? 0) + Math.max(1, documents);
    for (let index = 0; index < Math.max(1, documents); index += 1) state.readLog?.push(collection.replace(/\/[^/]+\//g, "/*/"));
  };

  function makeDocRef(collectionName: string, id: string): any {
    return {
      id,
      path: docKey(collectionName, id),
      collection: (name: string) => makeCollection(`${collectionName}/${id}/${name}`),
      __collection: collectionName,
      // A snapshot carries its own reference, as Firestore's does, so a route
      // that reads a document and then writes through `snap.ref` works here.
      get: async () => {
        countRead(collectionName);
        return {
          id,
          exists: Boolean(readDoc(collectionName, id)),
          data: () => readDoc(collectionName, id),
          ref: makeDocRef(collectionName, id),
        };
      },
      set: async (payload: StoredDoc, options?: SetOptions) => {
        billWrites(1);
        const existing = readDoc(collectionName, id) || {};
        state.docs.set(docKey(collectionName, id), applySet(existing, payload, options));
      },
      update: async (payload: StoredDoc) => {
        billWrites(1);
        const existing = readDoc(collectionName, id) || {};
        state.docs.set(docKey(collectionName, id), deepMerge(existing, payload));
      },
      delete: async () => {
        billWrites(1);
        state.docs.delete(docKey(collectionName, id));
      },
      create: async (payload: StoredDoc) => {
        billWrites(1);
        const key = docKey(collectionName, id);
        if (state.docs.has(key)) {
          const error = new Error("already exists") as Error & { code?: string };
          error.code = "already-exists";
          throw error;
        }
        state.docs.set(key, clone(payload));
      },
    };
  }

  type MockDocRef = ReturnType<typeof makeDocRef>;

  function makeQuery(
    collectionName: string,
    filters: QueryFilter[],
    orders: QueryOrder[] = [],
    limitCount: number | null = null,
    afterId: string | unknown[] | null = null,
  ): any {
    function matching(): Array<{ id: string; data: StoredDoc }> {
      let entries = Array.from(state.docs.entries())
        .filter(([key, data]) => {
          if (!key.startsWith(`${collectionName}/`) || key.slice(collectionName.length + 1).includes("/")) {
            return false;
          }
          return filters.every((filter) => queryMatches(data, filter));
        })
        .map(([key, data]) => ({
          id: key.slice(collectionName.length + 1),
          data: clone(data),
        }));
      for (const order of [...orders].reverse()) {
        entries = entries.sort((a, b) => {
          const comparison = compareValues(order.field === "__name__" ? a.id : fieldAt(a.data, order.field), order.field === "__name__" ? b.id : fieldAt(b.data, order.field));
          return order.direction === "desc" ? -comparison : comparison;
        });
      }
      // A document id, or (as Firestore also takes it) the snapshot the last page ended on.
      if (Array.isArray(afterId)) entries = entries.filter(entry => {
        for (const [index, order] of orders.entries()) {
          const comparison = compareValues(order.field === "__name__" ? entry.id : fieldAt(entry.data, order.field), afterId[index]);
          if (comparison) return (order.direction === "desc" ? -comparison : comparison) > 0;
        }
        return false;
      });
      else if (typeof afterId === "string") entries = entries.filter(entry => entry.id > afterId);
      else if (afterId) entries = entries.slice(entries.findIndex(entry => entry.id === (afterId as { id: string }).id) + 1);
      if (limitCount !== null) {
        entries = entries.slice(0, limitCount);
      }
      return entries;
    }
    return {
      where: (field: string, op: string, value: unknown) =>
        makeQuery(collectionName, [...filters, { field, op, value }], orders, limitCount, afterId),
      // The Admin SDK also accepts FieldPath.documentId(), which stringifies to __name__.
      orderBy: (field: string | { toString(): string }, direction: "asc" | "desc" = "asc") =>
        makeQuery(collectionName, filters, [...orders, { field: String(field), direction }], limitCount, afterId),
      limit: (count: number) => makeQuery(collectionName, filters, orders, count, afterId),
      /** The projection is ignored: the full data comes back. */
      select: (..._fields: string[]) => makeQuery(collectionName, filters, orders, limitCount, afterId),
      // With more than one value, one for each `orderBy` in turn (`createdAt`, then the document id).
      startAfter: (id: string, ...rest: unknown[]) => makeQuery(collectionName, filters, orders, limitCount, rest.length ? [id, ...rest] : id),
      get: async () => {
        const entries = matching();
        countRead(collectionName, entries.length);
        return {
          docs: entries.map((entry) => ({
            id: entry.id,
            data: () => clone(entry.data),
            ref: makeDocRef(collectionName, entry.id),
          })),
          // Standard QuerySnapshot fields. A route that branches on
          // `snapshot.empty` against a fake that lacks it falls through to
          // its "nothing found" error path and reports the wrong thing.
          empty: entries.length === 0,
          size: entries.length,
        };
      },
      /** `Query.count()`: billed as one read per thousand documents counted, and one when there are none. */
      count: () => ({
        get: async () => {
          const count = matching().length;
          countRead(collectionName, Math.ceil(count / 1000));
          return { data: () => ({ count }) };
        },
      }),
    };
  }

  function makeCollection(collectionName: string): any { return {
      doc: (id: string) => makeDocRef(collectionName, id),
      where: (field: string, op: string, value: unknown) =>
        makeQuery(collectionName, [{ field, op, value }]),
      orderBy: (field: string, direction: "asc" | "desc" = "asc") =>
        makeQuery(collectionName, [], [{ field, direction }]),
      limit: (count: number) => makeQuery(collectionName, [], [], count),
      select: (..._fields: string[]) => makeQuery(collectionName, []),
      count: () => makeQuery(collectionName, []).count(),
    }; }
  /** `Firestore.collectionGroup`: every document in any collection of this name, with its full path on `ref.path`. */
  function makeCollectionGroup(name: string, filters: QueryFilter[] = [], limitCount: number | null = null): any {
    return {
      where: (field: string, op: string, value: unknown) => makeCollectionGroup(name, [...filters, { field, op, value }], limitCount),
      select: (..._fields: string[]) => makeCollectionGroup(name, filters, limitCount),
      limit: (count: number) => makeCollectionGroup(name, filters, count),
      get: async () => {
        let entries = Array.from(state.docs.entries()).filter(([key, data]) => {
          const segments = key.split("/");
          return segments.length >= 2 && segments.length % 2 === 0 && segments[segments.length - 2] === name
            && filters.every(filter => queryMatches(data, filter));
        });
        if (limitCount !== null) entries = entries.slice(0, limitCount);
        countRead(name, entries.length);
        const docs = entries.map(([key, data]) => {
          const cut = key.lastIndexOf("/");
          return { id: key.slice(cut + 1), data: () => clone(data), ref: makeDocRef(key.slice(0, cut), key.slice(cut + 1)) };
        });
        return { docs, empty: docs.length === 0, size: docs.length };
      },
    };
  }
  return {
    collectionGroup: makeCollectionGroup,
    doc: (path: string) => makeDocRef(path.slice(0, path.lastIndexOf("/")), path.slice(path.lastIndexOf("/") + 1)),
    collection: makeCollection,
    /** `Firestore.getAll`: one snapshot per ref, in order, missing ones with `exists: false`. */
    getAll: async (...refs: MockDocRef[]) => Promise.all(refs.map((ref) => ref.get())),
    batch: () => {
      const creates: Array<{ ref: MockDocRef; payload: StoredDoc }> = [];
      const sets: Array<{ ref: MockDocRef; payload: StoredDoc }> = [];
      const batch = {
        create: (ref: MockDocRef, payload: StoredDoc) => { creates.push({ ref, payload: clone(payload) }); return batch; },
        set: (ref: MockDocRef, payload: StoredDoc) => { sets.push({ ref, payload: clone(payload) }); return batch; },
        commit: async () => {
          // Validate all create preconditions before publishing any writes.
          // The real SDK commit shape is checked separately; this fake only
          // supplies deterministic all-or-nothing fixture state for routes.
          const keys = new Set<string>();
          for (const { ref } of creates) {
            const key = docKey(ref.__collection, ref.id);
            if (keys.has(key) || state.docs.has(key)) {
              throw Object.assign(new Error("already exists"), { code: "already-exists" });
            }
            keys.add(key);
          }
          billWrites(creates.length + sets.length);
          for (const { ref, payload } of [...creates, ...sets]) state.docs.set(docKey(ref.__collection, ref.id), clone(payload));
          return [];
        },
      };
      return batch;
    },
    runTransaction: async <T>(
      updateFn: (tx: {
        get: (ref: MockDocRef) => Promise<{
          id: string;
          exists: boolean;
          readTime: { toMillis: () => number; toDate: () => Date };
          data: () => StoredDoc | undefined;
        }>;
        set: (ref: MockDocRef, payload: StoredDoc, options?: SetOptions) => void;
        create: (ref: MockDocRef, payload: StoredDoc) => void;
        update: (ref: MockDocRef, payload: StoredDoc) => void;
        delete: (ref: MockDocRef) => void;
      }) => Promise<T>,
    ): Promise<T> => {
      const previous = transactionTail;
      let release!: () => void;
      transactionTail = new Promise<void>(resolve => { release = resolve; });
      await previous;
      try {
      const writes: Array<() => void> = [];
      const tx = {
        create: (ref: MockDocRef, payload: StoredDoc) => {
          if (readDoc(ref.__collection, ref.id)) throw new Error("already-exists");
          writes.push(() => { state.docs.set(docKey(ref.__collection, ref.id), clone(payload)); });
        },
        delete: (ref: MockDocRef) => { writes.push(() => { state.docs.delete(docKey(ref.__collection, ref.id)); }); },
        // Accepts doc refs and query objects (Firestore transactions allow
        // tx.get(query), used by the earnings-aggregate lazy backfill).
        get: async (ref: MockDocRef | { get: () => Promise<unknown>; __collection?: undefined }) => {
          if (!("__collection" in ref) || ref.__collection === undefined) {
            return (ref as { get: () => Promise<never> }).get();
          }
          const docRef = ref as MockDocRef;
          const readAt = Date.now();
          countRead(docRef.__collection);
          return {
            id: docRef.id,
            exists: Boolean(readDoc(docRef.__collection, docRef.id)),
            readTime: { toMillis: () => readAt, toDate: () => new Date(readAt) },
            data: () => readDoc(docRef.__collection, docRef.id),
            ref: docRef,
          };
        },
        set: (ref: MockDocRef, payload: StoredDoc, options?: SetOptions) => {
          writes.push(() => {
            const existing = readDoc(ref.__collection, ref.id) || {};
            state.docs.set(docKey(ref.__collection, ref.id), applySet(existing, payload, options));
          });
        },
        update: (ref: MockDocRef, payload: StoredDoc) => {
          writes.push(() => {
            const existing = readDoc(ref.__collection, ref.id) || {};
            state.docs.set(docKey(ref.__collection, ref.id), deepMerge(existing, payload));
          });
        },
      };
      const result = await updateFn(tx);
      billWrites(writes.length);
      for (const write of writes) {
        write();
      }
      return result;
      } finally { release(); }
    },
  };
}

/**
 * Module-level singleton so a vi.mock factory and the test body observe the
 * same store. Call `sharedFakeFirestoreState.docs.clear()` in beforeEach.
 */
export const sharedFakeFirestoreState = createFakeFirestoreState();
export const sharedFakeFirestore = createFakeFirestore(sharedFakeFirestoreState);
