import { getMessages } from "@/i18n";
import { getCurrentUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const TEXT_HEADERS = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" };

/**
 * Descarga todos los datos de la cuenta (RGPD, art. 20). Solo los de quien tiene
 * la sesión: la función de la base de datos no admite parámetros y limita a 3
 * descargas al día.
 */
export async function GET() {
  const t = getMessages();
  if ((await getCurrentUser()) === null) {
    return new Response(t.dataExport.unauthorized, { status: 401, headers: TEXT_HEADERS });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("export_my_data");
  if (error?.code === "SB429") {
    return new Response(t.dataExport.tooMany, { status: 429, headers: TEXT_HEADERS });
  }
  if (error || data === null) {
    return new Response(t.dataExport.failed, { status: 500, headers: TEXT_HEADERS });
  }

  const today = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="safebite-datos-${today}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
