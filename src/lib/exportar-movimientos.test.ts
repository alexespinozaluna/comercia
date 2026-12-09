import { describe, it, expect } from "vitest";
import { movimientosCsv } from "./exportar-movimientos";
import type { ReporteMovimientos } from "./reportes";

const reporte: ReporteMovimientos = {
  movimientos: [
    {
      id: 2, idTipo: 3, fecha: "2026-12-02", fechaCreacion: "2026-12-02T15:00:00Z", tipo: "Gasto",
      descripcion: 'Luz; "dic"', cliente: null, metodo: "Efectivo", ingreso: 0, egreso: 1500.5, saldo: 8500,
    },
  ],
  ingresos: 10000,
  egresos: 1500.5,
  saldo: 8500,
};

describe("movimientosCsv", () => {
  it("es-CL: BOM, separador ; , coma decimal sin miles y escapa comillas", () => {
    const [cab, fila] = movimientosCsv(reporte, "es-CL", 2).replace("﻿", "").split("\r\n");
    expect(cab).toBe("Fecha;Tipo;Descripción;Cliente;Método;Ingreso;Salida;Saldo");
    expect(fila).toBe('02/12/26;Gasto;"Luz; ""dic""";;Efectivo;;1500,50;8500,00');
    expect(movimientosCsv(reporte, "es-CL", 0).startsWith("﻿")).toBe(true);
  });

  it("en-US: separador , y punto decimal", () => {
    const fila = movimientosCsv(reporte, "en-US", 0).split("\r\n")[1];
    expect(fila).toBe('02/12/26,Gasto,"Luz; ""dic""",,Efectivo,,1501,8500');
  });
});
