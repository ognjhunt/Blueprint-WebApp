/** The route-transition fallback: a plain spinner and "Loading", in the page's own colour on either ground (`.route-loading`, index.css). */
export function LoadingScreen() {
  return (
    <div className="route-loading flex items-center justify-center">
      <div className="flex flex-col items-center gap-3 opacity-70">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-current border-t-transparent" />
        <span className="text-[15px] font-medium">Loading</span>
      </div>
    </div>
  );
}
