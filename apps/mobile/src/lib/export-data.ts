import { isTooManyRequestsError } from "./restaurants";
import { supabase } from "./supabase";

export type ExportResult =
  { ok: true; json: string; fileName: string } | { ok: false; reason: "rate_limited" | "failed" };

/**
 * Pide a la base de datos todos los datos de la cuenta (RGPD, portabilidad).
 * La función no admite parámetros: solo exporta los de quien tiene la sesión.
 */
export async function exportMyData(now: Date = new Date()): Promise<ExportResult> {
  try {
    const { data, error } = await supabase.rpc("export_my_data");
    if (error) {
      return { ok: false, reason: isTooManyRequestsError(error) ? "rate_limited" : "failed" };
    }
    if (data === null) return { ok: false, reason: "failed" };
    return {
      ok: true,
      json: JSON.stringify(data, null, 2),
      fileName: `safebite-datos-${now.toISOString().slice(0, 10)}.json`,
    };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
