import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/i18n";
import { describeAuditEntry } from "@/lib/audit-entry";
import { listMenuAudit } from "@/lib/data/audit-log";
import { listMyDishes } from "@/lib/data/dishes";
import { isUuid } from "@/lib/ids";

export const metadata: Metadata = { title: "Historial de cambios · SafeBite" };

const dateFormat = new Intl.DateTimeFormat("es-ES", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Madrid",
});

const linkClass =
  "inline-flex min-h-11 items-center text-sm font-semibold text-primary-text hover:underline";

function parsePage(value: string | string[] | undefined): number {
  const page = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

export default async function AuditPage({
  params,
  searchParams,
}: PageProps<"/panel/restaurantes/[id]/historial">) {
  const t = getMessages();
  const { id } = await params;
  const query = await searchParams;
  const page = parsePage(query.pagina);
  const dishParam = Array.isArray(query.plato) ? query.plato[0] : query.plato;
  const dishId = isUuid(dishParam) ? dishParam : undefined;

  const { restaurant, dishes } = await listMyDishes(id);
  const { rows, hasMore } = await listMenuAudit(restaurant.id, { page, dishId });
  const base = `/panel/restaurantes/${restaurant.id}`;
  const pageHref = (target: number) =>
    `${base}/historial?pagina=${target}${dishId ? `&plato=${dishId}` : ""}`;

  return (
    <>
      <Link href={base} className={`${linkClass} w-fit`}>
        {t.dishes.backToRestaurant}
      </Link>
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t.audit.title}</h1>
        <p className="text-sm text-muted">{restaurant.name}</p>
      </div>
      <p className="text-muted">{t.audit.description}</p>

      <form
        method="get"
        aria-label={t.audit.filterLabel}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t.audit.filterLabel}
          <select
            name="plato"
            defaultValue={dishId ?? ""}
            className="min-h-11 rounded-xl border border-input bg-card px-3 font-normal"
          >
            <option value="">{t.audit.allDishes}</option>
            {dishes.map((dish) => (
              <option key={dish.id} value={dish.id}>
                {dish.name}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary">
          {t.audit.filter}
        </Button>
      </form>

      {rows.length === 0 ? (
        <p className="text-muted">{t.audit.empty}</p>
      ) : (
        <ul
          aria-label={t.audit.listLabel}
          className="flex flex-col divide-y divide-line overflow-hidden rounded-2xl bg-card shadow-card"
        >
          {rows.map((row) => {
            const entry = describeAuditEntry(row, t);
            const actor =
              t.audit.actors[row.actor_kind as keyof typeof t.audit.actors] ?? row.actor_kind;
            return (
              <li key={row.id} className="flex flex-col gap-1 px-5 py-4">
                <span className="font-semibold">{entry.title}</span>
                {entry.changes.map((change) => (
                  <span key={change} className="text-sm break-words">
                    {change}
                  </span>
                ))}
                <span className="text-sm text-muted">
                  {actor} · {dateFormat.format(new Date(row.created_at))}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <nav className="flex justify-between gap-4">
        {page > 1 ? (
          <Link className={linkClass} href={pageHref(page - 1)}>
            {t.audit.newer}
          </Link>
        ) : (
          <span />
        )}
        {hasMore ? (
          <Link className={linkClass} href={pageHref(page + 1)}>
            {t.audit.older}
          </Link>
        ) : null}
      </nav>
    </>
  );
}
