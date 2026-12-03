import { Documento } from "@/types/database";
import { numToString, tiempoRelativo, extraerIniciales, sbsLeft } from "@/lib/format";
import { TipoDoc, esEgreso, NOMBRE_TIPO_DOC } from "@/lib/tipo-documento";
import { labelFormaVenta, t } from "@/lib/terminologia";
import Link from "next/link";
import { cn } from "@/lib/utils";

interface VentaListItemProps {
  venta: Documento;
}

const TONO = {
  gasto: "bg-destructive/10 text-destructive",
  favor: "bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-400",
  deuda: "bg-brand-surface text-brand-dark",
  // Con borde (sin relleno): ya pagados. El relleno de deuda marca lo pendiente.
  pagado: "border border-success/40 text-success",
  deudaPagada: "border border-brand/40 text-brand-dark",
  abono: "border border-sky-600/40 text-sky-700 dark:text-sky-400",
};

/** Etiqueta y color (avatar + badge) según el tipo de documento. */
function estiloDocumento(venta: Documento): { label: string; tono: string } {
  switch (venta.IdTipoDocumento) {
    case TipoDoc.GASTO:
      return { label: "Gasto", tono: TONO.gasto };
    case TipoDoc.SALDO_FAVOR: // captura
      return { label: "A favor", tono: TONO.favor };
    case TipoDoc.ABONO_FAVOR: // consumo (no cuenta)
      return { label: "Pago a favor", tono: TONO.favor };
    case TipoDoc.ABONO:
      return { label: NOMBRE_TIPO_DOC[TipoDoc.ABONO], tono: TONO.abono };
    default:
      // Crédito ya saldado con abonos: deja de ser deuda pendiente.
      if (venta.bCredito && Number(venta.Saldo) === 0) {
        return { label: t("ventaDeudaPagada"), tono: TONO.deudaPagada };
      }
      return {
        label: labelFormaVenta(venta.bCredito),
        tono: venta.bCredito ? TONO.deuda : TONO.pagado,
      };
  }
}

export function VentaListItem({ venta }: VentaListItemProps) {
  const isGasto = esEgreso(venta.IdTipoDocumento);
  const isPagoFavor = venta.IdTipoDocumento === TipoDoc.ABONO_FAVOR;
  const isCredito = venta.bCredito && !isGasto;
  const { label, tono } = estiloDocumento(venta);
  const nombre = venta.Cliente?.Nombre ?? venta.Concepto ?? venta.Descripcion ?? "Sin nombre";
  const concepto = venta.Concepto ?? venta.Descripcion ?? "";
  // Método de pago con el que se efectuó (venta/abono/gasto). En crédito el
  // método es "Deuda" → no se repite, el badge ya lo indica.
  const metodoPago = !isCredito ? venta.MetodoPago?.Nombre : null;

  // Amount color — la captura (tipo 4) y el abono sí son ingreso (verde); el
  // consumo (tipo 6) no cuenta: violeta.
  const amountColor = isGasto
    ? "text-destructive"
    : isPagoFavor
    ? "text-violet-700 dark:text-violet-400"
    : "text-success";

  return (
    <Link
      href={`/venta-detalle/${venta.id}`}
      className="flex items-center gap-3 py-3 px-1 hover:bg-accent/40 rounded-md transition-colors"
    >
      {/* Avatar */}
      <div
        className={cn(
          "h-9 w-9 rounded-full flex items-center justify-center shrink-0 text-xs font-semibold",
          tono
        )}
      >
        {extraerIniciales(nombre) || "?"}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="text-sm font-semibold truncate leading-tight">
          {sbsLeft(nombre, 50)}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-[11px] text-muted-foreground">
            {tiempoRelativo(venta.FechaEmision)}
          </span>
          {metodoPago && (
            <span className="text-[11px] text-muted-foreground">· {metodoPago}</span>
          )}
          {concepto && concepto !== nombre && (
            <span className="text-[11px] text-muted-foreground/60 truncate">
              {sbsLeft(concepto, 80)}
            </span>
          )}
        </div>
      </div>

      {/* Right: badge + amount */}
      <div className="flex flex-col items-end gap-1 shrink-0">
        <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded-sm", tono)}>
          {label}
        </span>
        <span className={cn("text-sm font-bold leading-none", amountColor)}>
          {numToString(isGasto ? -Math.abs(venta.Total) : venta.Total)}
        </span>
      </div>
    </Link>
  );
}
