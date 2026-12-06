/**
 * Every document a query matches, read a page at a time in document-id order, however many there are (server/AGENTS.md:
 * page the relevant history rather than stopping at a result count). A check that trusts "not found" must read them all.
 */
type Doc = { id: string; data: () => Record<string, unknown> | undefined };
type Page = { startAfter: (id: string) => Page; get: () => Promise<{ docs: Doc[] }> };
type Pageable = { orderBy: (field: string) => { limit: (n: number) => Page } };

export const PAGED_QUERY_PAGE_SIZE = 500;

export async function allDocsPaged<D extends Doc = Doc>(query: Pageable, pageSize = PAGED_QUERY_PAGE_SIZE): Promise<D[]> {
  const all: D[] = [];
  let after: string | null = null;
  for (;;) {
    let page = query.orderBy("__name__").limit(pageSize);
    if (after) page = page.startAfter(after);
    const { docs } = await page.get();
    all.push(...(docs as D[]));
    if (docs.length < pageSize) return all;
    after = docs[docs.length - 1].id;
  }
}
