"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { textField } from "@/lib/forms";
import { isUuid } from "@/lib/ids";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Los ids llegan del formulario: son entrada no fiable. Se valida su forma aquí;
// la base de datos exige además el rol admin con el segundo paso.

const REPORT_STATUSES = ["open", "resolved", "dismissed"] as const;

function isReportStatus(value: string | undefined): value is (typeof REPORT_STATUSES)[number] {
  return (REPORT_STATUSES as readonly (string | undefined)[]).includes(value);
}

export async function setReportStatus(formData: FormData): Promise<void> {
  await requireAdmin();
  const reportId = textField(formData, "report_id");
  const status = textField(formData, "status");
  if (!isUuid(reportId) || !isReportStatus(status)) {
    throw new Error("Datos del aviso no válidos");
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_report_status", {
    p_report_id: reportId,
    p_status: status,
  });
  if (error) throw error;
  refresh();
}

export async function setDishHidden(formData: FormData): Promise<void> {
  await requireAdmin();
  const dishId = textField(formData, "dish_id");
  const hidden = textField(formData, "hidden");
  if (!isUuid(dishId) || (hidden !== "true" && hidden !== "false")) {
    throw new Error("Datos del plato no válidos");
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_dish_hidden", {
    p_dish_id: dishId,
    p_hidden: hidden === "true",
  });
  if (error) throw error;
  refresh();
}
