"use client";

import { REPORT_REASONS, REPORT_REASON_LABELS, REPORT_DETAILS_MAX } from "@safebite/core";
import Link from "next/link";
import { useActionState, useState } from "react";
import { reportDish } from "@/app/r/[slug]/report-actions";
import { FormStatus } from "@/components/form-status";
import { Button } from "@/components/ui/button";
import { TextAreaField } from "@/components/ui/field";
import { getMessages } from "@/i18n";
import { initialFormState } from "@/lib/forms";

type ReportDishProps = {
  restaurantId: string;
  /** null: el aviso es de toda la carta. */
  dishId: string | null;
  dishName: string | null;
  signedIn: boolean;
  loginHref: string;
};

const TRIGGER_CLASSES =
  "inline-flex min-h-11 w-fit items-center text-sm font-semibold text-primary-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-text";

/**
 * «Avisar de un error» en un plato o en toda la carta. El aviso nunca lleva el
 * perfil de alergias de quien lo envía. Sin sesión, invita a iniciar sesión.
 */
export function ReportDish({
  restaurantId,
  dishId,
  dishName,
  signedIn,
  loginHref,
}: ReportDishProps) {
  const t = getMessages();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(reportDish, initialFormState);

  if (!signedIn) {
    return (
      <Link href={loginHref} className={TRIGGER_CLASSES}>
        {t.reports.signIn}
      </Link>
    );
  }
  if (state.status === "success") {
    return (
      <p role="status" className="text-sm font-medium text-success-fg">
        {state.message}
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={TRIGGER_CLASSES}>
        {dishName === null ? t.reports.openMenu : t.reports.open}
      </button>
    );
  }

  return (
    <form
      action={action}
      aria-label={dishName === null ? t.reports.formForMenu : t.reports.formFor(dishName)}
      className="flex flex-col gap-3 rounded-xl bg-surface p-4"
    >
      <input type="hidden" name="restaurantId" value={restaurantId} />
      <input type="hidden" name="dishId" value={dishId ?? ""} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">{t.reports.reasonLegend}</legend>
        {REPORT_REASONS.map((reason) => (
          <label key={reason} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="radio"
              name="reason"
              value={reason}
              required
              defaultChecked={state.values?.reason === reason}
              className="size-4 accent-primary"
            />
            {REPORT_REASON_LABELS[reason]}
          </label>
        ))}
        {state.fieldErrors?.reason ? (
          <p className="text-sm font-semibold text-danger">{state.fieldErrors.reason}</p>
        ) : null}
      </fieldset>
      <TextAreaField
        name="details"
        label={t.reports.detailsLabel}
        hint={t.reports.detailsHint}
        maxLength={REPORT_DETAILS_MAX}
        defaultValue={state.values?.details ?? ""}
        error={state.fieldErrors?.details}
      />
      <FormStatus state={state} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? t.reports.sending : t.reports.send}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
          {t.reports.cancel}
        </Button>
      </div>
    </form>
  );
}
