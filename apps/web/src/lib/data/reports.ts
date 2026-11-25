import "server-only";
import type { ReportReason } from "@safebite/core";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CreateReportResult =
  { ok: true } | { ok: false; code: "duplicate" | "too_many" | "not_found" | "failed" };

/**
 * Crea un aviso de error en una carta con la sesión del comensal. Toda la
 * seguridad (restaurante público, límite diario, un aviso abierto por plato)
 * vive en la función de la base de datos; aquí solo se traducen sus errores.
 */
export async function createMenuReport(input: {
  restaurantId: string;
  /** null: el aviso es de toda la carta. */
  dishId: string | null;
  reason: ReportReason;
  details: string | null;
}): Promise<CreateReportResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("create_menu_report", {
    p_restaurant_id: input.restaurantId,
    // Los tipos generados no modelan los argumentos nulos: la función admite null.
    p_dish_id: input.dishId as string,
    p_reason: input.reason,
    p_details: input.details ?? undefined,
  });
  if (error === null) return { ok: true };
  if (error.code === "SB409") return { ok: false, code: "duplicate" };
  if (error.code === "SB429") return { ok: false, code: "too_many" };
  if (error.code === "P0002") return { ok: false, code: "not_found" };
  return { ok: false, code: "failed" };
}
