"use client";

import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { numToString, fechaCortaHora } from "@/lib/format";
import { type Cartola, SIN_METODO } from "@/lib/reportes";
import { cn } from "@/lib/utils";

const RESUMEN = [
  { key: "saldoInicial", title: "Saldo inicial", color: "text-foreground" },
  { key: "ingresos", title: "Ingresos", color: "text-success" },
  { key: "egresos", title: "Salidas", color: "text-destructive" },
  { key: "saldo", title: "Saldo final", color: "text-brand-dark" },
] as const;

interface CartolaViewProps {
  cartola: Cartola;
  /** No se pudo calcular el saldo inicial: los saldos parten en 0. */
  saldoInicialError?: boolean;
}

/**
 * Cartola del periodo: resumen + movimientos del más reciente al más antiguo,
 * cada uno con el saldo acumulado; al final, la fila del saldo inicial.
 */
export function CartolaView({ cartola, saldoInicialError = false }: CartolaViewProps) {
  const router = useRouter();

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {RESUMEN.map(({ key, title, color }) => (
          <div key={key} className="bg-white dark:bg-card rounded-md p-2 ring-1 ring-border/50 shadow-sm">
            <div className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground">{title}</div>
            <div className={cn("text-[13px] sm:text-[15px] font-extrabold tabular-nums", color)}>
              {key === "saldoInicial" && saldoInicialError ? "—" : numToString(cartola[key])}
            </div>
          </div>
        ))}
      </div>

      {saldoInicialError && (
        <p className="text-xs text-destructive">
          No se pudo calcular el saldo inicial; los saldos parten en 0.
        </p>
      )}

      <ul className="bg-white dark:bg-card rounded-md ring-1 ring-border/50 shadow-sm divide-y divide-border/60">
        {cartola.movimientos.map((m) => {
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
        <li className="flex items-center justify-between px-3 py-2 text-sm text-muted-foreground">
          <span>
            Saldo inicial
            {cartola.movimientos.length === 0 && " · sin movimientos en el periodo"}
          </span>
          <span className="tabular-nums font-medium">
            {saldoInicialError ? "—" : numToString(cartola.saldoInicial)}
          </span>
        </li>
      </ul>
    </div>
  );
}
