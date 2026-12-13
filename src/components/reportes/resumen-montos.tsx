import { numToString } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface MontoResumen {
  titulo: string;
  monto: number;
  color: string;
}

/** Tarjetas de totales de un reporte; `className` fija las columnas del grid. */
export function ResumenMontos({ items, className }: { items: MontoResumen[]; className: string }) {
  return (
    <div className={cn("grid gap-2", className)}>
      {items.map((r) => (
        <div key={r.titulo} className="bg-white dark:bg-card rounded-md p-2 ring-1 ring-border/50 shadow-sm">
          <div className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground">{r.titulo}</div>
          <div className={cn("text-[13px] sm:text-[15px] font-extrabold tabular-nums", r.color)}>
            {numToString(r.monto)}
          </div>
        </div>
      ))}
    </div>
  );
}
