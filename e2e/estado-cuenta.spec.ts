import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "fs";

/**
 * Estado de cuenta (vista pública, docs/estado-cuenta-cliente-2026-12-13.md).
 * El harness /dev-harness/estado-cuenta renderiza la vista del link público; el
 * test mockea GET /api/estado-cuenta/publica/* con un historial de prueba.
 *
 * Historial (año actual = periodo por defecto "Año"):
 *   año anterior   venta a crédito 1.000     → saldo anterior 1.000
 *   01/03          abono 400                 → 600
 *   01/06          venta a crédito 500       → 1.100
 *   01/09          saldo a favor 100         → 1.000
 *   01/10          venta contado 50 (neutra) → 1.000
 *   Cargos 550 · Pagos 550 · Debe 1.000
 */

const Y = new Date().getFullYear();

// Como la API pública real: sin Concepto (la nota del personal), con Descripción.
const doc = (id: number, tipo: number, total: number, fecha: string, bCredito = false, descripcion = "", idNegocio = 1) => ({
  id,
  IdTipoDocumento: tipo,
  IdNegocio: idNegocio,
  FechaEmision: fecha,
  FechaCreacion: `${fecha}T15:00:00Z`,
  Total: total,
  bCredito,
  Descripcion: descripcion || null,
  MetodoPago: null,
});

const DATA = {
  cliente: "Juan Pérez / Hijo",
  negocio: { id: 1, Nombre: "Almacén Test", Locale: "es-CL", Decimales: 0, SimboloMoneda: "$", DatosTransferencia: null },
  sucursales: [{ id: 1, Nombre: "Almacén Test" }],
  cuentas: [{ idNegocio: 1, nombre: "Almacén Test", texto: "Banco Test · Cta 123", saldo: 1000 }],
  docs: [
    doc(1, 1, 1000, `${Y - 1}-11-15`, true, "Venta antigua"),
    doc(2, 2, 400, `${Y}-03-01`, false, "Abono marzo"),
    doc(3, 1, 500, `${Y}-06-01`, true, "Venta junio"),
    doc(4, 4, 100, `${Y}-09-01`, false, "Anticipo"),
    doc(5, 1, 50, `${Y}-10-01`, false, "Venta contado"),
  ],
};

const corto = (s: string) => s.slice(2); // 2026 → "26"

async function abrir(page: Page, respuesta: { status: number; json: unknown }) {
  await page.route("**/api/estado-cuenta/publica/*", (route) => route.fulfill(respuesta));
  // domcontentloaded: en dev el evento "load" puede no dispararse (HMR).
  await page.goto("/dev-harness/estado-cuenta", { waitUntil: "domcontentloaded" });
}

/** Tarjeta de resumen por su título (en mayúsculas por CSS, el texto es el original). */
const tarjeta = (page: Page, titulo: string) =>
  page.locator("div.grid > div").filter({ has: page.getByText(titulo, { exact: true }) });

test.describe("Estado de cuenta (vista pública)", () => {
  test("resumen, saldo acumulado y datos de transferencia del año", async ({ page }) => {
    await abrir(page, { status: 200, json: { data: DATA } });

    await expect(page.getByRole("heading", { name: DATA.cliente })).toBeVisible();
    await expect(tarjeta(page, "Saldo anterior")).toContainText("$ 1.000");
    await expect(tarjeta(page, "Cargos")).toContainText("$ 550");
    await expect(tarjeta(page, "Pagos")).toContainText("$ 550");
    await expect(tarjeta(page, "Debe")).toContainText("$ 1.000");

    // Solo los 4 movimientos del año, del más reciente al más antiguo.
    const filas = page.locator("ul > li");
    await expect(filas).toHaveCount(4);
    await expect(filas.nth(0)).toContainText("Venta contado");
    await expect(filas.nth(3)).toContainText("Abono marzo");
    await expect(filas.nth(3)).toContainText("Debe $ 600");
    await expect(filas.nth(2)).toContainText("Debe $ 1.100");

    // Página pública: filas no clicables.
    await expect(page.locator("ul > li button")).toHaveCount(0);

    await expect(page.getByText("Datos para transferencia")).toBeVisible();
    await expect(page.getByText("Banco Test · Cta 123")).toBeVisible();
  });

  test("al cambiar a Mes (sin movimientos) el saldo anterior arrastra todo", async ({ page }) => {
    await abrir(page, { status: 200, json: { data: DATA } });
    await page.getByRole("button", { name: "Mes", exact: true }).click();

    await expect(page.getByText("Sin movimientos")).toBeVisible();
    await expect(tarjeta(page, "Saldo anterior")).toContainText("$ 1.000");
    await expect(tarjeta(page, "Debe")).toContainText("$ 1.000");
  });

  test("Excel: encabezado con Desde/hasta, tabla y nombre de archivo seguro", async ({ page }) => {
    await abrir(page, { status: 200, json: { data: DATA } });

    const [descarga] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Excel" }).click(),
    ]);
    expect(descarga.suggestedFilename()).toBe(
      `estado_cuenta_Juan_Pérez_Hijo_${Y}-01-01_${Y}-12-31.csv`,
    );

    const lineas = readFileSync((await descarga.path())!, "utf-8").replace("﻿", "").split("\r\n");
    expect(lineas[0]).toBe(`Estado de cuenta · ${DATA.cliente}`);
    expect(lineas[1]).toBe(`Desde 01/01/${corto(String(Y))} hasta 31/12/${corto(String(Y))}`);
    expect(lineas[2]).toContain("Debe $ 1.000");
    expect(lineas[3]).toBe("");
    expect(lineas[4]).toBe("Fecha;Tipo;Descripción;Método;Cargo;Abono;Saldo");
    expect(lineas).toHaveLength(9); // 3 encabezado + blanco + columnas + 4 filas
    expect(lineas[5]).toBe(`01/10/${corto(String(Y))};Venta;Venta contado;;50;50;1000`);
  });

  test("PDF: se genera y descarga", async ({ page }) => {
    await abrir(page, { status: 200, json: { data: DATA } });
    const [descarga] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "PDF" }).click(),
    ]);
    expect(descarga.suggestedFilename()).toMatch(/^estado_cuenta_Juan_Pérez_Hijo_.*\.pdf$/);
    expect(readFileSync((await descarga.path())!).subarray(0, 5).toString()).toBe("%PDF-");
  });

  test("al día: sin datos de transferencia", async ({ page }) => {
    const alDia = { ...DATA, cuentas: [], docs: [doc(1, 1, 300, `${Y}-02-01`, true), doc(2, 2, 300, `${Y}-02-02`)] };
    await abrir(page, { status: 200, json: { data: alDia } });
    await expect(tarjeta(page, "Al día")).toBeVisible();
    await expect(page.getByText("Datos para transferencia")).toHaveCount(0);
  });

  test("con dos sucursales: total arriba y una sección por sucursal (también en el Excel)", async ({ page }) => {
    const dos = {
      ...DATA,
      sucursales: [{ id: 1, Nombre: "Centro" }, { id: 2, Nombre: "Norte" }],
      docs: [
        doc(1, 1, 1000, `${Y}-02-01`, true, "Venta centro", 1),
        doc(2, 2, 300, `${Y}-03-01`, false, "Abono centro", 1),
        doc(3, 1, 500, `${Y}-04-01`, true, "Venta norte", 2),
      ],
    };
    await abrir(page, { status: 200, json: { data: dos } });

    await expect(tarjeta(page, "Debe")).toContainText("$ 1.200");
    const centro = page.locator("section").filter({ has: page.getByRole("heading", { name: "Centro" }) });
    const norte = page.locator("section").filter({ has: page.getByRole("heading", { name: "Norte" }) });
    await expect(centro).toContainText("Debe $ 700");
    await expect(centro.locator("li")).toHaveCount(2);
    await expect(norte).toContainText("Debe $ 500");
    await expect(norte.locator("li")).toHaveCount(1);

    const [descarga] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Excel" }).click(),
    ]);
    const lineas = readFileSync((await descarga.path())!, "utf-8").replace("\uFEFF", "").split("\r\n");
    expect(lineas[4]).toBe("Sucursal;Fecha;Tipo;Descripción;Método;Cargo;Abono;Saldo");
    expect(lineas.slice(5)).toEqual([
      `Centro;01/03/${corto(String(Y))};Abono;Abono centro;;;300;700`,
      `Centro;01/02/${corto(String(Y))};Venta a crédito;Venta centro;;1000;;1000`,
      `Norte;01/04/${corto(String(Y))};Venta a crédito;Venta norte;;500;;500`,
    ]);
  });

  test("link inválido", async ({ page }) => {
    await abrir(page, { status: 404, json: { error: "Token inválido" } });
    await expect(page.getByText("Link no válido")).toBeVisible();
  });
});

test.describe("Desactivar link compartido", () => {
  test("pide confirmación y revoca el link del recurso", async ({ page }) => {
    const pedidos: string[] = [];
    await page.route("**/api/link-publico?**", (route) => {
      pedidos.push(`${route.request().method()} ${route.request().url()}`);
      return route.fulfill({ json: { data: { ok: true } } });
    });
    await page.goto("/dev-harness/desactivar-link", { waitUntil: "domcontentloaded" });

    // En dev la hidratación puede llegar después del primer clic: reintentar hasta abrir.
    const abrirDialogo = () =>
      expect(async () => {
        await page.getByRole("button", { name: "Desactivar link compartido" }).click();
        await expect(page.getByText("¿Desactivar el link compartido?")).toBeVisible({ timeout: 1000 });
      }).toPass();
    await abrirDialogo();

    // Cancelar no llama a la API.
    await page.getByRole("button", { name: "Cancelar" }).click();
    expect(pedidos).toHaveLength(0);

    await abrirDialogo();
    await page.getByRole("button", { name: "Desactivar", exact: true }).click();
    await expect(page.getByText("Link desactivado")).toBeVisible();
    expect(pedidos).toEqual([
      "DELETE http://localhost:3000/api/link-publico?tipoRecurso=estado_cuenta_cliente&idRecurso=7",
    ]);
  });
});
