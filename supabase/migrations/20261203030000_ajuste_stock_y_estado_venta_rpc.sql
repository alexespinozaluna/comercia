-- =====================================================================
-- GUARDADO TRANSACCIONAL — Ajustes de stock y eliminar/restaurar venta
-- =====================================================================
-- Problemas que resuelve (mismo patrón que eliminar_cliente_con_direcciones):
--
-- A) POST /api/ajustes hacía 4 escrituras PostgREST sueltas: Documento,
--    DocumentoItem, ProductoMovimiento y ProductoStock. Un fallo a mitad
--    dejaba, p. ej., una baja sin movimiento o un kardex sin cambio de stock.
--    Además el stock se leía en el route y se escribía como valor absoluto:
--    una venta concurrente entre la lectura y la escritura se perdía.
--    → registrar_ajuste_stock: todo en una transacción, con FOR UPDATE sobre
--      la fila de ProductoStock (el stock anterior se lee ya bloqueado).
--    Nota: el trigger fn_registrar_movimiento_stock NO actúa en el INSERT de
--    items de ajuste (tipo 5) — por eso esta función escribe el movimiento y
--    el stock; el trigger solo revierte al anular/borrar (20260609000000).
--
-- B) DELETE / POST (restaurar) /api/ventas/[id] cambiaban el Estado de los
--    items y del documento en 2 llamadas, y el error de los items solo se
--    logueaba → podía quedar una venta eliminada con items activos (o al
--    revés), con el stock desalineado (el trigger de stock actúa sobre items).
--    → cambiar_estado_venta: guard + items + documento en una transacción,
--      con FOR UPDATE sobre el documento (serializa con abonos concurrentes,
--      que actualizan su Saldo/TotalAbono).
--
-- Ambas devuelven { ok, code, error } para que el route mapee el status.
-- Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- A) registrar_ajuste_stock
--    p_modo 'baja'       → p_cantidad = unidades a descontar (> 0)
--    p_modo 'inventario' → p_cantidad = stock contado (>= 0)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_ajuste_stock(
  p_id_tenant        INT,
  p_id_negocio       BIGINT,
  p_id_usuario       BIGINT,
  p_id_producto      BIGINT,
  p_modo             TEXT,
  p_cantidad         NUMERIC,
  p_tipo_movimiento  INT,
  p_motivo           TEXT,
  p_observacion      TEXT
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
    NOW(), v_concepto, p_motivo, 0, false, 0,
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

-- ---------------------------------------------------------------------
-- B) cambiar_estado_venta
--    p_estado 0 = eliminar (soft) · 1 = restaurar
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cambiar_estado_venta(
  p_id_documento BIGINT,
  p_id_tenant    INT,
  p_id_usuario   BIGINT,
  p_estado       INT
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_doc RECORD;
BEGIN
  SELECT id, "IdTipoDocumento", "TotalAbono" INTO v_doc
  FROM "Documento"
  WHERE id = p_id_documento AND "IdTenant" = p_id_tenant AND "Estado" = 1 - p_estado
  FOR UPDATE;

  IF v_doc.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 404, 'error',
      CASE WHEN p_estado = 1 THEN 'Documento no encontrado o ya está activo'
           ELSE 'Documento no encontrado' END);
  END IF;

  IF p_estado = 0 THEN
    -- Los ajustes se anulan desde Stock → Ajustes (por aquí no se devolvería
    -- bien el stock).
    IF v_doc."IdTipoDocumento" = 5 THEN
      RETURN jsonb_build_object('ok', false, 'code', 400, 'error',
        'Los ajustes de inventario se anulan desde Stock → Ajustes');
    END IF;
    IF v_doc."TotalAbono" > 0 THEN
      RETURN jsonb_build_object('ok', false, 'code', 400, 'error',
        'No se puede eliminar: el documento tiene abonos registrados');
    END IF;
  END IF;

  -- Items primero: el trigger de stock devuelve / re-aplica el stock.
  UPDATE "DocumentoItem" SET
    "Estado" = p_estado,
    "IdUsuarioModificacion" = p_id_usuario,
    "FechaModificacion" = NOW()
  WHERE "IdDocumento" = p_id_documento AND "IdTenant" = p_id_tenant;

  UPDATE "Documento" SET
    "Estado" = p_estado,
    "IdUsuarioModificacion" = p_id_usuario,
    "FechaModificacion" = NOW()
  WHERE id = p_id_documento AND "IdTenant" = p_id_tenant;

  RETURN jsonb_build_object('ok', true);
END;
$$;
