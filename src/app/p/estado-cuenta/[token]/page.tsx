import type { Metadata } from "next";
import { getEstadoCuentaPublico } from "@/services/estado-cuenta-service";
import { saldoActual, textoSaldo } from "@/lib/reportes";
import { formatoDeNegocio } from "@/types/locale";
import { EstadoCuentaPublicoVista } from "./vista";

// Dinámica: depende del token.
export const dynamic = "force-dynamic";

/** Vista previa del link (WhatsApp y otras apps): cliente, saldo a hoy y negocio. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const data = await getEstadoCuentaPublico((await params).token).catch(() => null);
  if (!data) return {};

  const nombreNegocio = data.negocio?.Nombre ?? "Comercia";
  const title = `Estado de cuenta — ${data.cliente}`;
  const description = `${textoSaldo(saldoActual(data.docs), formatoDeNegocio(data.negocio))} · ${nombreNegocio}`;
  return { title, description, openGraph: { title, description, siteName: nombreNegocio } };
}

export default async function EstadoCuentaPublicoPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <EstadoCuentaPublicoVista token={(await params).token} />;
}
