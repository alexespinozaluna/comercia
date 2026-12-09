"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Documento } from "@/types/database";
import { apiGet } from "@/lib/api-client";
import { useResource } from "@/hooks/use-resource";
import { rangoDe, type Periodo } from "@/lib/date-utils";
import { agruparPorTipoDocumento, agruparIngresosPorUsuario, construirCartola } from "@/lib/reportes";
import { useAppStore } from "@/stores/app-store";
import { DateFilterBar } from "@/components/ventas/date-filter-bar";
import { CollapsibleReportCard } from "@/components/reportes/collapsible-report-card";
import { TotalesIngresosCards } from "@/components/reportes/totales-ingresos";
import { CartolaView } from "@/components/reportes/cartola";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";

type Vista = "tipo" | "usuario" | "cartola";

export default function ReporteIngresosPage() {
  const router = useRouter();
  const refreshCounter = useAppStore((s) => s.refreshCounter);
  const [periodo, setPeriodo] = useState<Periodo>(() => rangoDe("Dia"));
  const [vista, setVista] = useState<Vista>("tipo");

  const { data, loading } = useResource(
    () => apiGet<Documento[]>(`/api/ventas?fechaIni=${periodo.fechaInicio}&fechaFin=${periodo.fechaFin}`),
    [periodo.fechaInicio, periodo.fechaFin, refreshCounter],
  );
  // Misma carga de datos; solo cambia la agrupación según la vista elegida.
  const porTipo = useMemo(() => agruparPorTipoDocumento(data ?? []), [data]);
  const porUsuario = useMemo(() => agruparIngresosPorUsuario(data ?? []), [data]);
  // Saldo antes del periodo: solo se pide en la vista Cartola.
  const { data: saldoInicial, loading: loadingSaldo, error: errorSaldo } = useResource(
    () =>
      vista === "cartola"
        ? apiGet<number>(`/api/ventas/saldo-inicial?fecha=${periodo.fechaInicio}`)
        : Promise.resolve(0),
    [vista, periodo.fechaInicio, refreshCounter],
  );
  const cartola = useMemo(
    () => construirCartola(data ?? [], saldoInicial ?? 0),
    [data, saldoInicial],
  );

  const totales = vista === "tipo" ? porTipo.totales : porUsuario.totales;
  // La cartola nunca está vacía: siempre muestra saldo inicial y final.
  const vacio =
    (vista === "tipo" && porTipo.grupos.length === 0) ||
    (vista === "usuario" && porUsuario.grupos.length === 0);

  return (
    <div className="space-y-3 mx-auto w-full max-w-lg lg:max-w-5xl">
      <PageHeader title="Reporte de ingresos" onBack={() => router.back()} />

      <DateFilterBar value={periodo} onChange={setPeriodo} />

      {/* Toggle de vista: por tipo / por usuario / cartola */}
      <div className="flex gap-1 rounded-lg bg-muted/60 p-1 sm:max-w-sm">
        {([
          ["tipo", "Por tipo"],
          ["usuario", "Por usuario"],
          ["cartola", "Cartola"],
        ] as const).map(([v, label]) => (
          <button
            key={v}
            type="button"
            onClick={() => setVista(v)}
            aria-pressed={vista === v}
            className={cn(
              "flex-1 h-9 rounded-md text-sm font-medium transition-colors",
              vista === v
                ? "bg-white dark:bg-card shadow-sm text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {loading || (vista === "cartola" && loadingSaldo) ? (
        <LoadingState variant="skeleton-detail" count={4} />
      ) : vacio ? (
        <EmptyState
          title="Sin movimientos"
          description="No hay ventas ni abonos en el rango seleccionado."
        />
      ) : vista === "cartola" ? (
        <CartolaView cartola={cartola} saldoInicialError={!!errorSaldo} />
      ) : (
        <>
          {/* Gastos se muestra siempre (ambas vistas). */}
          <TotalesIngresosCards totales={totales} showGastos />
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {vista === "tipo"
              ? porTipo.grupos.map((g) => (
                  <CollapsibleReportCard
                    key={g.idTipo}
                    title={g.tipo}
                    count={g.count}
                    amount={g.total}
                    nodes={g.metodos.map((m) => ({ label: m.metodo, count: m.count, total: m.total }))}
                  />
                ))
              : porUsuario.grupos.map((g) => (
                  <CollapsibleReportCard
                    key={g.idUsuario ?? "sin-usuario"}
                    title={g.usuario}
                    count={g.count}
                    amount={g.balance}
                    nodes={g.tipos.map((t) => ({
                      label: t.tipo,
                      count: t.count,
                      total: t.total,
                      children: t.metodos.map((m) => ({ label: m.metodo, count: m.count, total: m.total })),
                    }))}
                  />
                ))}
          </div>
        </>
      )}
    </div>
  );
}
