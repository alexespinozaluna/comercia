"use client";

import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { numToString, fechaCortaHora } from "@/lib/format";
import { type ReporteMovimientos, SIN_METODO } from "@/lib/reportes";
import { etiquetaPeriodo, type Periodo } from "@/lib/date-utils";
import { tablaMovimientos } from "@/lib/exportar";
import { BotonesExportar } from "@/components/reportes/botones-exportar";
import { ResumenMontos } from "@/components/reportes/resumen-montos";
import { cn } from "@/lib/utils";

interface MovimientosViewProps {
  reporte: ReporteMovimientos;
  periodo: Periodo;
}

/** Movimientos del periodo: resumen, exportación y movimientos (más reciente primero) con saldo acumulado. */
export function MovimientosView({ reporte, periodo }: MovimientosViewProps) {
  const router = useRouter();

  return (
    <div className="space-y-2">
      <BotonesExportar
        tabla={tablaMovimientos(reporte)}
        nombreArchivo={`movimientos_${periodo.fechaInicio}_${periodo.fechaFin}`}
        titulo={`Movimientos · ${etiquetaPeriodo(periodo)}`}
        resumen={`Ingresos ${numToString(reporte.ingresos)}   Salidas ${numToString(reporte.egresos)}   Saldo ${numToString(reporte.saldo)}`}
      />

      <ResumenMontos
        className="grid-cols-3"
        items={[
          { titulo: "Ingresos", monto: reporte.ingresos, color: "text-success" },
          { titulo: "Salidas", monto: reporte.egresos, color: "text-destructive" },
          // Neutro: el naranjo de marca se confundía con el rojo de Salidas.
          { titulo: "Saldo final", monto: reporte.saldo, color: "text-foreground" },
        ]}
      />

      <ul className="bg-white dark:bg-card rounded-md ring-1 ring-border/50 shadow-sm divide-y divide-border/60">
        {reporte.movimientos.map((m) => {
          const entra = m.egreso === 0;
          const Icon = entra ? ArrowDownLeft : ArrowUpRight;
          const detalle = [m.tipo, m.metodo !== SIN_METODO ? m.metodo : null, m.cliente]
            .filter(Boolean)
            .join(" · ");
          return (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => router.push(`/venta-detalle/${m.id}`)}
                className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-accent/50 transition-colors"
              >
                <div
                  className={cn(
                    "h-7 w-7 rounded-full flex items-center justify-center shrink-0",
                    entra ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive",
                  )}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{m.descripcion || `${m.tipo} #${m.id}`}</div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    {fechaCortaHora(m.fecha, m.fechaCreacion)} · {detalle}
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className={cn("text-sm font-semibold", entra ? "text-success" : "text-destructive")}>
                    {entra ? "+" : "−"}
                    {numToString(entra ? m.ingreso : m.egreso)}
                  </div>
                  <div className="text-[11px] text-muted-foreground">{numToString(m.saldo)}</div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
