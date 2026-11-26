"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Documento } from "@/types/database";
import { apiGet } from "@/lib/api-client";
import { useResource } from "@/hooks/use-resource";
import { numToString, fechaString, parseDateOnly, cantidadString, getLocale } from "@/lib/format";
import { labelFormaVenta } from "@/lib/terminologia";
import type { GrupoDuplicado } from "@/lib/ventas-duplicadas";
import { useAppStore } from "@/stores/app-store";
import { DateFilterBar } from "@/components/ventas/date-filter-bar";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { LoadingState } from "@/components/shared/loading-state";
import { EmptyState } from "@/components/shared/empty-state";

/** Fecha y hora en que se registró: ayuda a distinguir un doble guardado. */
const registrada = (iso: string) =>
  new Date(iso).toLocaleString(getLocale(), {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

function VentaCard({ venta }: { venta: Documento }) {
  const nota = venta.Concepto ?? venta.Descripcion;

  return (
    <div className="flex flex-col rounded-md ring-1 ring-border/60 overflow-hidden">
      <Link
        href={`/venta-detalle/${venta.id}`}
        className="flex items-center justify-between gap-2 px-3 py-2 bg-muted/40 hover:bg-accent/60 transition-colors"
      >
        <span className="text-sm font-bold">Venta #{venta.id}</span>
        <span className="flex items-center gap-1.5">
          <StatusBadge variant={venta.bCredito ? "info" : "success"}>
            {labelFormaVenta(venta.bCredito).toUpperCase()}
          </StatusBadge>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </span>
      </Link>

      <div className="px-3 py-2 space-y-0.5 text-xs text-muted-foreground">
        <p>
          Registrada: {registrada(venta.FechaCreacion)}
          {venta.UsuarioCreacion && ` · ${venta.UsuarioCreacion.Nombre}`}
        </p>
        {venta.MetodoPago && <p>Método de pago: {venta.MetodoPago.Nombre}</p>}
        {venta.DireccionEntrega && <p>Dirección: {venta.DireccionEntrega}</p>}
        {nota && <p className="break-words">{nota}</p>}
        {venta.bCredito && (
          <p>
            Abonado: {numToString(venta.TotalAbono)} · Saldo: {numToString(venta.Saldo)}
          </p>
        )}
      </div>

      <div className="divide-y divide-border/60 border-t border-border/60">
        {venta.DocumentoItem?.length ? (
          venta.DocumentoItem.map((item) => (
            <div key={item.id} className="flex items-start justify-between gap-2 px-3 py-1.5">
              <div className="min-w-0">
                <p className="text-sm break-words">{item.Descripcion}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {cantidadString(item.Cantidad)} × {numToString(item.PrecioVenta)}
                </p>
              </div>
              <span className="text-sm font-medium tabular-nums shrink-0">
                {numToString(item.Total)}
              </span>
            </div>
          ))
        ) : (
          <p className="px-3 py-2 text-xs text-muted-foreground">Sin detalle de productos.</p>
        )}
      </div>

      {venta.Descuento > 0 && (
        <p className="px-3 py-1.5 text-xs text-success text-right border-t border-border/60">
          Descuento: −{numToString(venta.Descuento)}
        </p>
      )}
    </div>
  );
}

export default function VentasDuplicadasPage() {
  const router = useRouter();
  const periodo = useAppStore((s) => s.periodoDuplicadas);
  const setPeriodo = useAppStore((s) => s.setPeriodoDuplicadas);
  const refreshCounter = useAppStore((s) => s.refreshCounter);

  const { data, loading, error } = useResource(
    () =>
      apiGet<GrupoDuplicado[]>(
        `/api/ventas/duplicadas?fechaIni=${periodo.fechaInicio}&fechaFin=${periodo.fechaFin}`,
      ),
    [periodo.fechaInicio, periodo.fechaFin, refreshCounter],
  );
  const grupos = data ?? [];
  const totalVentas = grupos.reduce((n, g) => n + g.ventas.length, 0);

  return (
    <div className="space-y-3 mx-auto w-full max-w-lg lg:max-w-5xl">
      <PageHeader
        title="Ventas duplicadas"
        subtitle="Mismo cliente, dirección, fecha y total"
        onBack={() => router.back()}
      />

      <DateFilterBar value={periodo} onChange={setPeriodo} />

      {loading ? (
        <LoadingState variant="skeleton-list" count={4} />
      ) : error ? (
        <EmptyState title="No se pudo cargar" description={error.message} />
      ) : grupos.length === 0 ? (
        <EmptyState
          title="Sin duplicados"
          description="No hay ventas repetidas en el rango seleccionado."
        />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {grupos.length} {grupos.length === 1 ? "coincidencia" : "coincidencias"} ·{" "}
            {totalVentas} ventas
          </p>
          {grupos.map(({ clave, ventas }) => (
            <section
              key={clave}
              className="rounded-lg ring-1 ring-border/50 bg-white dark:bg-card p-3 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold truncate">
                    {ventas[0].Cliente?.Nombre ?? `Cliente #${ventas[0].IdCliente}`}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {fechaString(parseDateOnly(ventas[0].FechaEmision))} · {ventas.length} ventas
                  </p>
                </div>
                <span className="text-sm font-bold tabular-nums shrink-0">
                  {numToString(ventas[0].Total)} c/u
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 items-start">
                {ventas.map((v) => (
                  <VentaCard key={v.id} venta={v} />
                ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
