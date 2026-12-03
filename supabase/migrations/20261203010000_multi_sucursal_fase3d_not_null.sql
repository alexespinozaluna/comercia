-- =====================================================================
-- MULTI-SUCURSAL — Fase 3d: IdNegocio NOT NULL
-- =====================================================================
-- Cierra la migración multi-sucursal. El NOT NULL de la Fase 1 se relajó en
-- 20260528010000 porque las escrituras aún no enviaban IdNegocio; hoy todas
-- las RPC/inserts de la app lo envían y el token siempre lleva sucursal
-- (login/refresh con fallback al negocio por defecto del tenant).
--
-- Estado encontrado (2026-12-03):
--   * Documento, Caja, ProductoStock: 0 filas sin IdNegocio.
--   * ProductoMovimiento: 13 filas del 2 al 8 de junio (intervalo de la Fase 3).
--   * DocumentoItem: 133 filas (ventas y abonos, jun–sep 2026) SIN usuario y
--     escritas en otra transacción que su documento → NO vienen de esta app
--     sino de otro cliente/script que escribe directo. Su documento sí tiene
--     IdNegocio.
--
-- Por eso, además del NOT NULL:
--   * Trigger BEFORE INSERT en DocumentoItem: si IdNegocio viene vacío lo toma
--     de su Documento (la sucursal de un item siempre es la de su documento).
--     Así ese cliente externo no se rompe y el dato queda correcto. Al ser
--     BEFORE, el trigger de stock (AFTER) ya recibe la sucursal y mueve stock,
--     cosa que antes no pasaba con esos items.
--   * NO se recalcula el stock de los 133 items históricos (desajustaría el
--     stock actual, que pudo corregirse a mano).
--
-- Idempotente. Doc: docs/propuesta-multi-sucursal.md (Fase 3d).
-- =====================================================================

BEGIN;

-- 1. Backfill ----------------------------------------------------------
-- 1a. Items: heredan la sucursal de su documento.
UPDATE "DocumentoItem" di
SET "IdNegocio" = d."IdNegocio"
FROM "Documento" d
WHERE di."IdDocumento" = d.id AND di."IdNegocio" IS NULL;

-- 1b. Kardex: la de su documento; sin documento, la principal del tenant.
UPDATE "ProductoMovimiento" m
SET "IdNegocio" = d."IdNegocio"
FROM "Documento" d
WHERE m."IdDocumento" = d.id AND m."IdNegocio" IS NULL;

UPDATE "ProductoMovimiento" m
SET "IdNegocio" = pr.id_negocio
FROM (SELECT "IdTenant", MIN(id) AS id_negocio FROM "Negocio" GROUP BY "IdTenant") pr
WHERE m."IdTenant" = pr."IdTenant" AND m."IdNegocio" IS NULL;

-- 2. Item sin sucursal → la de su documento ----------------------------
CREATE OR REPLACE FUNCTION public.fn_documento_item_negocio()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."IdNegocio" IS NULL THEN
    SELECT "IdNegocio" INTO NEW."IdNegocio" FROM "Documento" WHERE id = NEW."IdDocumento";
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_documento_item_negocio ON "DocumentoItem";
CREATE TRIGGER trg_documento_item_negocio
  BEFORE INSERT ON "DocumentoItem"
  FOR EACH ROW EXECUTE FUNCTION public.fn_documento_item_negocio();

-- 3. NOT NULL (falla y revierte todo si quedara alguna fila en NULL) -----
ALTER TABLE "Documento"          ALTER COLUMN "IdNegocio" SET NOT NULL;
ALTER TABLE "DocumentoItem"      ALTER COLUMN "IdNegocio" SET NOT NULL;
ALTER TABLE "Caja"               ALTER COLUMN "IdNegocio" SET NOT NULL;
ALTER TABLE "ProductoMovimiento" ALTER COLUMN "IdNegocio" SET NOT NULL;

COMMIT;

-- Verificación (debe dar 0 en las cuatro):
-- SELECT count(*) FROM "Documento"          WHERE "IdNegocio" IS NULL;
-- SELECT count(*) FROM "DocumentoItem"      WHERE "IdNegocio" IS NULL;
-- SELECT count(*) FROM "Caja"               WHERE "IdNegocio" IS NULL;
-- SELECT count(*) FROM "ProductoMovimiento" WHERE "IdNegocio" IS NULL;
