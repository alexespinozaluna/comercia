"use client";

import { use, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Cliente, Documento } from "@/types/database";
import { apiGet } from "@/lib/api-client";
import { useResource } from "@/hooks/use-resource";
import { numToString, fechaCortaHora } from "@/lib/format";
import { rangoDe, etiquetaPeriodo, type Periodo } from "@/lib/date-utils";
import { construirEstadoCuenta, etiquetaSaldo, SIN_METODO } from "@/lib/reportes";
import { tablaEstadoCuenta } from "@/lib/exportar";
import { DateFilterBar } from "@/components/ventas/date-filter-bar";
import { BotonesExportar } from "@/components/reportes/botones-exportar";
import { ResumenMontos } from "@/components/reportes/resumen-montos";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";
import { ReceiptText } from "lucide-react";

/** Color del saldo: rojo debe, violeta a favor, neutro al día. */
function colorSaldo(saldo: number): string {
  if (saldo > 0) return "text-destructive";
  if (saldo < 0) return "text-violet-600 dark:text-violet-400";
  return "text-foreground";
}

/** "Debe 1.000", "A favor 200" o "Al día". */
function textoSaldo(saldo: number): string {
  return saldo === 0 ? etiquetaSaldo(0) : `${etiquetaSaldo(saldo)} ${numToString(Math.abs(saldo))}`;
}

/**
 * Estado de cuenta: ventas, pagos y saldo a favor del cliente con saldo acumulado.
 * Se carga todo el historial una vez; el periodo se filtra en memoria para
 * calcular el saldo anterior sin otra consulta.
 */
export default function EstadoCuentaPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const idCliente = parseInt(use(params).id);
  const [periodo, setPeriodo] = useState<Periodo>(() => rangoDe("Ano"));

  const { data, loading } = useResource(
    () =>
      Promise.all([
        apiGet<Cliente | null>(`/api/clientes/${idCliente}`),
        apiGet<Documento[]>(`/api/ventas?idCliente=${idCliente}`),
      ]),
    [idCliente],
  );
  const nombre = data?.[0]?.Nombre ?? "Cliente";
  const cuenta = useMemo(() => construirEstadoCuenta(data?.[1] ?? [], periodo), [data, periodo]);

  const resumen = [
    { titulo: "Saldo anterior", monto: cuenta.saldoInicial, color: colorSaldo(cuenta.saldoInicial) },
    { titulo: "Cargos", monto: cuenta.cargos, color: "text-destructive" },
    { titulo: "Pagos", monto: cuenta.abonos, color: "text-success" },
    { titulo: etiquetaSaldo(cuenta.saldo), monto: Math.abs(cuenta.saldo), color: colorSaldo(cuenta.saldo) },
  ];

  return (
    <div className="space-y-2 max-w-lg">
      <PageHeader title={nombre} subtitle="Estado de cuenta" onBack={() => router.back()} />

      <DateFilterBar value={periodo} onChange={setPeriodo} />

      {loading ? (
        <LoadingState variant="skeleton-list" count={6} />
      ) : (
        <>
          <BotonesExportar
            tabla={tablaEstadoCuenta(cuenta)}
            nombreArchivo={`estado_cuenta_${nombre}_${periodo.fechaInicio}_${periodo.fechaFin}`}
            titulo={`Estado de cuenta · ${nombre} · ${etiquetaPeriodo(periodo)}`}
            resumen={`Saldo anterior ${numToString(cuenta.saldoInicial)}   Cargos ${numToString(cuenta.cargos)}   Pagos ${numToString(cuenta.abonos)}   ${textoSaldo(cuenta.saldo)}`}
          />

          <ResumenMontos className="grid-cols-2 sm:grid-cols-4" items={resumen} />

          {cuenta.movimientos.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title="Sin movimientos"
              description="El cliente no tiene ventas ni pagos en el periodo."
            />
          ) : (
            <ul className="bg-white dark:bg-card rounded-md ring-1 ring-border/50 shadow-sm divide-y divide-border/60">
              {cuenta.movimientos.map((m) => {
                // Cargo y abono a la vez (contado / pago con saldo a favor): no mueve el saldo.
                const neutro = m.cargo > 0 && m.abono > 0;
                const detalle = [m.tipo, m.metodo !== SIN_METODO ? m.metodo : null].filter(Boolean).join(" · ");
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => router.push(`/venta-detalle/${m.id}`)}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-accent/50 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate">{m.descripcion || `${m.tipo} #${m.id}`}</div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          {fechaCortaHora(m.fecha, m.fechaCreacion)} · {detalle}
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div
                          className={cn(
                            "text-sm font-semibold",
                            neutro ? "text-muted-foreground" : m.cargo > 0 ? "text-destructive" : "text-success",
                          )}
                        >
                          {neutro ? "" : m.cargo > 0 ? "+" : "−"}
                          {numToString(m.cargo || m.abono)}
                        </div>
                        <div className={cn("text-[11px]", colorSaldo(m.saldo))}>{textoSaldo(m.saldo)}</div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
