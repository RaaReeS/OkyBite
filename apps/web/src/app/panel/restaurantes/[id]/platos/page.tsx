import { ALLERGENS, REPORT_REASON_LABELS, formatCents } from "@safebite/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { getMessages } from "@/i18n";
import { declaredCount, listMyDishes, suggestionsOf } from "@/lib/data/dishes";
import { listReportNotices } from "@/lib/data/reports";
import { moveDish } from "./actions";

export const metadata: Metadata = { title: "Platos · SafeBite" };

export default async function DishesPage({
  params,
  searchParams,
}: PageProps<"/panel/restaurantes/[id]/platos">) {
  const t = getMessages();
  const { id } = await params;
  const { importados } = await searchParams;
  const imported = Number(importados);
  const { restaurant, dishes } = await listMyDishes(id);
  const notices = await listReportNotices(restaurant.id);
  const menuNotices = notices.filter((notice) => notice.dish_id === null);
  const base = `/panel/restaurantes/${restaurant.id}`;
  const incomplete = dishes.filter((dish) => declaredCount(dish) < ALLERGENS.length).length;

  return (
    <>
      <Link
        href={base}
        className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-primary-text hover:underline"
      >
        {t.dishes.backToRestaurant}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t.dishes.title}</h1>
          <p className="text-sm text-muted">
            {restaurant.name} · {t.dishes.count(dishes.length)}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={`${base}/platos/importar`} variant="secondary" icon="document">
            {t.menuImport.open}
          </ButtonLink>
          <ButtonLink href={`${base}/platos/nuevo`} icon="add">
            {t.dishes.newDish}
          </ButtonLink>
        </div>
      </div>

      {Number.isInteger(imported) && imported > 0 ? (
        <Alert tone="success">{t.menuImport.imported(imported)}</Alert>
      ) : null}

      {incomplete > 0 ? (
        <Alert tone="warning">{t.allergens.incompleteSummary(incomplete)}</Alert>
      ) : null}

      {menuNotices.map((notice) => (
        <Alert key={notice.reason} tone="warning">
          <p className="font-semibold">{t.reportNotices.menu(notice.open_count)}</p>
          <p>{REPORT_REASON_LABELS[notice.reason]}</p>
          <p>{t.reportNotices.advice}</p>
        </Alert>
      ))}

      {dishes.length === 0 ? (
        <p className="text-muted">{t.dishes.empty}</p>
      ) : (
        <ol
          aria-label={t.dishes.title}
          className="flex flex-col divide-y divide-line overflow-hidden rounded-2xl bg-card shadow-card"
        >
          {dishes.map((dish, index) => (
            <li key={dish.id} className="flex flex-col gap-2 px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex flex-col">
                  <form action={moveDish.bind(null, restaurant.id, dish.id, "up")}>
                    <Button
                      type="submit"
                      variant="secondary"
                      className="px-2 py-0.5"
                      disabled={index === 0}
                      aria-label={t.dishes.moveUp(dish.name)}
                    >
                      ↑
                    </Button>
                  </form>
                  <form action={moveDish.bind(null, restaurant.id, dish.id, "down")}>
                    <Button
                      type="submit"
                      variant="secondary"
                      className="px-2 py-0.5"
                      disabled={index === dishes.length - 1}
                      aria-label={t.dishes.moveDown(dish.name)}
                    >
                      ↓
                    </Button>
                  </form>
                </div>
                <Link
                  href={`${base}/platos/${dish.id}`}
                  className="flex flex-1 flex-wrap items-center justify-between gap-2 hover:underline"
                >
                  <span className="flex flex-col">
                    <span className="font-medium">{dish.name}</span>
                    <span className="text-sm text-muted">
                      {dish.category ?? t.dishes.noCategory}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-sm">
                    <AllergenStatusBadge missing={ALLERGENS.length - declaredCount(dish)} />
                    {suggestionsOf(dish).length > 0 ? (
                      <span className="inline-flex w-fit rounded-full bg-warning-bg px-3 py-1 text-xs font-semibold text-warning-fg">
                        {t.menuImport.toReview}
                      </span>
                    ) : null}
                    {dish.is_active ? null : (
                      <span className="inline-flex w-fit rounded-full bg-surface px-3 py-1 text-xs font-semibold text-muted">
                        {t.dishes.inactive}
                      </span>
                    )}
                    {dish.price_cents === null ? null : (
                      <span>{formatCents(dish.price_cents)}</span>
                    )}
                  </span>
                </Link>
              </div>
              <DishNotices
                hidden={dish.hidden_by_admin}
                notices={notices.filter((notice) => notice.dish_id === dish.id)}
              />
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function AllergenStatusBadge({ missing }: { missing: number }) {
  const t = getMessages();
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
        missing === 0 ? "bg-primary-soft text-primary-strong" : "bg-warning-bg text-warning-fg"
      }`}
    >
      {missing === 0 ? t.allergens.complete : t.allergens.missing(missing)}
    </span>
  );
}

/** Aviso anónimo de un posible error y etiqueta de plato oculto (ver reportNotices). */
function DishNotices({
  hidden,
  notices,
}: {
  hidden: boolean;
  notices: Awaited<ReturnType<typeof listReportNotices>>;
}) {
  const t = getMessages();
  if (!hidden && notices.length === 0) return null;
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-warning-bg px-3 py-2 text-sm text-warning-fg">
      {hidden ? (
        <div>
          <p className="font-semibold">{t.reportNotices.hidden}</p>
          <p>{t.reportNotices.hiddenAdvice}</p>
        </div>
      ) : null}
      {notices.map((notice) => (
        <div key={notice.reason}>
          <p className="font-semibold">{t.reportNotices.dish(notice.open_count)}</p>
          <p>{REPORT_REASON_LABELS[notice.reason]}</p>
        </div>
      ))}
      {notices.length > 0 ? <p>{t.reportNotices.advice}</p> : null}
    </div>
  );
}
