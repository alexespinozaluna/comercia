"use client";

import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, FileSpreadsheet, FileText } from "lucide-react";
import { numToString, fechaCortaHora } from "@/lib/format";
import { type ReporteMovimientos, SIN_METODO } from "@/lib/reportes";
import { etiquetaPeriodo, type Periodo } from "@/lib/date-utils";
import { exportarMovimientosExcel, exportarMovimientosPdf } from "@/lib/exportar-movimientos";
import { toastError } from "@/lib/toast-error";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const RESUMEN = [
  { key: "ingresos", title: "Ingresos", color: "text-success" },
  { key: "egresos", title: "Salidas", color: "text-destructive" },
  // Neutro: el naranjo de marca se confundía con el rojo de Salidas.
  { key: "saldo", title: "Saldo final", color: "text-foreground" },
] as const;

interface MovimientosViewProps {
  reporte: ReporteMovimientos;
  periodo: Periodo;
}

/** Movimientos del periodo: resumen, exportación y movimientos (más reciente primero) con saldo acumulado. */
export function MovimientosView({ reporte, periodo }: MovimientosViewProps) {
  const router = useRouter();
  const nombreArchivo = `movimientos_${periodo.fechaInicio}_${periodo.fechaFin}`;

  return (
    <div className="space-y-2">
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => exportarMovimientosExcel(reporte, nombreArchivo)}>
          <FileSpreadsheet className="h-4 w-4" />
          Excel
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            exportarMovimientosPdf(reporte, nombreArchivo, etiquetaPeriodo(periodo)).catch((e) =>
              toastError(e, "No se pudo generar el PDF"),
            )
          }
        >
          <FileText className="h-4 w-4" />
          PDF
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {RESUMEN.map(({ key, title, color }) => (
          <div key={key} className="bg-white dark:bg-card rounded-md p-2 ring-1 ring-border/50 shadow-sm">
            <div className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground">{title}</div>
            <div className={cn("text-[13px] sm:text-[15px] font-extrabold tabular-nums", color)}>
              {numToString(reporte[key])}
            </div>
          </div>
        ))}
      </div>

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
