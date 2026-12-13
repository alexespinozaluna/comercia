"use client";

import { useResource } from "@/hooks/use-resource";
import { useAppStore } from "@/stores/app-store";
import { extraerIniciales, fechaString } from "@/lib/format";
import { formatoDeNegocio } from "@/types/locale";
import type { EstadoCuentaPublico } from "@/services/estado-cuenta-service";
import { EstadoCuentaView } from "@/components/reportes/estado-cuenta";
import { CuentasTransferencia } from "@/components/shared/datos-transferencia-card";
import { LoadingState } from "@/components/shared/loading-state";
import { EmptyState } from "@/components/shared/empty-state";

/** Estado de cuenta compartido con el cliente por link (sin login). */
export function EstadoCuentaPublicoVista({ token }: { token: string }) {
  const { data, loading } = useResource(async () => {
    const res = await fetch(`/api/estado-cuenta/publica/${token}`, { cache: "no-store" });
    if (!res.ok) return null;
    const { data } = (await res.json()) as { data: EstadoCuentaPublico };
    // Montos y fechas con el formato del negocio dueño del link (antes de renderizar).
    // En el navegador (fetcher del efecto): nunca toca el estado de módulo del servidor.
    const fmt = formatoDeNegocio(data.negocio);
    if (fmt) useAppStore.getState().setFormato(fmt.locale, fmt.decimales, fmt.simbolo);
    return data;
  }, [token]);

  if (loading) {
    return (
      <div className="max-w-lg mx-auto p-4">
        <LoadingState variant="skeleton-list" count={6} />
      </div>
    );
  }
  if (!data) {
    return <EmptyState title="Link no válido" description="El link expiró o fue revocado." />;
  }

  return (
    <div className="max-w-lg mx-auto p-4 space-y-4">
      <div className="flex items-center gap-3 pb-3 border-b border-border">
        <div className="h-10 w-10 rounded-full bg-brand-surface flex items-center justify-center shrink-0">
          <span className="text-sm font-bold text-brand">{extraerIniciales(data.cliente)}</span>
        </div>
        <div className="min-w-0">
          <h1 className="text-base font-bold text-foreground truncate">{data.cliente}</h1>
          <p className="text-xs text-muted-foreground truncate">
            Estado de cuenta{data.negocio?.Nombre ? ` · ${data.negocio.Nombre}` : ""}
          </p>
        </div>
      </div>

      <EstadoCuentaView docs={data.docs} sucursales={data.sucursales} nombreCliente={data.cliente} />

      <CuentasTransferencia cuentas={data.cuentas} />

      <p className="text-center text-xs text-muted-foreground pb-4">
        Reporte generado el {fechaString(new Date())}
      </p>
    </div>
  );
}
