/**
 * The app's own HTML for a path, as the static server or the Vite dev middleware would serve it, so a page the server
 * renders itself (the public job pages) starts from the same document the app boots in. `server/vite.ts` (development) and
 * `serveStatic` (production) each set the provider when they start; before that, none is set.
 */
export type ShellProvider = (pathname: string, originalUrl: string) => Promise<string | null>;

let provider: ShellProvider | null = null;

export function setShellProvider(next: ShellProvider | null) { provider = next; }

export async function shellFor(pathname: string, originalUrl: string = pathname): Promise<string | null> {
  return provider ? provider(pathname, originalUrl) : null;
}
