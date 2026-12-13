import type { EstadoCuenta, ReporteMovimientos } from "@/lib/reportes";
import { SIN_METODO } from "@/lib/reportes";
import { fechaString, getDecimales, getLocale, numToString, parseDateOnly } from "@/lib/format";

/** Tabla exportable a Excel (CSV) y PDF. */
export interface TablaExport {
  columnas: string[];
  /** Filas en el orden de la pantalla; los montos se formatean con `monto`. */
  filas: (monto: (n: number) => string) => string[][];
  /** Índices de las columnas de montos (a la derecha en el PDF). */
  montos: number[];
}

const fecha = (f: string) => fechaString(parseDateOnly(f));
const metodo = (m: string) => (m === SIN_METODO ? "" : m);
const opcional = (n: number, monto: (n: number) => string) => (n ? monto(n) : "");

export function tablaMovimientos(reporte: ReporteMovimientos): TablaExport {
  return {
    columnas: ["Fecha", "Tipo", "Descripción", "Cliente", "Método", "Ingreso", "Salida", "Saldo"],
    filas: (monto) =>
      reporte.movimientos.map((m) => [
        fecha(m.fecha), m.tipo, m.descripcion, m.cliente ?? "", metodo(m.metodo),
        opcional(m.ingreso, monto), opcional(m.egreso, monto), monto(m.saldo),
      ]),
    montos: [5, 6, 7],
  };
}

/** Saldo con signo: positivo = debe, negativo = a favor. */
export function tablaEstadoCuenta(cuenta: EstadoCuenta): TablaExport {
  return {
    columnas: ["Fecha", "Tipo", "Descripción", "Método", "Cargo", "Abono", "Saldo"],
    filas: (monto) =>
      cuenta.movimientos.map((m) => [
        fecha(m.fecha), m.tipo, m.descripcion, metodo(m.metodo),
        opcional(m.cargo, monto), opcional(m.abono, monto), monto(m.saldo),
      ]),
    montos: [4, 5, 6],
  };
}

/**
 * CSV para Excel: BOM UTF-8 (tildes), separador `;` si el locale usa coma
 * decimal (Excel en español) y montos sin separador de miles para que Excel
 * los lea como número.
 */
export function tablaCsv(tabla: TablaExport, locale = getLocale(), decimales = getDecimales()): string {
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
  const lineas = [tabla.columnas, ...tabla.filas(monto)].map((f) => f.map(celda).join(sep));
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

export function exportarExcel(tabla: TablaExport, nombreArchivo: string): void {
  descargar(new Blob([tablaCsv(tabla)], { type: "text/csv;charset=utf-8" }), `${nombreArchivo}.csv`);
}

/** PDF con título, línea de resumen y tabla. jsPDF se carga solo al exportar (no pesa en el bundle de la página). */
export async function exportarPdf(
  tabla: TablaExport,
  nombreArchivo: string,
  titulo: string,
  resumen: string,
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const pdf = new jsPDF({ orientation: "landscape" });
  pdf.setFontSize(14);
  pdf.text(titulo, 14, 15);
  pdf.setFontSize(10);
  pdf.text(resumen, 14, 22);
  autoTable(pdf, {
    startY: 27,
    head: [tabla.columnas],
    body: tabla.filas((n) => numToString(n)),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [60, 60, 60] },
    columnStyles: Object.fromEntries(tabla.montos.map((i) => [i, { halign: "right" as const }])),
  });
  pdf.save(`${nombreArchivo}.pdf`);
}
