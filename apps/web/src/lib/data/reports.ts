import "server-only";
import type { ReportReason } from "@safebite/core";
import { requireAdmin } from "@/lib/auth";
import { getMyRestaurant } from "@/lib/data/restaurants";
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

/**
 * Avisos de todos los restaurantes, para el administrador. La función de la base
 * de datos vuelve a exigir el rol admin con el segundo paso y no devuelve quién
 * avisó.
 */
export async function listReports() {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_reports");
  if (error) throw error;
  return data;
}

export type AdminReport = Awaited<ReturnType<typeof listReports>>[number];

/**
 * Avisos anónimos de una carta del dueño con sesión (404 si no es suya). La vista
 * de la base de datos solo devuelve los motivos graves y nunca quién avisó ni su
 * texto libre.
 */
export async function listReportNotices(restaurantId: string) {
  const restaurant = await getMyRestaurant(restaurantId);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("restaurant_report_notices")
    .select("dish_id, reason, open_count")
    .eq("restaurant_id", restaurant.id)
    .order("last_reported_at", { ascending: false });
  if (error) throw error;
  // Los tipos generados de una vista admiten nulos; en la vista el recuento siempre existe.
  return data.map((row) => ({
    dish_id: row.dish_id,
    reason: row.reason,
    open_count: row.open_count ?? 0,
  }));
}

export type ReportNotice = Awaited<ReturnType<typeof listReportNotices>>[number];
