import { REPORT_REASON_LABELS } from "@safebite/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/i18n";
import { listReports, type AdminReport } from "@/lib/data/reports";
import { setDishHidden, setReportStatus } from "./actions";

export const metadata: Metadata = { title: "Avisos de errores · SafeBite" };

type Filter = "pendientes" | "resueltos" | "todos";

const FILTERS: readonly Filter[] = ["pendientes", "resueltos", "todos"];

const FILTER_STATUSES: Record<Filter, readonly AdminReport["status"][] | null> = {
  pendientes: ["open"],
  resueltos: ["resolved", "dismissed"],
  todos: null,
};

function parseFilter(value: string | string[] | undefined): Filter {
  return FILTERS.find((filter) => filter === value) ?? "pendientes";
}

const dateFormat = new Intl.DateTimeFormat("es-ES", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Madrid",
});

type Group = {
  key: string;
  restaurantName: string;
  city: string;
  dishId: string | null;
  dishName: string | null;
  dishHidden: boolean;
  reports: AdminReport[];
};

/** Agrupa los avisos por restaurante y plato, conservando el orden de la lista. */
function groupReports(reports: readonly AdminReport[]): Group[] {
  const groups = new Map<string, Group>();
  for (const report of reports) {
    const key = `${report.restaurant_id}|${report.dish_id ?? ""}`;
    const group = groups.get(key) ?? {
      key,
      restaurantName: report.restaurant_name,
      city: report.city,
      dishId: report.dish_id,
      dishName: report.dish_name,
      dishHidden: report.dish_hidden,
      reports: [],
    };
    group.reports.push(report);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reportes">) {
  const t = getMessages();
  const filter = parseFilter((await searchParams).estado);
  const statuses = FILTER_STATUSES[filter];
  const all = await listReports();
  const rows = statuses === null ? all : all.filter((report) => statuses.includes(report.status));
  const groups = groupReports(rows);

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t.admin.reports.title}</h1>
        <p className="text-muted">{t.admin.reports.description}</p>
      </div>

      <nav aria-label={t.admin.reports.filterLabel} className="flex flex-wrap gap-2">
        {FILTERS.map((option) => (
          <Link
            key={option}
            href={`/admin/reportes?estado=${option}`}
            aria-current={option === filter ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-text ${
              option === filter
                ? "border-primary bg-primary text-on-primary"
                : "border-input bg-card hover:bg-surface"
            }`}
          >
            {t.admin.reports.filters[option]}
          </Link>
        ))}
      </nav>

      {groups.length === 0 ? (
        <p className="text-muted">{t.admin.reports.empty[filter]}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((group) => (
            <GroupCard key={group.key} group={group} />
          ))}
        </div>
      )}
    </>
  );
}

function GroupCard({ group }: { group: Group }) {
  const t = getMessages();
  const headingId = `report-group-${group.key.replace(/[^0-9a-f]/gi, "")}`;
  const dishLabel =
    group.dishName ??
    (group.dishId === null ? t.admin.reports.wholeMenu : t.admin.reports.dishRemoved);

  return (
    <article
      aria-labelledby={headingId}
      className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={headingId} className="text-lg font-semibold">
            {group.restaurantName} · {dishLabel}
          </h2>
          <p className="text-sm text-muted">{group.city}</p>
          {group.dishHidden ? (
            <p className="w-fit rounded-full bg-warning-bg px-2.5 py-0.5 text-xs font-medium text-warning-fg">
              {t.admin.reports.dishHidden}
            </p>
          ) : null}
        </div>
        {group.dishId === null ? null : (
          <form action={setDishHidden}>
            <input type="hidden" name="dish_id" value={group.dishId} />
            <input type="hidden" name="hidden" value={group.dishHidden ? "false" : "true"} />
            <Button type="submit" variant="secondary">
              {group.dishHidden ? t.admin.reports.show : t.admin.reports.hide}
            </Button>
          </form>
        )}
      </div>

      <ul className="flex flex-col divide-y divide-line">
        {group.reports.map((report) => (
          <li key={report.report_id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{REPORT_REASON_LABELS[report.reason]}</span>
              <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-medium">
                {t.admin.reports.statuses[report.status]}
              </span>
              <span className="text-sm text-muted">
                {dateFormat.format(new Date(report.created_at))}
              </span>
            </div>
            <p className="text-sm break-words">{report.details ?? t.admin.reports.noDetails}</p>
            <form action={setReportStatus} className="flex flex-wrap gap-2">
              <input type="hidden" name="report_id" value={report.report_id} />
              {report.status === "open" ? (
                <>
                  <Button type="submit" name="status" value="resolved" variant="secondary">
                    {t.admin.reports.resolve}
                  </Button>
                  <Button type="submit" name="status" value="dismissed" variant="secondary">
                    {t.admin.reports.dismiss}
                  </Button>
                </>
              ) : (
                <Button type="submit" name="status" value="open" variant="secondary">
                  {t.admin.reports.reopen}
                </Button>
              )}
            </form>
          </li>
        ))}
      </ul>
    </article>
  );
}
