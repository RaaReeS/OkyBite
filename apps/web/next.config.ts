import type { NextConfig } from "next";

/**
 * Cabeceras de seguridad para todas las páginas.
 * - Ninguna web puede mostrar OkyBite dentro de un marco (evita que engañen a
 *   un dueño para pulsar "Publicar" o "Borrar" sin saberlo: clickjacking).
 * - El navegador no adivina tipos de archivo (nosniff).
 * - A otras webs solo se envía el dominio de origen, nunca la ruta.
 * - Cámara, micrófono y pagos, desactivados. La ubicación solo para la propia
 *   web («Cerca de mí» en la búsqueda; el navegador siempre pide permiso). Tiene
 *   que ser en todas las páginas: al navegar dentro de la web, el navegador
 *   mantiene la política de la primera página cargada.
 * HSTS ya lo añade Vercel.
 */
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  cacheComponents: true,
  experimental: {
    // Importar la carta envía hasta 5 páginas (~750 KB cada una). Vercel corta a 4,5 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
  partialPrefetching: true,
  // PDF.js se carga tal cual en el servidor (texto de los PDF de las cartas).
  serverExternalPackages: ["pdfjs-dist"],
  // @okybite/core se consume como código TypeScript sin compilar.
  transpilePackages: ["@okybite/core"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
