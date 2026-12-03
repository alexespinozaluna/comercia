-- =====================================================================
-- QUITAR DEFAULTS DE TENANT Y USUARIO (cierre de la app MAUI)
-- =====================================================================
-- La app MAUI antigua (ya fuera de uso) escribía directo en Supabase sin
-- enviar IdTenant ni usuario: se apoyaba en el `DEFAULT 1` de IdTenant que
-- supabase/script/migration-tenant.sql puso a mano en 8 tablas. Fue la que
-- dejó 133 DocumentoItem sin sucursal (ver 20261203010000).
--
-- Con MAUI retirada y el multi-tenant con provisión de tenants
-- (provisionar_tenant), un insert que olvide el tenant debe FALLAR en vez de
-- contaminar el tenant 1. Verificado 2026-12-03: todas las inserciones de la
-- app (rutas, servicios y RPCs) envían IdTenant explícito.
--
-- 1. Quita el DEFAULT de toda columna IdTenant / IdUsuario* del esquema public
--    (se recorre el catálogo para cubrir también tablas alteradas a mano).
--    Las columnas IdTenant ya son NOT NULL: sin default, omitirlas da error.
-- 2. Retira trg_documento_item_negocio (20261203010000): existía solo para
--    tolerar los items de MAUI. Sin él, un item sin sucursal falla por el
--    NOT NULL en vez de completarse en silencio.
--
-- Idempotente. Doc: docs/propuesta-provision-tenant.md (Endurecer multitenancy).
-- =====================================================================

BEGIN;

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_default IS NOT NULL
      AND (column_name = 'IdTenant' OR column_name LIKE 'IdUsuario%')
      AND table_name IN (SELECT table_name FROM information_schema.tables
                         WHERE table_schema = 'public' AND table_type = 'BASE TABLE')
  LOOP
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I DROP DEFAULT', c.table_name, c.column_name);
    RAISE NOTICE 'DROP DEFAULT %.%', c.table_name, c.column_name;
  END LOOP;
END $$;

DROP TRIGGER IF EXISTS trg_documento_item_negocio ON "DocumentoItem";
DROP FUNCTION IF EXISTS public.fn_documento_item_negocio();

COMMIT;

-- Verificación (debe devolver 0 filas):
-- SELECT table_name, column_name, column_default
-- FROM information_schema.columns
-- WHERE table_schema = 'public' AND column_default IS NOT NULL
--   AND (column_name = 'IdTenant' OR column_name LIKE 'IdUsuario%');
