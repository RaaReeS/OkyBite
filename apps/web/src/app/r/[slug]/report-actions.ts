"use server";

import { isReportReason, validateReportDetails } from "@safebite/core";
import { getMessages } from "@/i18n";
import { getCurrentUser } from "@/lib/auth";
import { createMenuReport } from "@/lib/data/reports";
import { textField, type FormState } from "@/lib/forms";
import { isUuid } from "@/lib/ids";

/**
 * Aviso de un error en una carta o en un plato. Solo cuentas de comensal. Los
 * ids llegan del navegador: se validan aquí y la base de datos vuelve a
 * comprobar que el restaurante y el plato son públicos.
 */
export async function reportDish(_prev: FormState, formData: FormData): Promise<FormState> {
  const t = getMessages();
  const user = await getCurrentUser();
  if (user === null) return { status: "error", message: t.reports.signInRequired };
  if (user.role !== "diner") return { status: "error", message: t.reports.dinersOnly };

  const restaurantId = textField(formData, "restaurantId");
  const dishValue = textField(formData, "dishId") ?? "";
  if (!isUuid(restaurantId) || (dishValue !== "" && !isUuid(dishValue))) {
    return { status: "error", message: t.common.genericError };
  }

  const reason = textField(formData, "reason");
  const detailsText = textField(formData, "details") ?? "";
  if (!isReportReason(reason)) {
    return {
      status: "error",
      fieldErrors: { reason: t.reports.reasonRequired },
      values: { details: detailsText },
    };
  }
  const details = validateReportDetails(detailsText);
  if (!details.ok) {
    return {
      status: "error",
      fieldErrors: { details: t.reports.detailsTooLong },
      values: { reason, details: detailsText },
    };
  }

  const result = await createMenuReport({
    restaurantId,
    dishId: dishValue === "" ? null : dishValue,
    reason,
    details: details.value,
  });
  if (result.ok) return { status: "success", message: t.reports.thanks };

  const messages = {
    duplicate: t.reports.duplicate,
    too_many: t.reports.tooMany,
    not_found: t.reports.notFound,
    failed: t.common.genericError,
  };
  return {
    status: "error",
    message: messages[result.code],
    values: { reason, details: detailsText },
  };
}
