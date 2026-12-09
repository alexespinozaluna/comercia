-- =====================================================================
-- SALDO INICIAL DE LA CARTOLA (/reporte-ingresos, vista "Cartola")
-- =====================================================================
-- Suma (Total × Signo) de los documentos que mueven dinero ANTES de p_fecha:
--   * bAfectaCaja y Signo ≠ 0 (Venta, Abono, Saldo a favor: +; Gasto: −)
--   * sin la venta a crédito (bGeneraDeuda AND bCredito): no hubo cobro;
--     el dinero entra después como abono.
-- Mismo criterio que construirCartola (src/lib/reportes.ts), leído de los
-- flags de TipoDocumento. Solo lectura. Idempotente.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.fn_cartola_saldo_inicial(
  p_id_tenant  INTEGER,
  p_fecha      DATE,
  p_id_negocio BIGINT DEFAULT NULL
)
RETURNS NUMERIC
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(SUM(d."Total" * t."Signo"), 0)
  FROM "Documento" d
  JOIN "TipoDocumento" t ON t.id = d."IdTipoDocumento"
  WHERE d."IdTenant"     = p_id_tenant
    AND d."Estado"       = 1
    AND d."FechaEmision" < p_fecha
    AND (p_id_negocio IS NULL OR d."IdNegocio" = p_id_negocio)
    AND t."bAfectaCaja"
    AND t."Signo" <> 0
    AND NOT (t."bGeneraDeuda" AND d."bCredito");
$$;

COMMENT ON FUNCTION public.fn_cartola_saldo_inicial(INTEGER, DATE, BIGINT) IS
  'Saldo de la cartola antes de p_fecha (ingresos − salidas). Ver construirCartola.';

GRANT EXECUTE ON FUNCTION public.fn_cartola_saldo_inicial(INTEGER, DATE, BIGINT) TO anon, authenticated;
