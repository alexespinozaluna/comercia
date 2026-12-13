import { describe, it, expect } from "vitest";
import { nombreArchivoSeguro, tablaCsv, tablaEstadoCuenta, tablaMovimientos } from "./exportar";
import type { EstadoCuenta, ReporteMovimientos } from "./reportes";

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

describe("tablaCsv (movimientos)", () => {
  it("es-CL: BOM, separador ; , coma decimal sin miles y escapa comillas", () => {
    const [cab, fila] = tablaCsv(tablaMovimientos(reporte), [], "es-CL", 2).replace("﻿", "").split("\r\n");
    expect(cab).toBe("Fecha;Tipo;Descripción;Cliente;Método;Ingreso;Salida;Saldo");
    expect(fila).toBe('02/12/26;Gasto;"Luz; ""dic""";;Efectivo;;1500,50;8500,00');
    expect(tablaCsv(tablaMovimientos(reporte), [], "es-CL", 0).startsWith("﻿")).toBe(true);
  });

  it("en-US: separador , y punto decimal", () => {
    const fila = tablaCsv(tablaMovimientos(reporte), [], "en-US", 0).split("\r\n")[1];
    expect(fila).toBe('02/12/26,Gasto,"Luz; ""dic""",,Efectivo,,1501,8500');
  });
});

describe("tablaEstadoCuenta", () => {
  it("cargo/abono vacíos si son 0 y saldo con signo (negativo = a favor)", () => {
    const cuenta: EstadoCuenta = {
      movimientos: [
        {
          id: 1, idTipo: 4, fecha: "2026-12-02", fechaCreacion: "2026-12-02T15:00:00Z", tipo: "Saldo a favor",
          descripcion: "Anticipo", metodo: "NINGUNO", cargo: 0, abono: 300, saldo: -100,
        },
      ],
      saldoInicial: 200, cargos: 0, abonos: 300, saldo: -100,
    };
    const [cab, fila] = tablaCsv(tablaEstadoCuenta([{ nombre: null, cuenta }]), [], "es-CL", 0).replace("\uFEFF", "").split("\r\n");
    expect(cab).toBe("Fecha;Tipo;Descripción;Método;Cargo;Abono;Saldo");
    expect(fila).toBe("02/12/26;Saldo a favor;Anticipo;;;300;-100");
  });
});

describe("tablaCsv con encabezado", () => {
  it("una línea por fila, en blanco y luego la tabla", () => {
    const lineas = tablaCsv(tablaMovimientos(reporte), ["Movimientos", "Desde 01/12/26 hasta 31/12/26"], "es-CL", 0)
      .replace("\uFEFF", "")
      .split("\r\n");
    expect(lineas.slice(0, 4)).toEqual([
      "Movimientos",
      "Desde 01/12/26 hasta 31/12/26",
      "",
      "Fecha;Tipo;Descripción;Cliente;Método;Ingreso;Salida;Saldo",
    ]);
  });
});

describe("nombreArchivoSeguro", () => {
  it("reemplaza espacios y caracteres inválidos por _", () => {
    expect(nombreArchivoSeguro("estado_cuenta_Juan Pérez / Hijo: S.A._2026-01-01")).toBe(
      "estado_cuenta_Juan_Pérez_Hijo_S.A._2026-01-01",
    );
  });
});

describe("tablaEstadoCuenta con varias sucursales", () => {
  it("agrega la columna Sucursal y cada sucursal con sus filas", () => {
    const mov = (id: number, saldo: number) => ({
      id, idTipo: 1, fecha: "2026-12-02", fechaCreacion: "2026-12-02T15:00:00Z", tipo: "Venta a crédito",
      descripcion: "Pan", metodo: "NINGUNO", cargo: saldo, abono: 0, saldo,
    });
    const cuenta = (saldo: number) => ({ movimientos: [mov(saldo, saldo)], saldoInicial: 0, cargos: saldo, abonos: 0, saldo });
    const lineas = tablaCsv(
      tablaEstadoCuenta([{ nombre: "Centro", cuenta: cuenta(100) }, { nombre: "Norte", cuenta: cuenta(50) }]),
      [], "es-CL", 0,
    ).replace("\uFEFF", "").split("\r\n");
    expect(lineas).toEqual([
      "Sucursal;Fecha;Tipo;Descripción;Método;Cargo;Abono;Saldo",
      "Centro;02/12/26;Venta a crédito;Pan;;100;;100",
      "Norte;02/12/26;Venta a crédito;Pan;;50;;50",
    ]);
  });
});
