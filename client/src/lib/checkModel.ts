// Small supervised text classifiers. Fit inverse-document-frequency weighted
// nearest centroids once, entirely on device. Only synthetic examples are used.
// Discard weak or tied matches. These labels never establish a supplier fact.
function classifier<T extends string>(examples: Record<T, string[]>) {
  const tokens = (s: string) => s.toLowerCase().match(/[a-z]+/g)?.filter(w =>
    !/^(?:a|in|of|to|is|for|the|this|and|our|on|it|into|from|we|with|an|at|per|each|do|can|by|are|my|how|i|need|want|more|less)$/.test(w)) ?? [];
  const corpus = (Object.keys(examples) as T[]).map(label => ({ label, docs: examples[label].map(tokens) }));
  const frequency = new Map<string, number>();
  const docs = corpus.flatMap(x => x.docs);
  for (const doc of docs) for (const w of new Set(doc)) frequency.set(w, (frequency.get(w) ?? 0) + 1);
  function vector(words: string[]) {
    const weights = new Map<string, number>();
    for (const w of words) {
      const count = frequency.get(w);
      if (count) weights.set(w, (weights.get(w) ?? 0) + Math.log(1 + docs.length / count));
    }
    const norm = Math.hypot(...weights.values());
    for (const [w, value] of weights) weights.set(w, value / norm);
    return weights;
  }
  const centers = corpus.map(({ label, docs }) => ({ label, weights: vector(docs.flat()) }));
  return (text: string, minTerms = 2): T | null => {
    const input = vector(tokens(text));
    const [first, second] = centers.map(({ label, weights }) => {
      const common = [...input].filter(([w]) => weights.has(w));
      return { label, count: common.length, score: common.reduce((n, [w, v]) => n + v * weights.get(w)!, 0) };
    }).sort((a, b) => b.score - a.score);
    return first.count >= minTerms && first.score > 0.18 && first.score > 1.35 * second.score ? first.label : null;
  };
}

export const inferWorkflow = classifier({
  bedding: ["strip beds remove dirty sheets", "strip hotel bed linens", "remove fitted sheets from mattresses", "stripping king beds housekeeping"],
  food_portioning: ["scoop rice chicken onto meal trays", "fill vegetarian meals add chicken", "serve portions cafeteria trays", "dish ingredients into bowls", "dispense food lunch trays"],
  laundry_folding: ["fold laundry linen", "stack clean towels piles", "reject stained towels", "fold towels stack linens"],
  transport: ["take carts to floors", "carry laundry carts", "move folded linens on carts", "deliver clean towels", "move sealed cartons between cold rooms", "carry unopened cases from receiving to shipping", "haul full pallets to storage", "run totes between receiving and packing"],
  packing_kitting: ["bag shirts in mailers", "pack orders into boxes", "assemble mixed kits", "box bottles seal cartons", "pack skincare orders wrap bottles shipping label", "pack sealed pills with booklet in pouch", "box gift set mailer", "box electronics with a matching warranty card"],
  machine_tending: ["load lathe unload parts", "feed blanks into press", "load unload laser cutter", "load CNC machine fixture"],
  pick_and_place: ["pick then place in nest", "pick parts place in tray", "pick place face up on pin"],
  sorting: ["separate colors sizes", "sort items by size", "sort returns"],
});
export const inferGoal = classifier({
  output: ["boost production increase throughput", "increase capacity handle orders faster", "speed up output", "clear backlog improve productivity", "raise production increase output"],
  cost: ["reduce costs cut labor expenses", "save money reduce cost", "lower costs cheaper", "cut payroll spend wages", "reduce overtime savings"],
  nights: ["cover nights overnight", "staff night shift", "graveyard shift midnight", "work overnight", "staff nights unattended"],
  staffing: ["short staffed vacancies", "cannot hire find people", "staff shortage cover shifts", "hiring workers understaffed"],
  quality: ["reduce errors damage", "prevent defects improve quality", "fewer mistakes rejects", "consistent accuracy avoid breakage", "prevent scratches reduce damage", "catch stains before packing", "wrong items errors", "consistent portions improve quality"],
});
export type Goal = NonNullable<ReturnType<typeof inferGoal>>;
