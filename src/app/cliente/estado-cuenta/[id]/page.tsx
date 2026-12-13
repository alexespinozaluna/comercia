"use client";

import { use, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Cliente, Documento } from "@/types/database";
import { apiGet } from "@/lib/api-client";
import { useResource } from "@/hooks/use-resource";
import { numToString, fechaCortaHora } from "@/lib/format";
import { construirEstadoCuenta, SIN_METODO } from "@/lib/reportes";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";
import { ReceiptText } from "lucide-react";

/** Etiqueta y color del saldo: > 0 debe, < 0 a favor, 0 al día. */
function estadoSaldo(saldo: number) {
  if (saldo > 0) return { titulo: "Debe", color: "text-destructive" };
  if (saldo < 0) return { titulo: "A favor", color: "text-violet-600 dark:text-violet-400" };
  return { titulo: "Al día", color: "text-foreground" };
}

/** Estado de cuenta: ventas, pagos y saldo a favor del cliente con saldo acumulado. */
export default function EstadoCuentaPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const idCliente = parseInt(use(params).id);

  const { data, loading } = useResource(
    () =>
      Promise.all([
        apiGet<Cliente | null>(`/api/clientes/${idCliente}`),
        apiGet<Documento[]>(`/api/ventas?idCliente=${idCliente}`),
      ]),
    [idCliente],
  );
  const cliente = data?.[0];
  const cuenta = useMemo(() => construirEstadoCuenta(data?.[1] ?? []), [data]);

  if (loading) return <LoadingState variant="skeleton-list" count={6} />;

  const final = estadoSaldo(cuenta.saldo);
  const resumen = [
    { titulo: "Cargos", monto: cuenta.cargos, color: "text-destructive" },
    { titulo: "Pagos", monto: cuenta.abonos, color: "text-success" },
    { titulo: final.titulo, monto: Math.abs(cuenta.saldo), color: final.color },
  ];

  return (
    <div className="space-y-2 max-w-lg">
      <PageHeader
        title={cliente?.Nombre ?? "Cliente"}
        subtitle="Estado de cuenta"
        onBack={() => router.back()}
      />

      {cuenta.movimientos.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="Sin movimientos"
          description="Este cliente no tiene ventas ni pagos registrados."
        />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {resumen.map((r) => (
              <div key={r.titulo} className="bg-white dark:bg-card rounded-md p-2 ring-1 ring-border/50 shadow-sm">
                <div className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground">{r.titulo}</div>
                <div className={cn("text-[13px] sm:text-[15px] font-extrabold tabular-nums", r.color)}>
                  {numToString(r.monto)}
                </div>
              </div>
            ))}
          </div>

          <ul className="bg-white dark:bg-card rounded-md ring-1 ring-border/50 shadow-sm divide-y divide-border/60">
            {cuenta.movimientos.map((m) => {
              // Cargo y abono a la vez (contado / pago con saldo a favor): no mueve el saldo.
              const neutro = m.cargo > 0 && m.abono > 0;
              const saldo = estadoSaldo(m.saldo);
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
                      <div className={cn("text-[11px]", saldo.color)}>
                        {m.saldo === 0 ? saldo.titulo : `${saldo.titulo} ${numToString(Math.abs(m.saldo))}`}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
