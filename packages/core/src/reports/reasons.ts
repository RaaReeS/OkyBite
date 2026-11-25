/**
 * Motivos para avisar de un error en una carta.
 *
 * Fuente única de verdad: el enum `report_reason` de Postgres debe tener
 * exactamente estos valores, en este orden.
 */
export const REPORT_REASONS = [
  "missing_allergen", // contiene un alérgeno que no figura
  "wrong_allergen_level", // el nivel declarado no es el correcto
  "dish_not_served", // el plato ya no se sirve
  "wrong_info", // otro dato incorrecto (precio, ingredientes…)
  "other",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export function isReportReason(value: unknown): value is ReportReason {
  return typeof value === "string" && (REPORT_REASONS as readonly string[]).includes(value);
}

/** Motivos que además avisan al restaurante (de forma anónima). */
export const GRAVE_REPORT_REASONS = ["missing_allergen", "wrong_allergen_level"] as const;

export function isGraveReportReason(reason: ReportReason): boolean {
  return (GRAVE_REPORT_REASONS as readonly string[]).includes(reason);
}

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  missing_allergen: "Contiene un alérgeno que no figura",
  wrong_allergen_level: "El nivel de alérgeno declarado no es correcto",
  dish_not_served: "El plato ya no se sirve",
  wrong_info: "Otro dato incorrecto (precio, ingredientes…)",
  other: "Otro motivo",
};

export const REPORT_DETAILS_MAX = 500;

export type ReportDetailsResult = { ok: true; value: string | null } | { ok: false };

/** Recorta el texto libre; vacío es «sin texto»; más de 500 caracteres no es válido. */
export function validateReportDetails(raw: string | null | undefined): ReportDetailsResult {
  const text = (raw ?? "").trim();
  if (text === "") return { ok: true, value: null };
  if (text.length > REPORT_DETAILS_MAX) return { ok: false };
  return { ok: true, value: text };
}
