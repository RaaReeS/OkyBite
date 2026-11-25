import type { ReportReason } from "@safebite/core";
import { supabase } from "./supabase";

export type CreateReportResult =
  { ok: true } | { ok: false; reason: "duplicate" | "rate_limited" | "not_found" | "failed" };

function codeOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

/**
 * Avisa de un error en una carta o en un plato. Toda la seguridad (restaurante
 * público, límite diario, un aviso abierto por plato) vive en la función de la
 * base de datos; aquí solo se traducen sus errores. El aviso no lleva el perfil
 * de alergias de quien lo envía.
 */
export async function createMenuReport(input: {
  restaurantId: string;
  /** null: el aviso es de toda la carta. */
  dishId: string | null;
  reason: ReportReason;
  details: string | null;
}): Promise<CreateReportResult> {
  try {
    const { error } = await supabase.rpc("create_menu_report", {
      p_restaurant_id: input.restaurantId,
      // Los tipos generados no modelan los argumentos nulos: la función admite null.
      p_dish_id: input.dishId as string,
      p_reason: input.reason,
      p_details: input.details as string,
    });
    if (error === null) return { ok: true };
    const code = codeOf(error);
    if (code === "SB409") return { ok: false, reason: "duplicate" };
    if (code === "SB429") return { ok: false, reason: "rate_limited" };
    if (code === "P0002") return { ok: false, reason: "not_found" };
    return { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
