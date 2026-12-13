import type { CuentaSucursal, ReporteMovimientos } from "@/lib/reportes";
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

/**
 * Saldo con signo: positivo = debe, negativo = a favor. Con más de una
 * sucursal agrega la columna "Sucursal" y cada sucursal lleva su propio saldo.
 */
export function tablaEstadoCuenta(sucursales: Pick<CuentaSucursal, "nombre" | "cuenta">[]): TablaExport {
  const conSucursal = sucursales.length > 1;
  const desde = conSucursal ? 1 : 0;
  return {
    columnas: [...(conSucursal ? ["Sucursal"] : []), "Fecha", "Tipo", "Descripción", "Método", "Cargo", "Abono", "Saldo"],
    filas: (monto) =>
      sucursales.flatMap(({ nombre, cuenta }) =>
        cuenta.movimientos.map((m) => [
          ...(conSucursal ? [nombre ?? "Sucursal"] : []),
          fecha(m.fecha), m.tipo, m.descripcion, metodo(m.metodo),
          opcional(m.cargo, monto), opcional(m.abono, monto), monto(m.saldo),
        ]),
      ),
    montos: [4, 5, 6].map((i) => i + desde),
  };
}

/**
 * CSV para Excel: BOM UTF-8 (tildes), separador `;` si el locale usa coma
 * decimal (Excel en español) y montos sin separador de miles para que Excel
 * los lea como número.
 */
export function tablaCsv(
  tabla: TablaExport,
  encabezado: string[] = [],
  locale = getLocale(),
  decimales = getDecimales(),
): string {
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
  // Encabezado (título, periodo, resumen) una línea por fila y una en blanco antes de la tabla.
  const previas = encabezado.length ? [...encabezado.map((l) => [l]), []] : [];
  const lineas = [...previas, tabla.columnas, ...tabla.filas(monto)].map((f) => f.map(celda).join(sep));
  return "﻿" + lineas.join("\r\n");
}

/** Nombre de archivo válido en cualquier sistema: sin / \\ : * ? " < > | ni espacios. */
export function nombreArchivoSeguro(nombre: string): string {
  return nombre.trim().replace(/[\\/:*?"<>|\s]+/g, "_");
}

function descargar(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreArchivoSeguro(nombre);
  a.click();
  URL.revokeObjectURL(url);
}

export function exportarExcel(tabla: TablaExport, nombreArchivo: string, encabezado: string[]): void {
  descargar(new Blob([tablaCsv(tabla, encabezado)], { type: "text/csv;charset=utf-8" }), `${nombreArchivo}.csv`);
}

/** PDF con encabezado (1.ª línea como título) y tabla. jsPDF se carga solo al exportar (no pesa en el bundle de la página). */
export async function exportarPdf(
  tabla: TablaExport,
  nombreArchivo: string,
  encabezado: string[],
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const pdf = new jsPDF({ orientation: "landscape" });
  let y = 15;
  encabezado.forEach((linea, i) => {
    pdf.setFontSize(i === 0 ? 14 : 10);
    pdf.text(linea, 14, y);
    y += i === 0 ? 7 : 5;
  });
  autoTable(pdf, {
    startY: y,
    head: [tabla.columnas],
    body: tabla.filas((n) => numToString(n)),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [60, 60, 60] },
    columnStyles: Object.fromEntries(tabla.montos.map((i) => [i, { halign: "right" as const }])),
  });
  pdf.save(nombreArchivoSeguro(`${nombreArchivo}.pdf`));
}
