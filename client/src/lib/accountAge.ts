/** Firebase keeps its user in local or session storage, or as a record in this IndexedDB store (its default). */
const USER_KEY = "firebase:authUser:";
const DATABASE = "firebaseLocalStorageDb";
const STORE = "firebaseLocalStorage";

/** `createdAt` is the account's creation time in ms, as Firebase saves it. A user without one counts as older. */
const madeBefore = (user: unknown, time: number) => !(Number((user as { createdAt?: unknown } | null)?.createdAt) >= time);

/** Whether local or session storage holds a signed-in user whose account was made before `time`. */
export function storedAccountBefore(time: number) {
  try {
    return [localStorage, sessionStorage].some(store => Object.keys(store).some(key =>
      key.startsWith(USER_KEY) && madeBefore(JSON.parse(store.getItem(key) || "null"), time)));
  } catch { return true; }
}

/** The same for Firebase's IndexedDB store. When the browser cannot say, it may hold one. */
export async function databaseAccountBefore(time: number) {
  try {
    if (!(await indexedDB.databases()).some(database => database.name === DATABASE)) return false;
    return await new Promise<boolean>(resolve => {
      const request = indexedDB.open(DATABASE);
      let gone = false;
      // Deleted since it was listed: never leave an empty database for Firebase to find.
      request.onupgradeneeded = () => { gone = true; request.transaction?.abort(); };
      request.onerror = () => resolve(!gone);
      request.onblocked = () => resolve(true);
      request.onsuccess = () => {
        const database = request.result, answer = (held: boolean) => { database.close(); resolve(held); };
        try {
          if (!database.objectStoreNames.contains(STORE)) return answer(false);
          const read = database.transaction(STORE, "readonly").objectStore(STORE).getAll();
          read.onsuccess = () => answer(read.result.some(({ fbase_key, value }) => String(fbase_key).startsWith(USER_KEY) && madeBefore(value, time)));
          read.onerror = () => answer(true);
        } catch { answer(true); }
      };
    });
  } catch { return true; }
}
