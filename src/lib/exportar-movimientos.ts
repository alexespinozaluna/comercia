import type { ReporteMovimientos } from "@/lib/reportes";
import { SIN_METODO } from "@/lib/reportes";
import { fechaString, getDecimales, getLocale, numToString, parseDateOnly } from "@/lib/format";

const COLUMNAS = ["Fecha", "Tipo", "Descripción", "Cliente", "Método", "Ingreso", "Salida", "Saldo"];

/** Filas del reporte de movimientos (mismo orden que la pantalla); los montos se formatean con `monto`. */
function filas(reporte: ReporteMovimientos, monto: (n: number) => string): string[][] {
  return reporte.movimientos.map((m) => [
    fechaString(parseDateOnly(m.fecha)),
    m.tipo,
    m.descripcion,
    m.cliente ?? "",
    m.metodo === SIN_METODO ? "" : m.metodo,
    m.ingreso ? monto(m.ingreso) : "",
    m.egreso ? monto(m.egreso) : "",
    monto(m.saldo),
  ]);
}

/**
 * CSV para Excel: BOM UTF-8 (tildes), separador `;` si el locale usa coma
 * decimal (Excel en español) y montos sin separador de miles para que Excel
 * los lea como número.
 */
export function movimientosCsv(reporte: ReporteMovimientos, locale = getLocale(), decimales = getDecimales()): string {
  const comaDecimal = (1.5).toLocaleString(locale).includes(",");
  const sep = comaDecimal ? ";" : ",";
  const monto = (n: number) =>
    n.toLocaleString(locale, {
      useGrouping: false,
      minimumFractionDigits: decimales,
      maximumFractionDigits: decimales,
    });
  const celda = (v: string) =>
    v.includes(sep) || /["\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const lineas = [COLUMNAS, ...filas(reporte, monto)].map((f) => f.map(celda).join(sep));
  return "﻿" + lineas.join("\r\n");
}

function descargar(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportarMovimientosExcel(reporte: ReporteMovimientos, nombreArchivo: string): void {
  descargar(new Blob([movimientosCsv(reporte)], { type: "text/csv;charset=utf-8" }), `${nombreArchivo}.csv`);
}

/** PDF con resumen + tabla. jsPDF se carga solo al exportar (no pesa en el bundle de la página). */
export async function exportarMovimientosPdf(
  reporte: ReporteMovimientos,
  nombreArchivo: string,
  periodo: string,
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const pdf = new jsPDF({ orientation: "landscape" });
  pdf.setFontSize(14);
  pdf.text(`Movimientos · ${periodo}`, 14, 15);
  pdf.setFontSize(10);
  pdf.text(
    `Ingresos ${numToString(reporte.ingresos)}   Salidas ${numToString(reporte.egresos)}   Saldo ${numToString(reporte.saldo)}`,
    14,
    22,
  );
  autoTable(pdf, {
    startY: 27,
    head: [COLUMNAS],
    body: filas(reporte, (n) => numToString(n)),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [60, 60, 60] },
    columnStyles: { 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" } },
  });
  pdf.save(`${nombreArchivo}.pdf`);
}
