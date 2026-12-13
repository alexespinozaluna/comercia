import {
  addDays,
  addMonths,
  addWeeks,
  addYears,
  endOfMonth,
  endOfWeek,
  endOfYear,
  format,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subDays,
} from "date-fns";
import { es } from "date-fns/locale";
import { fechaString, parseDateOnly, toInputDate } from "@/lib/format";

export const TIPOS_PERIODO = [
  { key: "Dia", label: "Día" },
  { key: "Semana", label: "Semana" },
  { key: "Mes", label: "Mes" },
  { key: "Ano", label: "Año" },
  { key: "Rango", label: "Rango" },
] as const;

export type TipoPeriodo = (typeof TIPOS_PERIODO)[number]["key"];
/** Periodos de calendario: sus límites se derivan de una sola fecha. */
export type TipoCalendario = Exclude<TipoPeriodo, "Rango">;

/** Periodo consultado. Fechas locales `yyyy-MM-dd`, ambas inclusive. */
export interface Periodo {
  tipo: TipoPeriodo;
  fechaInicio: string;
  fechaFin: string;
}

const SEMANA = { weekStartsOn: 0 } as const; // Domingo

const CALENDARIO: Record<
  TipoCalendario,
  { inicio: (d: Date) => Date; fin: (d: Date) => Date; sumar: (d: Date, n: number) => Date }
> = {
  Dia: { inicio: (d) => d, fin: (d) => d, sumar: addDays },
  Semana: {
    inicio: (d) => startOfWeek(d, SEMANA),
    fin: (d) => endOfWeek(d, SEMANA),
    sumar: addWeeks,
  },
  Mes: { inicio: startOfMonth, fin: endOfMonth, sumar: addMonths },
  Ano: { inicio: startOfYear, fin: endOfYear, sumar: addYears },
};

/** Periodo del tipo indicado que contiene la fecha. */
export function rangoDe(tipo: TipoCalendario, fecha: Date = new Date()): Periodo {
  const { inicio, fin } = CALENDARIO[tipo];
  return { tipo, fechaInicio: toInputDate(inicio(fecha)), fechaFin: toInputDate(fin(fecha)) };
}

/** Periodo anterior (delta < 0) o siguiente (delta > 0) del mismo tipo. */
export function moverPeriodo(tipo: TipoCalendario, fechaInicio: string, delta: number): Periodo {
  return rangoDe(tipo, CALENDARIO[tipo].sumar(parseDateOnly(fechaInicio), delta));
}

/** Los 12 meses (enero a diciembre) de un año. */
export function mesesDelAnio(anio: number): (Periodo & { etiqueta: string })[] {
  return Array.from({ length: 12 }, (_, i) => {
    const mes = new Date(anio, i, 1);
    return { ...rangoDe("Mes", mes), etiqueta: capitalizar(format(mes, "MMM", { locale: es })) };
  });
}

/** Texto legible del periodo. Se deriva de las fechas, nunca de una posición. */
export function etiquetaPeriodo(periodo: Periodo, hoy: Date = new Date()): string {
  const { tipo, fechaInicio, fechaFin } = periodo;
  const inicio = parseDateOnly(fechaInicio);
  const texto = (d: Date, patron: string) => format(d, patron, { locale: es });

  switch (tipo) {
    case "Dia":
      if (fechaInicio === toInputDate(hoy)) return "Hoy";
      if (fechaInicio === toInputDate(subDays(hoy, 1))) return "Ayer";
      return texto(inicio, "d MMM yyyy");
    case "Mes":
      return capitalizar(texto(inicio, "MMMM yyyy"));
    case "Ano":
      return texto(inicio, "yyyy");
    default: {
      // Semana y Rango: el año solo se omite si ambos extremos son del actual.
      const fin = parseDateOnly(fechaFin);
      const anioActual = hoy.getFullYear();
      const patron =
        inicio.getFullYear() === anioActual && fin.getFullYear() === anioActual
          ? "d MMM"
          : "d MMM yyyy";
      return `${texto(inicio, patron)} – ${texto(fin, patron)}`;
    }
  }
}

/** "Desde 01/12/26 hasta 31/12/26": fechas exactas del periodo (encabezado de reportes exportados). */
export function textoDesdeHasta(periodo: Periodo): string {
  const f = (s: string) => fechaString(parseDateOnly(s));
  return `Desde ${f(periodo.fechaInicio)} hasta ${f(periodo.fechaFin)}`;
}

function capitalizar(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Día siguiente de una fecha "YYYY-MM-DD". Para filtrar "hasta" inclusivo una
 * columna con hora: `.lt(col, diaSiguiente(fechaFin))` incluye todo el día fin
 * (`.lte(col, fechaFin)` lo cortaría a medianoche). */
export function diaSiguiente(fecha: string): string {
  return toInputDate(addDays(parseDateOnly(fecha), 1));
}
