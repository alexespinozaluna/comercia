-- =====================================================================
-- AJUSTES DE STOCK — fecha de emisión local
-- =====================================================================
-- registrar_ajuste_stock (20261203030000) usaba NOW() como FechaEmision: la
-- fecha UTC del servidor. Un ajuste hecho de noche en Chile (después de las
-- ~21:00) quedaba con la fecha del día siguiente. Pasaba igual antes, con
-- new Date().toISOString() en el route.
--
-- Ahora el formulario envía la fecha local (toInputDate(), igual que gastos y
-- abonos) y la función la recibe en p_fecha_emision. El kardex
-- (ProductoMovimiento.Fecha) sigue con NOW(): es un instante, se muestra en
-- hora local.
--
-- Cambia la firma → DROP de la versión anterior (si no, quedaría una
-- sobrecarga). Datos: al 2026-12-03 había 2 ajustes y ninguno con la fecha
-- corrida, no hay nada que corregir. Idempotente.
-- =====================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.registrar_ajuste_stock(INT, BIGINT, BIGINT, BIGINT, TEXT, NUMERIC, INT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.registrar_ajuste_stock(
  p_id_tenant        INT,
  p_id_negocio       BIGINT,
  p_id_usuario       BIGINT,
  p_id_producto      BIGINT,
  p_modo             TEXT,
  p_cantidad         NUMERIC,
  p_tipo_movimiento  INT,
  p_motivo           TEXT,
  p_observacion      TEXT,
  p_fecha_emision    DATE
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_prod      RECORD;
  v_anterior  NUMERIC;
  v_nuevo     NUMERIC;
  v_mov       NUMERIC;   -- cantidad del movimiento (siempre positiva)
  v_concepto  TEXT;
  v_obs_mov   TEXT;
  v_obs       TEXT := NULLIF(btrim(p_observacion), '');
  v_doc_id    BIGINT;
BEGIN
  SELECT id, "Nombre", "PrecioVenta", "Cantidad" INTO v_prod
  FROM "Producto"
  WHERE id = p_id_producto AND "IdTenant" = p_id_tenant AND "Estado" = 1;

  IF v_prod.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 404, 'error', 'Producto no encontrado');
  END IF;
  IF v_prod."Cantidad" IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 400, 'error', 'Este producto no rastrea stock');
  END IF;

  -- Stock de la sucursal, bloqueado hasta el fin de la transacción.
  SELECT "Cantidad" INTO v_anterior
  FROM "ProductoStock"
  WHERE "IdProducto" = p_id_producto AND "IdNegocio" = p_id_negocio
  FOR UPDATE;
  v_anterior := COALESCE(v_anterior, 0);

  IF p_modo = 'inventario' THEN
    IF p_cantidad < 0 THEN
      RETURN jsonb_build_object('ok', false, 'code', 400, 'error', 'La cantidad contada no puede ser negativa');
    END IF;
    IF p_cantidad = v_anterior THEN
      RETURN jsonb_build_object('ok', false, 'code', 400, 'error', 'No hay diferencia entre el stock contado y el actual');
    END IF;
    v_nuevo    := p_cantidad;
    v_mov      := abs(p_cantidad - v_anterior);
    v_concepto := 'Inventario Fisico: ' || p_motivo || COALESCE(' - ' || v_obs, '');
    v_obs_mov  := format('Inventario: conteo=%s, anterior=%s, diferencia=%s%s',
                    p_cantidad, v_anterior,
                    CASE WHEN p_cantidad > v_anterior THEN '+' ELSE '' END || (p_cantidad - v_anterior),
                    COALESCE(' - ' || v_obs, ''));
  ELSE
    IF p_cantidad IS NULL OR p_cantidad <= 0 THEN
      RETURN jsonb_build_object('ok', false, 'code', 400, 'error', 'Cantidad debe ser mayor a 0');
    END IF;
    IF v_anterior < p_cantidad THEN
      RETURN jsonb_build_object('ok', false, 'code', 400, 'error', 'Stock insuficiente. Disponible: ' || v_anterior);
    END IF;
    v_nuevo    := v_anterior - p_cantidad;
    v_mov      := p_cantidad;
    v_concepto := 'Baja por ' || p_motivo || COALESCE(': ' || v_obs, '');
    v_obs_mov  := v_concepto;
  END IF;

  INSERT INTO "Documento" (
    "FechaEmision", "Descripcion", "Concepto", "Total", "bCredito", "TotalAbono",
    "IdTipoDocumento", "Saldo", "IdTenant", "IdNegocio", "Estado", "IdUsuarioCreacion"
  ) VALUES (
    p_fecha_emision, v_concepto, p_motivo, 0, false, 0,
    5, 0, p_id_tenant, p_id_negocio, 1, p_id_usuario
  ) RETURNING id INTO v_doc_id;

  -- El trigger de stock ignora el INSERT de items de ajuste (tipo 5).
  INSERT INTO "DocumentoItem" (
    "IdDocumento", "IdProducto", "Descripcion", "Cantidad", "PrecioVenta",
    "MontoAbono", "Total", "IdTenant", "IdNegocio", "Estado", "IdUsuarioCreacion"
  ) VALUES (
    v_doc_id, p_id_producto, v_prod."Nombre", v_mov, v_prod."PrecioVenta",
    0, v_mov * v_prod."PrecioVenta", p_id_tenant, p_id_negocio, 1, p_id_usuario
  );

  INSERT INTO "ProductoMovimiento" (
    "IdProducto", "TipoMovimiento", "Cantidad", "StockAnterior", "StockNuevo",
    "IdDocumento", "Observacion", "Fecha", "IdTenant", "IdNegocio", "IdUsuarioCreacion"
  ) VALUES (
    p_id_producto, p_tipo_movimiento, v_mov, v_anterior, v_nuevo,
    v_doc_id, v_obs_mov, NOW(), p_id_tenant, p_id_negocio, p_id_usuario
  );

  INSERT INTO "ProductoStock" ("IdProducto", "IdNegocio", "IdTenant", "Cantidad")
  VALUES (p_id_producto, p_id_negocio, p_id_tenant, v_nuevo)
  ON CONFLICT ("IdProducto", "IdNegocio") DO UPDATE SET "Cantidad" = EXCLUDED."Cantidad";

  RETURN jsonb_build_object(
    'ok', true, 'id', v_doc_id, 'stockAnterior', v_anterior, 'stockNuevo', v_nuevo
  );
END;
$$;

COMMIT;
