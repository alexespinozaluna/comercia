import { describe, it, expect } from "vitest";
import {
  agruparPorTipoDocumento,
  agruparIngresosPorUsuario,
  construirMovimientos,
  construirEstadoCuenta,
  saldoActual,
  textoSaldo,
  estadoCuentaPorSucursal,
  idSucursalDe,
  SIN_METODO,
  SIN_USUARIO,
} from "./reportes";
import { TipoDoc } from "./tipo-documento";
import type { Documento } from "@/types/database";

// Factory mínima: solo los campos que leen las funciones de reporte.
function doc(
  tipo: number,
  total: number,
  opts: { metodo?: string; bCredito?: boolean; idUsuario?: number; usuario?: string } = {},
): Documento {
  return {
    IdTipoDocumento: tipo,
    Total: total,
    bCredito: opts.bCredito ?? false,
    MetodoPago: opts.metodo ? { Nombre: opts.metodo } : null,
    IdUsuarioCreacion: opts.idUsuario ?? null,
    UsuarioCreacion: opts.usuario ? { Nombre: opts.usuario } : null,
  } as unknown as Documento;
}

describe("agruparPorTipoDocumento", () => {
  it("agrupa por tipo con count/total y desglosa por método (desc, NINGUNO al final)", () => {
    const { grupos } = agruparPorTipoDocumento([
      doc(TipoDoc.VENTA, 200, { metodo: "Efectivo" }),
      doc(TipoDoc.VENTA, 100, { metodo: "Efectivo" }),
      doc(TipoDoc.VENTA, 500, { metodo: "Transferencia" }),
      doc(TipoDoc.VENTA, 50), // sin método → NINGUNO
    ]);
    const venta = grupos.find((g) => g.idTipo === TipoDoc.VENTA)!;
    expect(venta.count).toBe(4);
    expect(venta.total).toBe(850);
    expect(venta.metodos.map((m) => m.metodo)).toEqual(["Transferencia", "Efectivo", SIN_METODO]);
    expect(venta.metodos[1]).toEqual({ metodo: "Efectivo", count: 2, total: 300 });
    expect(venta.metodos[2].metodo).toBe(SIN_METODO);
  });

  it("orden fijo de grupos: Venta, Abono, Gasto, Saldo a favor", () => {
    const { grupos } = agruparPorTipoDocumento([
      doc(TipoDoc.GASTO, 300, { metodo: "Efectivo" }),
      doc(TipoDoc.SALDO_FAVOR, 400, { metodo: "Efectivo" }),
      doc(TipoDoc.ABONO, 100, { metodo: "Efectivo" }),
      doc(TipoDoc.VENTA, 1000, { metodo: "Efectivo" }),
    ]);
    expect(grupos.map((g) => g.idTipo)).toEqual([
      TipoDoc.VENTA,
      TipoDoc.ABONO,
      TipoDoc.GASTO,
      TipoDoc.SALDO_FAVOR,
    ]);
  });

  it("crédito también es venta: aparece bajo su método Deuda", () => {
    const { grupos } = agruparPorTipoDocumento([
      doc(TipoDoc.VENTA, 500, { metodo: "Deuda", bCredito: true }),
      doc(TipoDoc.VENTA, 200, { metodo: "Efectivo" }),
    ]);
    const venta = grupos.find((g) => g.idTipo === TipoDoc.VENTA)!;
    expect(venta.total).toBe(700);
    expect(venta.metodos.find((m) => m.metodo === "Deuda")).toEqual({ metodo: "Deuda", count: 1, total: 500 });
  });

  it("Saldo a favor se muestra como grupo pero se EXCLUYE de efectivo/balance", () => {
    const { grupos, totales } = agruparPorTipoDocumento([
      doc(TipoDoc.SALDO_FAVOR, 400, { metodo: "Efectivo" }),
    ]);
    expect(grupos.find((g) => g.idTipo === TipoDoc.SALDO_FAVOR)?.total).toBe(400);
    expect(totales.efectivo).toBe(0);
    expect(totales.balance).toBe(0);
  });

  it("totales: efectivo (contado), abono, gastos y balance", () => {
    const { totales } = agruparPorTipoDocumento([
      doc(TipoDoc.VENTA, 1000, { metodo: "Efectivo" }),
      doc(TipoDoc.VENTA, 500, { metodo: "Deuda", bCredito: true }),
      doc(TipoDoc.ABONO, 200, { metodo: "Efectivo" }),
      doc(TipoDoc.GASTO, 300, { metodo: "Efectivo" }),
    ]);
    expect(totales.ventas).toBe(1500);
    expect(totales.efectivo).toBe(1000); // solo la venta de contado
    expect(totales.abono).toBe(200);
    expect(totales.gastos).toBe(300);
    expect(totales.balance).toBe(900); // 1000 + 200 - 300
  });

  it("ignora tipos fuera del reporte (p. ej. abono con saldo a favor, tipo 6)", () => {
    const { grupos } = agruparPorTipoDocumento([
      doc(6, 100, { metodo: "Efectivo" }),
    ]);
    expect(grupos).toHaveLength(0);
  });
});

describe("agruparIngresosPorUsuario", () => {
  it("agrupa por usuario: count total, balance y desglose por tipo con métodos anidados", () => {
    const { grupos, totales } = agruparIngresosPorUsuario([
      doc(TipoDoc.VENTA, 700, { idUsuario: 1, usuario: "Ana", metodo: "Efectivo" }),
      doc(TipoDoc.VENTA, 300, { idUsuario: 1, usuario: "Ana", metodo: "Transferencia" }),
      doc(TipoDoc.ABONO, 200, { idUsuario: 1, usuario: "Ana", metodo: "Efectivo" }),
      doc(TipoDoc.GASTO, 300, { idUsuario: 1, usuario: "Ana", metodo: "Efectivo" }),
    ]);
    expect(grupos).toHaveLength(1);
    expect(grupos[0]).toMatchObject({ idUsuario: 1, usuario: "Ana", count: 4, balance: 900 });
    expect(grupos[0].tipos.map((t) => [t.idTipo, t.count, t.total])).toEqual([
      [TipoDoc.VENTA, 2, 1000],
      [TipoDoc.ABONO, 1, 200],
      [TipoDoc.GASTO, 1, 300],
    ]);
    // Nivel 3: desglose por método dentro del tipo Venta (por total desc).
    const venta = grupos[0].tipos.find((t) => t.idTipo === TipoDoc.VENTA)!;
    expect(venta.metodos).toEqual([
      { metodo: "Efectivo", count: 1, total: 700 },
      { metodo: "Transferencia", count: 1, total: 300 },
    ]);
    expect(totales.balance).toBe(900);
    expect(totales.gastos).toBe(300);
  });

  it("crédito no suma al balance, pero la fila Venta y su método Deuda sí incluyen el total", () => {
    const { grupos } = agruparIngresosPorUsuario([
      doc(TipoDoc.VENTA, 500, { idUsuario: 2, usuario: "Beto", bCredito: true, metodo: "Deuda" }),
    ]);
    expect(grupos[0].balance).toBe(0);
    const venta = grupos[0].tipos.find((t) => t.idTipo === TipoDoc.VENTA)!;
    expect(venta.total).toBe(500);
    expect(venta.metodos).toEqual([{ metodo: "Deuda", count: 1, total: 500 }]);
  });

  it("ordena por balance desc", () => {
    const { grupos } = agruparIngresosPorUsuario([
      doc(TipoDoc.VENTA, 100, { idUsuario: 1, usuario: "Ana" }),
      doc(TipoDoc.VENTA, 900, { idUsuario: 2, usuario: "Beto" }),
    ]);
    expect(grupos.map((g) => g.usuario)).toEqual(["Beto", "Ana"]);
  });

  it("saldo a favor: aparece en el desglose pero no en el balance; sí cuenta en count", () => {
    const { grupos } = agruparIngresosPorUsuario([
      doc(TipoDoc.VENTA, 100, { idUsuario: 1, usuario: "Ana" }),
      doc(TipoDoc.SALDO_FAVOR, 400, { idUsuario: 1, usuario: "Ana" }),
    ]);
    expect(grupos[0].balance).toBe(100);
    expect(grupos[0].count).toBe(2);
    expect(grupos[0].tipos.find((t) => t.idTipo === TipoDoc.SALDO_FAVOR)?.total).toBe(400);
  });

  it("documentos sin usuario van al grupo 'Sin usuario' y al final", () => {
    const { grupos } = agruparIngresosPorUsuario([
      doc(TipoDoc.VENTA, 100), // sin usuario
      doc(TipoDoc.VENTA, 50, { idUsuario: 3, usuario: "Caro" }),
    ]);
    expect(grupos[grupos.length - 1].usuario).toBe(SIN_USUARIO);
  });

  it("ignora tipos fuera del reporte (tipo 6) en el conteo por usuario", () => {
    const { grupos } = agruparIngresosPorUsuario([
      doc(6, 100, { idUsuario: 1, usuario: "Ana" }),
    ]);
    expect(grupos).toHaveLength(0);
  });
});

describe("construirMovimientos", () => {
  const mov = (id: number, tipo: number, total: number, fecha: string, creacion: string, bCredito = false) =>
    ({ ...doc(tipo, total, { bCredito }), id, FechaEmision: fecha, FechaCreacion: creacion }) as Documento;

  it("acumula en orden cronológico y lista del más reciente al más antiguo", () => {
    const c = construirMovimientos([
      mov(3, TipoDoc.GASTO, 300, "2026-12-02", "2026-12-02T15:00:00Z"),
      mov(2, TipoDoc.ABONO, 200, "2026-12-01", "2026-12-01T18:00:00Z"),
      mov(1, TipoDoc.VENTA, 1000, "2026-12-01", "2026-12-01T12:00:00Z"),
      mov(4, TipoDoc.SALDO_FAVOR, 50, "2026-12-02", "2026-12-02T16:00:00Z"),
    ]);
    expect(c.movimientos.map((m) => m.id)).toEqual([4, 3, 2, 1]);
    expect(c.movimientos.map((m) => m.saldo)).toEqual([950, 900, 1200, 1000]);
    expect(c.movimientos[1]).toMatchObject({ ingreso: 0, egreso: 300 });
    expect(c).toMatchObject({ ingresos: 1250, egresos: 300, saldo: 950 });
  });

  it("excluye venta a crédito, abono con saldo a favor y ajustes (no mueven dinero)", () => {
    const c = construirMovimientos([
      mov(1, TipoDoc.VENTA, 500, "2026-12-01", "2026-12-01T12:00:00Z", true),
      mov(2, TipoDoc.ABONO_FAVOR, 100, "2026-12-01", "2026-12-01T13:00:00Z"),
      mov(3, TipoDoc.AJUSTE, 80, "2026-12-01", "2026-12-01T14:00:00Z"),
      mov(4, TipoDoc.VENTA, 70, "2026-12-01", "2026-12-01T15:00:00Z"),
    ]);
    expect(c.movimientos.map((m) => m.id)).toEqual([4]);
    expect(c.saldo).toBe(70);
  });
});

describe("construirEstadoCuenta", () => {
  const DICIEMBRE = { fechaInicio: "2026-12-01", fechaFin: "2026-12-31" };
  const mov = (id: number, tipo: number, total: number, fecha: string, bCredito = false) =>
    ({ ...doc(tipo, total, { bCredito }), id, FechaEmision: fecha, FechaCreacion: `${fecha}T12:00:00Z` }) as Documento;

  it("cargo por venta a crédito, abono por pagos; saldo = deuda − a favor", () => {
    const c = construirEstadoCuenta([
      mov(1, TipoDoc.VENTA, 1000, "2026-12-01", true),
      mov(2, TipoDoc.ABONO, 300, "2026-12-02"),
      mov(3, TipoDoc.SALDO_FAVOR, 200, "2026-12-03"),
      mov(4, TipoDoc.ABONO_FAVOR, 200, "2026-12-04"),
      mov(5, TipoDoc.VENTA, 50, "2026-12-05"), // contado: cargo y abono
    ], DICIEMBRE);
    expect(c.movimientos.map((m) => m.id)).toEqual([5, 4, 3, 2, 1]);
    expect(c.movimientos.map((m) => m.saldo)).toEqual([500, 500, 500, 700, 1000]);
    expect(c.movimientos[4]).toMatchObject({ tipo: "Venta a crédito", cargo: 1000, abono: 0 });
    expect(c.movimientos[0]).toMatchObject({ cargo: 50, abono: 50 });
    expect(c.movimientos[1]).toMatchObject({ cargo: 200, abono: 200 });
    expect(c).toMatchObject({ cargos: 1250, abonos: 750, saldo: 500 });
  });

  it("saldo negativo = a favor; excluye gastos y ajustes", () => {
    const c = construirEstadoCuenta([
      mov(1, TipoDoc.SALDO_FAVOR, 100, "2026-12-01"),
      mov(2, TipoDoc.GASTO, 40, "2026-12-01"),
      mov(3, TipoDoc.AJUSTE, 10, "2026-12-01"),
    ], DICIEMBRE);
    expect(c.movimientos.map((m) => m.id)).toEqual([1]);
    expect(c.saldo).toBe(-100);
  });

  it("lo anterior al periodo es saldo inicial; lo posterior no entra", () => {
    const c = construirEstadoCuenta([
      mov(1, TipoDoc.VENTA, 1000, "2026-11-20", true),
      mov(2, TipoDoc.ABONO, 400, "2026-11-25"),
      mov(3, TipoDoc.ABONO, 100, "2026-12-10"),
      mov(4, TipoDoc.VENTA, 999, "2027-01-02", true),
    ], DICIEMBRE);
    expect(c.movimientos.map((m) => m.id)).toEqual([3]);
    expect(c.movimientos[0].saldo).toBe(500);
    expect(c).toMatchObject({ saldoInicial: 600, cargos: 0, abonos: 100, saldo: 500 });
  });
});

describe("saldoActual / textoSaldo", () => {
  const mov = (id: number, tipo: number, total: number, fecha: string, bCredito = false) =>
    ({ ...doc(tipo, total, { bCredito }), id, FechaEmision: fecha, FechaCreacion: `${fecha}T12:00:00Z` }) as Documento;
  const fmt = { locale: "es-CL", decimales: 0, simbolo: "$" };

  it("saldo de todo el historial, sin importar fechas", () => {
    expect(saldoActual([
      mov(1, TipoDoc.VENTA, 1000, "2020-01-01", true),
      mov(2, TipoDoc.ABONO, 400, "2030-01-01"),
    ])).toBe(600);
  });

  it("texto con etiqueta y monto absoluto", () => {
    expect(textoSaldo(1500, fmt)).toBe("Debe $ 1.500");
    expect(textoSaldo(-200, fmt)).toBe("A favor $ 200");
    expect(textoSaldo(0, fmt)).toBe("Al día");
  });
});

describe("estadoCuentaPorSucursal", () => {
  const mov = (id: number, tipo: number, total: number, fecha: string, idNegocio: number | null, bCredito = false) =>
    ({ ...doc(tipo, total, { bCredito }), id, IdNegocio: idNegocio, FechaEmision: fecha, FechaCreacion: `${fecha}T12:00:00Z` }) as Documento;
  const SUC = [{ id: 1, Nombre: "Centro" }, { id: 2, Nombre: "Norte" }, { id: 3, Nombre: "Sur" }];
  const DIC = { fechaInicio: "2026-12-01", fechaFin: "2026-12-31" };

  it("cada sucursal con su saldo; total = suma; omite sucursales sin nada", () => {
    const r = estadoCuentaPorSucursal([
      mov(1, TipoDoc.VENTA, 1000, "2026-11-01", 1, true), // saldo anterior Centro
      mov(2, TipoDoc.ABONO, 300, "2026-12-05", 1),
      mov(3, TipoDoc.VENTA, 500, "2026-12-06", 2, true),
    ], DIC, SUC);
    expect(r.sucursales.map((s) => [s.nombre, s.cuenta.saldoInicial, s.cuenta.saldo])).toEqual([
      ["Centro", 1000, 700],
      ["Norte", 0, 500],
    ]);
    expect(r.total).toMatchObject({ saldoInicial: 1000, cargos: 500, abonos: 300, saldo: 1200 });
  });

  it("sin sucursal o sucursal desconocida → principal (primera)", () => {
    expect(idSucursalDe(null, SUC)).toBe(1);
    expect(idSucursalDe(99, SUC)).toBe(1);
    expect(idSucursalDe(3, SUC)).toBe(3);
    const r = estadoCuentaPorSucursal([mov(1, TipoDoc.VENTA, 80, "2026-12-02", null, true)], DIC, SUC);
    expect(r.sucursales.map((s) => s.nombre)).toEqual(["Centro"]);
  });
});
