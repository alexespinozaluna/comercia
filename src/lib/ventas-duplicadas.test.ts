import { describe, it, expect } from "vitest";
import { agruparVentasDuplicadas } from "./ventas-duplicadas";
import { TipoDoc } from "./tipo-documento";
import type { Documento } from "@/types/database";

const venta = (id: number, cambios: Partial<Documento> = {}) =>
  ({
    id,
    IdTipoDocumento: TipoDoc.VENTA,
    FechaEmision: "2026-11-20",
    IdCliente: 7,
    IdClienteDireccion: null,
    Total: 100,
    ...cambios,
  }) as Documento;

const ids = (docs: Documento[]) =>
  agruparVentasDuplicadas(docs).map((g) => g.ventas.map((v) => v.id));

describe("agruparVentasDuplicadas", () => {
  it("agrupa coincidencias y las ordena por id", () => {
    expect(ids([venta(3), venta(1), venta(2, { Total: 50 })])).toEqual([[1, 3]]);
  });

  it.each([
    ["fecha", { FechaEmision: "2026-11-21" }],
    ["cliente", { IdCliente: 8 }],
    ["dirección", { IdClienteDireccion: 4 }],
    ["total", { Total: 101 }],
  ])("no agrupa si difiere %s", (_campo, cambios) => {
    expect(ids([venta(1), venta(2, cambios)])).toEqual([]);
  });

  it("ignora ventas sin cliente y otros tipos de documento", () => {
    const sinCliente = { IdCliente: null };
    const gasto = { IdTipoDocumento: TipoDoc.GASTO };
    expect(
      ids([venta(1, sinCliente), venta(2, sinCliente), venta(3, gasto), venta(4, gasto)]),
    ).toEqual([]);
  });

  it("muestra primero los grupos más recientes", () => {
    const antes = { FechaEmision: "2026-11-01" };
    expect(ids([venta(1, antes), venta(2, antes), venta(3), venta(4)])).toEqual([
      [3, 4],
      [1, 2],
    ]);
  });
});
