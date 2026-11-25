import { buttonClasses } from "@/components/ui/button";
import { getMessages } from "@/i18n";

/** Descarga de todos los datos de la cuenta (RGPD, portabilidad). */
export function DataExportSection() {
  const t = getMessages();
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-card">
      <h2 className="text-lg font-semibold">{t.dataExport.title}</h2>
      <p className="text-sm text-muted">{t.dataExport.description}</p>
      <div>
        {/* Enlace normal (no <Link>): es una descarga, no una página. */}
        <a href="/mis-datos" download className={buttonClasses("secondary")}>
          {t.dataExport.download}
        </a>
      </div>
    </section>
  );
}
