/**
 * The attribute the prerender step puts on `#root` when its markup is the
 * server rendering of the client's own tree (`AppRoot`), so main.tsx may
 * hydrate it rather than replace it.
 */
export const HYDRATE_ATTRIBUTE = "data-hydrate";
