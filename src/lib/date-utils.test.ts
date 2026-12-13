import { describe, it, expect } from "vitest";
import { diaSiguiente, etiquetaPeriodo, mesesDelAnio, moverPeriodo, rangoDe, textoDesdeHasta, type Periodo } from "./date-utils";

const HOY = new Date(2026, 10, 26); // jueves 26 de noviembre de 2026

describe("rangoDe", () => {
  it("'Dia' → un solo día", () => {
    expect(rangoDe("Dia", HOY)).toEqual({
      tipo: "Dia",
      fechaInicio: "2026-11-26",
      fechaFin: "2026-11-26",
    });
  });

  it("'Semana' → de domingo a sábado", () => {
    expect(rangoDe("Semana", HOY)).toMatchObject({
      fechaInicio: "2026-11-22",
      fechaFin: "2026-11-28",
    });
  });

  it("'Mes' → del día 1 al fin de mes, incluido febrero bisiesto", () => {
    expect(rangoDe("Mes", HOY)).toMatchObject({
      fechaInicio: "2026-11-01",
      fechaFin: "2026-11-30",
    });
    expect(rangoDe("Mes", new Date(2028, 1, 10)).fechaFin).toBe("2028-02-29");
  });

  it("'Ano' → del 1 de enero al 31 de diciembre", () => {
    expect(rangoDe("Ano", HOY)).toMatchObject({
      fechaInicio: "2026-01-01",
      fechaFin: "2026-12-31",
    });
  });
});

describe("moverPeriodo", () => {
  it("retrocede y avanza cruzando el año", () => {
    expect(moverPeriodo("Mes", "2026-01-01", -1)).toMatchObject({
      fechaInicio: "2025-12-01",
      fechaFin: "2025-12-31",
    });
    expect(moverPeriodo("Dia", "2026-12-31", 1).fechaInicio).toBe("2027-01-01");
    expect(moverPeriodo("Semana", "2026-12-27", 1)).toMatchObject({
      fechaInicio: "2027-01-03",
      fechaFin: "2027-01-09",
    });
    expect(moverPeriodo("Ano", "2026-01-01", -1).fechaFin).toBe("2025-12-31");
  });
});

describe("mesesDelAnio", () => {
  it("devuelve los 12 meses, de enero a diciembre", () => {
    const meses = mesesDelAnio(2026);
    expect(meses).toHaveLength(12);
    expect(meses[0]).toMatchObject({ etiqueta: "Ene", fechaInicio: "2026-01-01" });
    expect(meses[11]).toMatchObject({ etiqueta: "Dic", fechaFin: "2026-12-31" });
    expect(meses.map((m) => m.fechaInicio.slice(5, 7))).toEqual([
      "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12",
    ]);
  });
});

describe("etiquetaPeriodo", () => {
  const etiqueta = (p: Periodo) => etiquetaPeriodo(p, HOY);

  it("día: Hoy, Ayer o la fecha completa", () => {
    expect(etiqueta(rangoDe("Dia", HOY))).toBe("Hoy");
    expect(etiqueta(rangoDe("Dia", new Date(2026, 10, 25)))).toBe("Ayer");
    expect(etiqueta(rangoDe("Dia", new Date(2026, 10, 3)))).toBe("3 nov 2026");
  });

  it("mes y año no se confunden con un día", () => {
    expect(etiqueta(rangoDe("Mes", HOY))).toBe("Noviembre 2026");
    expect(etiqueta(rangoDe("Ano", HOY))).toBe("2026");
  });

  it("semana y rango omiten el año solo si es el actual", () => {
    expect(etiqueta(rangoDe("Semana", HOY))).toBe("22 nov – 28 nov");
    expect(
      etiqueta({ tipo: "Rango", fechaInicio: "2025-12-28", fechaFin: "2026-01-03" }),
    ).toBe("28 dic 2025 – 3 ene 2026");
  });
});

describe("diaSiguiente", () => {
  it("avanza un día, cruzando fin de mes y de año", () => {
    expect(diaSiguiente("2026-12-03")).toBe("2026-12-04");
    expect(diaSiguiente("2026-02-28")).toBe("2026-03-01");
    expect(diaSiguiente("2026-12-31")).toBe("2027-01-01");
  });
});

describe("textoDesdeHasta", () => {
  it("fechas exactas del periodo en dd/MM/yy", () => {
    expect(textoDesdeHasta({ tipo: "Mes", fechaInicio: "2026-12-01", fechaFin: "2026-12-31" })).toBe(
      "Desde 01/12/26 hasta 31/12/26",
    );
  });
});
