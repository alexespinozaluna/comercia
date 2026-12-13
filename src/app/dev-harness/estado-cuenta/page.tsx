import { notFound } from "next/navigation";
import { EstadoCuentaPublicoVista } from "@/app/p/estado-cuenta/[token]/vista";

// Ruta solo de desarrollo: 404 en producción. Usada por el test E2E
// e2e/estado-cuenta.spec.ts, que mockea GET /api/estado-cuenta/publica/*.
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <EstadoCuentaPublicoVista token="e2e" />;
}
