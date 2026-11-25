import "server-only";
import { getMyRestaurant } from "@/lib/data/restaurants";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const AUDIT_PAGE_SIZE = 25;

/**
 * Historial de cambios de la carta de un restaurante del dueño con sesión (404
 * si no es suyo). Más reciente primero. RLS ya limita las filas al dueño.
 */
export async function listMenuAudit(
  restaurantId: string,
  options: { page: number; dishId?: string },
) {
  const restaurant = await getMyRestaurant(restaurantId);
  const supabase = await createSupabaseServerClient();
  const from = (options.page - 1) * AUDIT_PAGE_SIZE;

  let query = supabase
    .from("menu_audit_log")
    .select("*")
    .eq("restaurant_id", restaurant.id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    // Una fila de más para saber si hay otra página.
    .range(from, from + AUDIT_PAGE_SIZE);
  if (options.dishId !== undefined) query = query.eq("dish_id", options.dishId);

  const { data, error } = await query;
  if (error) throw error;
  return {
    restaurant,
    rows: data.slice(0, AUDIT_PAGE_SIZE),
    hasMore: data.length > AUDIT_PAGE_SIZE,
  };
}
