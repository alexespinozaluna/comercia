"use client";

import { useMemo, useState } from "react";
import { ReceiptText } from "lucide-react";
import type { Documento } from "@/types/database";
import { numToString, fechaCortaHora } from "@/lib/format";
import { rangoDe, type Periodo } from "@/lib/date-utils";
import {
  estadoCuentaPorSucursal,
  etiquetaSaldo,
  textoSaldo,
  SIN_METODO,
  type EstadoCuenta,
  type MovimientoCuenta,
} from "@/lib/reportes";
import { tablaEstadoCuenta } from "@/lib/exportar";
import { DateFilterBar } from "@/components/ventas/date-filter-bar";
import { BotonesExportar } from "@/components/reportes/botones-exportar";
import { ResumenMontos } from "@/components/reportes/resumen-montos";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";

/** Color del saldo: rojo debe, violeta a favor, neutro al día. */
function colorSaldo(saldo: number): string {
  if (saldo > 0) return "text-destructive";
  if (saldo < 0) return "text-violet-600 dark:text-violet-400";
  return "text-foreground";
}

interface EstadoCuentaViewProps {
  /** Todo el historial del cliente: el periodo se filtra aquí (saldo anterior sin otra consulta). */
  docs: Documento[];
  /** Sucursales del negocio (la primera es la principal); con más de una, se agrupa por sucursal. */
  sucursales: { id: number; Nombre: string | null }[];
  nombreCliente: string;
  /** Al tocar un movimiento; sin él las filas no son clicables (página pública). */
  onSelect?: (id: number) => void;
}

/** Estado de cuenta: filtro de fechas, exportación, resumen y movimientos con saldo acumulado. */
export function EstadoCuentaView({ docs, sucursales, nombreCliente, onSelect }: EstadoCuentaViewProps) {
  const [periodo, setPeriodo] = useState<Periodo>(() => rangoDe("Ano"));
  const { total: cuenta, sucursales: porSucursal } = useMemo(
    () => estadoCuentaPorSucursal(docs, periodo, sucursales),
    [docs, periodo, sucursales],
  );
  const agrupar = porSucursal.length > 1;

  return (
    <div className="space-y-2">
      <DateFilterBar value={periodo} onChange={setPeriodo} />

      <BotonesExportar
        tabla={tablaEstadoCuenta(agrupar ? porSucursal : [{ nombre: null, cuenta }])}
        periodo={periodo}
        prefijoArchivo={`estado_cuenta_${nombreCliente}`}
        titulo={`Estado de cuenta · ${nombreCliente}`}
        resumen={`Saldo anterior ${numToString(cuenta.saldoInicial)}   Cargos ${numToString(cuenta.cargos)}   Pagos ${numToString(cuenta.abonos)}   ${textoSaldo(cuenta.saldo)}`}
      />

      <ResumenMontos
        className="grid-cols-2 sm:grid-cols-4"
        items={[
          { titulo: "Saldo anterior", monto: cuenta.saldoInicial, color: colorSaldo(cuenta.saldoInicial) },
          { titulo: "Cargos", monto: cuenta.cargos, color: "text-destructive" },
          { titulo: "Pagos", monto: cuenta.abonos, color: "text-success" },
          { titulo: etiquetaSaldo(cuenta.saldo), monto: Math.abs(cuenta.saldo), color: colorSaldo(cuenta.saldo) },
        ]}
      />

      {agrupar ? (
        porSucursal.map((s) => (
          <section key={s.idNegocio} className="space-y-1.5 pt-2">
            <div className="flex items-baseline justify-between gap-2 px-1">
              <h2 className="text-sm font-bold truncate">{s.nombre ?? "Sucursal"}</h2>
              <span className={cn("text-xs font-semibold tabular-nums shrink-0", colorSaldo(s.cuenta.saldo))}>
                {textoSaldo(s.cuenta.saldo)}
              </span>
            </div>
            {s.cuenta.saldoInicial !== 0 && (
              <p className="px-1 text-[11px] text-muted-foreground">
                Saldo anterior: {textoSaldo(s.cuenta.saldoInicial)}
              </p>
            )}
            <ListaMovimientos cuenta={s.cuenta} onSelect={onSelect} />
          </section>
        ))
      ) : (
        <ListaMovimientos cuenta={cuenta} onSelect={onSelect} />
      )}
    </div>
  );
}

/** Movimientos de una cuenta (más reciente primero), o aviso si no hay en el periodo. */
function ListaMovimientos({ cuenta, onSelect }: { cuenta: EstadoCuenta; onSelect?: (id: number) => void }) {
  if (cuenta.movimientos.length === 0) {
    return <EmptyState icon={ReceiptText} title="Sin movimientos" description="No hay ventas ni pagos en el periodo." />;
  }
  return (
    <ul className="bg-white dark:bg-card rounded-md ring-1 ring-border/50 shadow-sm divide-y divide-border/60">
      {cuenta.movimientos.map((m) => (
        <li key={m.id}>
          {onSelect ? (
            <button
              type="button"
              onClick={() => onSelect(m.id)}
              className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-accent/50 transition-colors"
            >
              <FilaMovimiento m={m} />
            </button>
          ) : (
            <div className="flex items-center gap-2 px-3 py-2">
              <FilaMovimiento m={m} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function FilaMovimiento({ m }: { m: MovimientoCuenta }) {
  // Cargo y abono a la vez (contado / pago con saldo a favor): no mueve el saldo.
  const neutro = m.cargo > 0 && m.abono > 0;
  const detalle = [m.tipo, m.metodo !== SIN_METODO ? m.metodo : null].filter(Boolean).join(" · ");
  return (
    <>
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
    </>
  );
}
