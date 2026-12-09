export type DemandCityKey = "austin" | "san-francisco";

export function normalizeDemandCity(value: string | null | undefined): DemandCityKey | null {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, "-");

  if (!normalized) return null;

  if (["austin", "austin-tx"].includes(normalized)) {
    return "austin";
  }

  if (
    [
      "san-francisco",
      "san-francisco-ca",
      "sf",
      "bay-area",
      "san-francisco-bay-area",
    ].includes(normalized)
  ) {
    return "san-francisco";
  }

  return null;
}

