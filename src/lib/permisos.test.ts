import { describe, it, expect } from "vitest";
import { PERMISOS, puedeEscribir } from "./permisos";
import { ROLES_VALIDOS } from "@/types/usuario";

describe("PERMISOS", () => {
  it("ADMINISTRACION = ADMIN + SUPERVISOR (operaciones sensibles)", () => {
    expect([...PERMISOS.ADMINISTRACION].sort()).toEqual(["ADMIN", "SUPERVISOR"]);
  });

  it("VENTAS_Y_CATALOGO incluye al VENDEDOR pero no a COBRANZA", () => {
    expect(PERMISOS.VENTAS_Y_CATALOGO).toContain("VENDEDOR");
    expect(PERMISOS.VENTAS_Y_CATALOGO).not.toContain("COBRANZA");
  });

  it("COBRANZA incluye COBRANZA pero no VENDEDOR", () => {
    expect(PERMISOS.COBRANZA).toContain("COBRANZA");
    expect(PERMISOS.COBRANZA).not.toContain("VENDEDOR");
  });

  it("CUALQUIER_OPERADOR equivale a todos los roles válidos", () => {
    expect([...PERMISOS.CUALQUIER_OPERADOR].sort()).toEqual([...ROLES_VALIDOS].sort());
  });

  it("ningún grupo otorga acceso a SUPERADMIN (operador del SaaS)", () => {
    for (const grupo of Object.values(PERMISOS)) {
      expect(grupo).not.toContain("SUPERADMIN");
    }
  });
});

describe("puedeEscribir", () => {
  it("solo ADMIN escribe en ADMINISTRACION (SUPERVISOR es solo lectura)", () => {
    expect(puedeEscribir("ADMIN", PERMISOS.ADMINISTRACION)).toBe(true);
    expect(puedeEscribir("SUPERVISOR", PERMISOS.ADMINISTRACION)).toBe(false);
    expect(puedeEscribir("CAJERO", PERMISOS.ADMINISTRACION)).toBe(false);
  });
  it("sin rol → no", () => {
    expect(puedeEscribir(undefined, PERMISOS.CUALQUIER_OPERADOR)).toBe(false);
  });
});
