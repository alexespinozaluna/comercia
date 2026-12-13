import { Documento } from "@/types/database";
import { numToString, type FormatoNegocio } from "@/lib/format";
import {
  TipoDoc,
  esEgreso,
  esIngreso,
  afectaCaja,
  generaDeuda,
  esAbono,
  signoTipoDoc,
  NOMBRE_TIPO_DOC,
} from "@/lib/tipo-documento";

/** Totales generales del rango, estilo "lista Venta" de la home. */
export interface TotalesIngresos {
  /** Efectivo + abonos − gastos. */
  balance: number;
  /** Total de ventas (tipo 1): crédito + contado. */
  ventas: number;
  /** Ingresos en efectivo: ventas de contado (no crédito). Excluye saldo a favor. */
  efectivo: number;
  /** Total de abonos (tipo 2). */
  abono: number;
  /** Total de gastos (tipo 3). */
  gastos: number;
}

export const SIN_METODO = "NINGUNO";
export const SIN_USUARIO = "Sin usuario";

function totalesVacios(): TotalesIngresos {
  return { balance: 0, ventas: 0, efectivo: 0, abono: 0, gastos: 0 };
}

/**
 * Acumula un documento en los totales globales del reporte — mismo criterio en
 * todas las vistas: efectivo = ventas de contado; abono = tipo 2; gastos =
 * egresos; ventas = tipo 1. El saldo a favor (tipo 4) se EXCLUYE (no es venta
 * ni ingreso del reporte). Clasifica por flags de tipo-documento, no por texto.
 */
function acumularTotales(t: TotalesIngresos, d: Documento): void {
  if (esEgreso(d.IdTipoDocumento)) {
    t.gastos += d.Total;
  } else if (d.IdTipoDocumento === TipoDoc.VENTA) {
    t.ventas += d.Total;
    if (!d.bCredito) t.efectivo += d.Total;
  } else if (d.IdTipoDocumento === TipoDoc.ABONO) {
    t.abono += d.Total;
  }
}

function finalizarBalance(t: TotalesIngresos): void {
  t.balance = t.efectivo + t.abono - t.gastos;
}

// =====================================================================
// Agrupación TipoDocumento → método (base de "Por tipo" y del desglose
// anidado de "Por usuario")
// =====================================================================

/** Grupo de método dentro de un TipoDocumento (nivel hoja). */
export interface GrupoMetodoDeTipo {
  metodo: string;
  count: number;
  total: number;
}

/** Grupo por TipoDocumento con desglose por método. */
export interface GrupoTipoDoc {
  idTipo: number;
  tipo: string;
  count: number;
  total: number;
  metodos: GrupoMetodoDeTipo[];
}

export interface ReporteTipoDoc {
  grupos: GrupoTipoDoc[];
  totales: TotalesIngresos;
}

/**
 * Tipos que se listan (con movimiento de caja/anticipo). El array define el
 * orden de presentación. Ajuste (5) ya lo filtra getVentas; Abono con saldo a
 * favor (6) no es ingreso → fuera.
 */
const TIPOS_REPORTE: number[] = [
  TipoDoc.VENTA,
  TipoDoc.ABONO,
  TipoDoc.GASTO,
  TipoDoc.SALDO_FAVOR,
];

/**
 * Agrupa una lista de documentos por TipoDocumento y, dentro, por método de
 * pago. Nivel 1 en orden fijo (Venta, Abono, Gasto, Saldo a favor); nivel 2
 * (métodos) por total desc, "NINGUNO" al final. Las ventas a crédito caen bajo
 * su método "Deuda". Reutilizado por "Por tipo" (global) y por el desglose de
 * cada usuario en "Por usuario".
 */
function construirTipos(docs: Documento[]): GrupoTipoDoc[] {
  const tipoMap = new Map<number, { grupo: GrupoTipoDoc; metodos: Map<string, GrupoMetodoDeTipo> }>();

  for (const d of docs) {
    if (!TIPOS_REPORTE.includes(d.IdTipoDocumento)) continue;

    let entry = tipoMap.get(d.IdTipoDocumento);
    if (!entry) {
      entry = {
        grupo: {
          idTipo: d.IdTipoDocumento,
          tipo: NOMBRE_TIPO_DOC[d.IdTipoDocumento] ?? "—",
          count: 0,
          total: 0,
          metodos: [],
        },
        metodos: new Map(),
      };
      tipoMap.set(d.IdTipoDocumento, entry);
    }
    entry.grupo.count += 1;
    entry.grupo.total += d.Total;

    const metodo = d.MetodoPago?.Nombre?.trim() || SIN_METODO;
    const m = entry.metodos.get(metodo) ?? { metodo, count: 0, total: 0 };
    m.count += 1;
    m.total += d.Total;
    entry.metodos.set(metodo, m);
  }

  return Array.from(tipoMap.values())
    .map(({ grupo, metodos }) => ({
      ...grupo,
      metodos: Array.from(metodos.values()).sort((a, b) => {
        if (a.metodo === SIN_METODO) return 1;
        if (b.metodo === SIN_METODO) return -1;
        return b.total - a.total;
      }),
    }))
    .sort((a, b) => TIPOS_REPORTE.indexOf(a.idTipo) - TIPOS_REPORTE.indexOf(b.idTipo));
}

/**
 * Reporte "Por tipo": grupos = TipoDocumento → método; `totales` global del
 * rango (saldo a favor excluido de efectivo/balance).
 */
export function agruparPorTipoDocumento(docs: Documento[]): ReporteTipoDoc {
  const totales = totalesVacios();
  for (const d of docs) acumularTotales(totales, d);
  finalizarBalance(totales);
  return { grupos: construirTipos(docs), totales };
}

// =====================================================================
// Vista "Por usuario": usuario → tipo → método (doble desglose)
// =====================================================================

/**
 * Grupo por usuario (quien registró el documento). Colapsable: el header
 * muestra `count` (total de documentos) + `balance`; al expandir se ven los
 * `tipos` (cada uno expandible a su desglose por método).
 */
export interface GrupoUsuario {
  idUsuario: number | null;
  usuario: string;
  /** Total de documentos del usuario (de los tipos del reporte). */
  count: number;
  /** efectivo (ventas de contado) + abonos − gastos. Excluye saldo a favor. */
  balance: number;
  /** Desglose por TipoDocumento (cada tipo con sus métodos). */
  tipos: GrupoTipoDoc[];
}

export interface ReporteVentasUsuario {
  grupos: GrupoUsuario[];
  totales: TotalesIngresos;
}

/**
 * Reporte de ventas por usuario. Agrupa por `IdUsuarioCreacion`; cada usuario
 * lleva su `balance`, el `count` total de documentos y el desglose `tipos`
 * (tipo → método, vía `construirTipos`). `totales` es el global del rango.
 * Solo cuentan los tipos del reporte (Venta/Abono/Gasto/Saldo a favor); el
 * saldo a favor aparece en el desglose pero NO cuenta en el balance.
 */
export function agruparIngresosPorUsuario(docs: Documento[]): ReporteVentasUsuario {
  const totales = totalesVacios();
  const map = new Map<
    number | string,
    {
      idUsuario: number | null;
      usuario: string;
      count: number;
      efectivo: number;
      abonos: number;
      gastos: number;
      docs: Documento[];
    }
  >();

  for (const d of docs) {
    acumularTotales(totales, d);
    if (!TIPOS_REPORTE.includes(d.IdTipoDocumento)) continue;

    const key = d.IdUsuarioCreacion ?? SIN_USUARIO;
    let e = map.get(key);
    if (!e) {
      e = {
        idUsuario: d.IdUsuarioCreacion ?? null,
        usuario: d.UsuarioCreacion?.Nombre?.trim() || SIN_USUARIO,
        count: 0,
        efectivo: 0,
        abonos: 0,
        gastos: 0,
        docs: [],
      };
      map.set(key, e);
    }
    e.count += 1;
    e.docs.push(d);
    // Métricas del balance (saldo a favor NO cuenta).
    if (esEgreso(d.IdTipoDocumento)) e.gastos += d.Total;
    else if (d.IdTipoDocumento === TipoDoc.VENTA) {
      if (!d.bCredito) e.efectivo += d.Total;
    } else if (d.IdTipoDocumento === TipoDoc.ABONO) e.abonos += d.Total;
  }
  finalizarBalance(totales);

  const grupos: GrupoUsuario[] = Array.from(map.values())
    .map((e) => ({
      idUsuario: e.idUsuario,
      usuario: e.usuario,
      count: e.count,
      balance: e.efectivo + e.abonos - e.gastos,
      tipos: construirTipos(e.docs),
    }))
    // Orden: por balance desc; "Sin usuario" siempre al final.
    .sort((a, b) => {
      if (a.usuario === SIN_USUARIO) return 1;
      if (b.usuario === SIN_USUARIO) return -1;
      return b.balance - a.balance;
    });

  return { grupos, totales };
}

// =====================================================================
// Vista "Movimientos": movimientos de ingreso/salida con saldo acumulado
// =====================================================================

export interface Movimiento {
  id: number;
  idTipo: number;
  /** FechaEmision (DATE). */
  fecha: string;
  /** FechaCreacion (TIMESTAMPTZ): desempata el orden dentro del día. */
  fechaCreacion: string;
  tipo: string;
  descripcion: string;
  cliente: string | null;
  metodo: string;
  ingreso: number;
  egreso: number;
  /** Saldo acumulado del periodo tras este movimiento. */
  saldo: number;
}

export interface ReporteMovimientos {
  /** Del más reciente al más antiguo. */
  movimientos: Movimiento[];
  ingresos: number;
  egresos: number;
  /** ingresos − egresos del periodo. */
  saldo: number;
}

/** Orden cronológico: fecha de emisión, luego creación, luego id. */
function ordenCronologico(a: Documento, b: Documento): number {
  return (
    a.FechaEmision.localeCompare(b.FechaEmision) ||
    a.FechaCreacion.localeCompare(b.FechaCreacion) ||
    a.id - b.id
  );
}

/**
 * Movimientos del periodo: solo documentos que mueven dinero (flags afectaCaja +
 * signo ≠ 0). La venta a crédito NO entra (no hubo cobro; entra luego como
 * abono). El saldo se acumula desde 0 en orden cronológico (fecha de
 * emisión, luego creación); la lista se entrega del más reciente al más
 * antiguo.
 */
export function construirMovimientos(docs: Documento[]): ReporteMovimientos {
  const ordenados = docs
    .filter((d) => afectaCaja(d.IdTipoDocumento) && signoTipoDoc(d.IdTipoDocumento) !== 0)
    .filter((d) => !(generaDeuda(d.IdTipoDocumento) && d.bCredito))
    .sort(ordenCronologico);

  let ingresos = 0;
  let egresos = 0;
  const movimientos = ordenados.map((d): Movimiento => {
    const entra = signoTipoDoc(d.IdTipoDocumento) > 0;
    if (entra) ingresos += d.Total;
    else egresos += d.Total;
    return {
      id: d.id,
      idTipo: d.IdTipoDocumento,
      fecha: d.FechaEmision,
      fechaCreacion: d.FechaCreacion,
      tipo: NOMBRE_TIPO_DOC[d.IdTipoDocumento] ?? "—",
      descripcion: d.Concepto?.trim() || d.Descripcion?.trim() || "",
      cliente: d.Cliente?.Nombre?.trim() || null,
      metodo: d.MetodoPago?.Nombre?.trim() || SIN_METODO,
      ingreso: entra ? d.Total : 0,
      egreso: entra ? 0 : d.Total,
      saldo: ingresos - egresos,
    };
  });

  return { movimientos: movimientos.reverse(), ingresos, egresos, saldo: ingresos - egresos };
}

export interface MovimientoCuenta {
  id: number;
  idTipo: number;
  fecha: string;
  fechaCreacion: string;
  tipo: string;
  descripcion: string;
  metodo: string;
  /** Aumenta lo que el cliente debe (venta). */
  cargo: number;
  /** Baja lo que debe o suma a su favor (pago). */
  abono: number;
  /** Acumulado tras este movimiento: > 0 debe, < 0 a favor. */
  saldo: number;
}

export interface EstadoCuenta {
  /** Del más reciente al más antiguo, solo los del periodo. */
  movimientos: MovimientoCuenta[];
  /** Saldo acumulado antes del periodo. */
  saldoInicial: number;
  cargos: number;
  abonos: number;
  /** saldoInicial + cargos − abonos: > 0 el cliente debe, < 0 tiene saldo a favor. */
  saldo: number;
}

/** Tipos que mueven la cuenta del cliente: ventas, abonos y saldo a favor (no gastos ni ajustes). */
export function entraEnEstadoCuenta(idTipo: number): boolean {
  return esIngreso(idTipo) || esAbono(idTipo);
}

/** "Debe" (> 0), "A favor" (< 0) o "Al día" (0). */
export function etiquetaSaldo(saldo: number): string {
  return saldo > 0 ? "Debe" : saldo < 0 ? "A favor" : "Al día";
}

/** "Debe 1.000", "A favor 200" o "Al día"; `fmt` para server components. */
export function textoSaldo(saldo: number, fmt?: FormatoNegocio): string {
  return saldo === 0 ? etiquetaSaldo(0) : `${etiquetaSaldo(saldo)} ${numToString(Math.abs(saldo), undefined, fmt)}`;
}

/** Saldo de todo el historial: lo que el cliente debe (> 0) o tiene a favor (< 0) hoy. */
export function saldoActual(docs: Documento[]): number {
  return construirEstadoCuenta(docs, { fechaInicio: "", fechaFin: "9999-12-31" }).saldo;
}

/**
 * Estado de cuenta de un cliente (por flags de tipo-documento, no por texto):
 * - Venta a crédito: cargo.
 * - Venta de contado: cargo y abono (se pagó al momento; saldo no cambia).
 * - Abono y saldo a favor (ingresos que no generan deuda): abono.
 * - Abono con saldo a favor: cargo y abono (baja la deuda y el crédito a la vez).
 * - Gastos y ajustes: no entran.
 * Recibe todo el historial: lo anterior al periodo forma el saldo inicial y lo
 * posterior se ignora. Saldo final = deuda pendiente − saldo a favor disponible
 * a la fecha de fin.
 */
export function construirEstadoCuenta(
  docs: Documento[],
  periodo: { fechaInicio: string; fechaFin: string },
): EstadoCuenta {
  let saldoInicial = 0;
  let cargos = 0;
  let abonos = 0;
  const movimientos: MovimientoCuenta[] = [];
  const ordenados = docs.filter((d) => entraEnEstadoCuenta(d.IdTipoDocumento)).sort(ordenCronologico);
  for (const d of ordenados) {
    if (d.FechaEmision > periodo.fechaFin) break;
    const id = d.IdTipoDocumento;
    const credito = generaDeuda(id) && d.bCredito;
    const cargo = generaDeuda(id) || !esIngreso(id) ? d.Total : 0;
    const abono = credito ? 0 : d.Total;
    if (d.FechaEmision < periodo.fechaInicio) {
      saldoInicial += cargo - abono;
      continue;
    }
    cargos += cargo;
    abonos += abono;
    movimientos.push({
      id: d.id,
      idTipo: id,
      fecha: d.FechaEmision,
      fechaCreacion: d.FechaCreacion,
      tipo: credito ? "Venta a crédito" : (NOMBRE_TIPO_DOC[id] ?? "—"),
      descripcion: d.Concepto?.trim() || d.Descripcion?.trim() || "",
      metodo: d.MetodoPago?.Nombre?.trim() || SIN_METODO,
      cargo,
      abono,
      saldo: saldoInicial + cargos - abonos,
    });
  }
  const saldo = saldoInicial + cargos - abonos;
  return { movimientos: movimientos.reverse(), saldoInicial, cargos, abonos, saldo };
}

/**
 * Sucursal a la que se asigna un documento: la suya si está en la lista; si no
 * (sin IdNegocio o sucursal desconocida), la primera (principal).
 */
export function idSucursalDe(
  idNegocio: number | null | undefined,
  sucursales: { id: number }[],
): number | undefined {
  return sucursales.some((n) => n.id === idNegocio) ? idNegocio! : sucursales[0]?.id;
}

export interface CuentaSucursal {
  idNegocio: number;
  nombre: string | null;
  cuenta: EstadoCuenta;
}

/**
 * Estado de cuenta total y por sucursal (cada sucursal es su propia cuenta:
 * sus ventas, sus pagos y su saldo). Solo sucursales con saldo o movimientos en
 * el periodo, en el orden de `sucursales`.
 */
export function estadoCuentaPorSucursal(
  docs: Documento[],
  periodo: { fechaInicio: string; fechaFin: string },
  sucursales: { id: number; Nombre: string | null }[],
): { total: EstadoCuenta; sucursales: CuentaSucursal[] } {
  const total = construirEstadoCuenta(docs, periodo);
  const porSucursal = sucursales
    .map((n) => ({
      idNegocio: n.id,
      nombre: n.Nombre,
      cuenta: construirEstadoCuenta(
        docs.filter((d) => idSucursalDe(d.IdNegocio, sucursales) === n.id),
        periodo,
      ),
    }))
    .filter((s) => s.cuenta.movimientos.length > 0 || s.cuenta.saldo !== 0);
  return { total, sucursales: porSucursal };
}
