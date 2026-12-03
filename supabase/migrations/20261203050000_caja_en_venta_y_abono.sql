-- =====================================================================
-- CAJA EN LA MISMA TRANSACCIÓN QUE LA VENTA / EL ABONO
-- =====================================================================
-- Las rutas creaban la venta (guardar_venta_con_items) o el abono
-- (registrar_abono_multi_item) y DESPUÉS, en otro UPDATE (setIdCaja), le
-- ponían IdCaja. Si ese segundo paso fallaba, el documento quedaba guardado
-- sin caja (fuera del arqueo) y el usuario recibía un error → al reintentar,
-- la venta quedaba DUPLICADA.
--
-- Ahora el IdCaja se inserta junto con el documento:
--   * guardar_venta_con_items: lo lee de p_documento->>'IdCaja' (solo al
--     crear; al modificar no se toca). Misma firma.
--   * registrar_abono_multi_item: nuevo p_id_caja BIGINT DEFAULT NULL al
--     final. Cambia la firma → DROP de la anterior (si no, quedaría una
--     sobrecarga ambigua).
--
-- Compatible con el código anterior: si no envía IdCaja / p_id_caja, queda
-- NULL y su setIdCaja lo completa como antes. El orden de despliegue da igual.
--
-- Al 2026-12-03 no hay documentos de la app sin caja: los 51 activos sin caja
-- (jul–sep 2026) son todos de la app MAUI (sin usuario).
--
-- Cuerpos copiados de 20260629000000 (venta) y 20260711010000 (abono); solo
-- cambia lo relativo a IdCaja. Idempotente.
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.guardar_venta_con_items(
  p_id_documento    BIGINT,
  p_documento       JSONB,
  p_items           JSONB,
  p_items_to_delete BIGINT[],
  p_items_to_update JSONB[],
  p_items_to_add    JSONB[],
  p_id_tenant       INT,
  p_id_negocio      BIGINT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_doc_id      BIGINT;
  v_result      JSONB;
  v_importe     NUMERIC;   -- bruto = Σ(item.Total)
  v_descuento   NUMERIC;   -- monto del descuento
  v_total       NUMERIC;   -- neto = Importe − Descuento
  v_item        JSONB;
BEGIN
  -- ── Bruto desde los items (fuente de verdad) ───────────────
  IF p_id_documento IS NULL OR p_id_documento = 0 THEN
    SELECT COALESCE(SUM((item->>'Total')::numeric), 0)
    INTO v_importe
    FROM jsonb_array_elements(p_items) AS item;
  ELSE
    SELECT
      COALESCE((SELECT SUM((item->>'Total')::numeric) FROM unnest(p_items_to_add) AS item), 0) +
      COALESCE((SELECT SUM((item->>'Total')::numeric) FROM unnest(p_items_to_update) AS item), 0)
    INTO v_importe;
  END IF;

  v_descuento := COALESCE((p_documento->>'Descuento')::numeric, 0);
  v_total     := (p_documento->>'Total')::numeric;

  -- ── Validación: neto = bruto − descuento ───────────────────
  IF v_descuento < 0 OR v_descuento > v_importe + 0.01 THEN
    RAISE EXCEPTION 'Descuento invalido: descuento=% importe=%', v_descuento, v_importe;
  END IF;

  IF ABS(v_importe - v_descuento - v_total) > 0.01 THEN
    RAISE EXCEPTION 'Descuadre de totales: importe=% descuento=% total=%',
      v_importe, v_descuento, v_total;
  END IF;

  -- ── CREAR ─────────────────────────────────────────────────
  IF p_id_documento IS NULL OR p_id_documento = 0 THEN

    INSERT INTO "Documento" (
      "FechaEmision", "Descripcion", "Concepto", "Importe", "Descuento", "Total", "bCredito",
      "IdCliente", "IdClienteDireccion", "DireccionEntrega", "TotalAbono",
      "IdTipoDocumento", "Saldo", "IdMetodoPago", "IdTenant", "IdNegocio", "Estado",
      "IdUsuarioCreacion", "FechaCreacion", "IdCaja"
    ) VALUES (
      (p_documento->>'FechaEmision')::TIMESTAMP,
      p_documento->>'Descripcion',
      p_documento->>'Concepto',
      v_importe,
      v_descuento,
      v_total,
      (p_documento->>'bCredito')::BOOLEAN,
      NULLIF((p_documento->>'IdCliente')::INTEGER, 0),
      NULLIF((p_documento->>'IdClienteDireccion')::TEXT, '')::INTEGER,
      NULLIF(p_documento->>'DireccionEntrega', ''),
      0,
      COALESCE((p_documento->>'IdTipoDocumento')::INTEGER, 1),
      CASE
        WHEN (p_documento->>'bCredito')::BOOLEAN THEN v_total
        ELSE 0
      END,
      NULLIF((p_documento->>'IdMetodoPago')::TEXT, '')::INTEGER,
      p_id_tenant,
      p_id_negocio,
      1,
      NULLIF((p_documento->>'IdUsuarioCreacion')::TEXT, '')::BIGINT,
      NOW(),
      NULLIF(p_documento->>'IdCaja', '')::BIGINT
    ) RETURNING id INTO v_doc_id;

    INSERT INTO "DocumentoItem" (
      "IdProducto", "Descripcion", "Cantidad", "PrecioVenta",
      "MontoAbono", "Total", "IdDocumento", "IdDocumentoRef",
      "IdTenant", "IdNegocio", "Estado",
      "IdUsuarioCreacion"
    )
    SELECT
      (item->>'IdProducto')::INTEGER,
      item->>'Descripcion',
      (item->>'Cantidad')::NUMERIC,
      (item->>'PrecioVenta')::NUMERIC,
      COALESCE((item->>'MontoAbono')::NUMERIC, 0),
      COALESCE(NULLIF(item->>'Total', '')::NUMERIC,
        (item->>'Cantidad')::NUMERIC * (item->>'PrecioVenta')::NUMERIC),
      v_doc_id,
      NULLIF(item->>'IdDocumentoRef', '')::INTEGER,
      p_id_tenant,
      p_id_negocio,
      1,
      NULLIF(item->>'IdUsuarioCreacion', '')::BIGINT
    FROM jsonb_array_elements(p_items) AS item;

    SELECT to_jsonb(d.*) FROM "Documento" d WHERE d.id = v_doc_id INTO v_result;
    RETURN v_result;

  -- ── MODIFICAR ─────────────────────────────────────────────
  ELSE

    IF NOT EXISTS (
      SELECT 1 FROM "Documento"
      WHERE id = p_id_documento AND "IdTenant" = p_id_tenant AND "Estado" = 1
    ) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Documento no encontrado');
    END IF;

    UPDATE "Documento" SET
      "FechaEmision"          = (p_documento->>'FechaEmision')::date,
      "Descripcion"           = p_documento->>'Descripcion',
      "Concepto"              = p_documento->>'Concepto',
      "Importe"               = v_importe,
      "Descuento"             = v_descuento,
      "Total"                 = v_total,
      "bCredito"              = (p_documento->>'bCredito')::boolean,
      "IdCliente"             = (p_documento->>'IdCliente')::bigint,
      "IdClienteDireccion"    = (p_documento->>'IdClienteDireccion')::bigint,
      "DireccionEntrega"      = p_documento->>'DireccionEntrega',
      "IdTipoDocumento"       = (p_documento->>'IdTipoDocumento')::bigint,
      "Saldo"                 = (p_documento->>'Saldo')::numeric,
      "IdMetodoPago"          = (p_documento->>'IdMetodoPago')::bigint,
      "IdUsuarioModificacion" = NULLIF((p_documento->>'IdUsuarioModificacion')::TEXT, '')::BIGINT,
      "FechaModificacion"     = NULLIF(p_documento->>'FechaModificacion', '')::TIMESTAMPTZ
    WHERE id = p_id_documento AND "IdTenant" = p_id_tenant;

    IF p_items_to_delete IS NOT NULL AND array_length(p_items_to_delete, 1) > 0 THEN
      DELETE FROM "DocumentoItem"
      WHERE id = ANY(p_items_to_delete)
        AND "IdDocumento" = p_id_documento
        AND "IdTenant" = p_id_tenant;
    END IF;

    IF p_items_to_update IS NOT NULL THEN
      FOREACH v_item IN ARRAY p_items_to_update LOOP
        UPDATE "DocumentoItem" SET
          "IdProducto"            = (v_item->>'IdProducto')::bigint,
          "Descripcion"           = v_item->>'Descripcion',
          "Cantidad"              = (v_item->>'Cantidad')::numeric,
          "PrecioVenta"           = (v_item->>'PrecioVenta')::numeric,
          "Total"                 = (v_item->>'Total')::numeric,
          "MontoAbono"            = (v_item->>'MontoAbono')::numeric,
          "IdDocumentoRef"        = (v_item->>'IdDocumentoRef')::bigint,
          "IdUsuarioModificacion" = NULLIF((v_item->>'IdUsuarioModificacion')::TEXT, '')::BIGINT,
          "FechaModificacion"     = NULLIF(v_item->>'FechaModificacion', '')::TIMESTAMPTZ
        WHERE id = (v_item->>'id')::bigint
          AND "IdDocumento" = p_id_documento
          AND "IdTenant" = p_id_tenant;
      END LOOP;
    END IF;

    IF p_items_to_add IS NOT NULL THEN
      FOREACH v_item IN ARRAY p_items_to_add LOOP
        INSERT INTO "DocumentoItem" (
          "IdDocumento", "IdTenant", "IdNegocio", "IdProducto", "Descripcion",
          "Cantidad", "PrecioVenta", "Total", "MontoAbono", "IdDocumentoRef",
          "IdUsuarioCreacion"
        ) VALUES (
          p_id_documento, p_id_tenant,
          COALESCE(p_id_negocio, (SELECT "IdNegocio" FROM "Documento" WHERE id = p_id_documento)),
          (v_item->>'IdProducto')::bigint,
          v_item->>'Descripcion',
          (v_item->>'Cantidad')::numeric,
          (v_item->>'PrecioVenta')::numeric,
          (v_item->>'Total')::numeric,
          COALESCE((v_item->>'MontoAbono')::numeric, 0),
          (v_item->>'IdDocumentoRef')::bigint,
          NULLIF((v_item->>'IdUsuarioCreacion')::TEXT, '')::BIGINT
        );
      END LOOP;
    END IF;

    RETURN jsonb_build_object('ok', true);

  END IF;

EXCEPTION WHEN OTHERS THEN
  RAISE;
END;
$$;

DROP FUNCTION IF EXISTS public.registrar_abono_multi_item(INT, BIGINT, NUMERIC, DATE, TEXT, BIGINT, INT, INT, BIGINT);

CREATE OR REPLACE FUNCTION public.registrar_abono_multi_item(
  p_tipo            INT,
  p_id             BIGINT,
  p_monto           NUMERIC,
  p_fecha           DATE,
  p_concepto        TEXT,
  p_id_metodo_pago  BIGINT,
  p_id_tenant       INT,
  p_id_usuario      INT,
  p_id_negocio      BIGINT DEFAULT NULL,
  p_id_caja         BIGINT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_restante    NUMERIC := p_monto;
  v_suma_saldo  NUMERIC;
  v_abonar      NUMERIC;
  v_pct         INT;
  v_item_desc   TEXT;
  v_doc_id      BIGINT;
  v_deuda       RECORD;
  v_id_cliente  BIGINT;
  v_cliente     TEXT;
  v_id_negocio  BIGINT;
  v_n           INT := 0;
  v_resumen     TEXT;
  v_doc_concepto TEXT;
BEGIN
  IF p_monto IS NULL OR p_monto <= 0 THEN
    RAISE EXCEPTION 'El monto debe ser mayor a cero';
  END IF;

  -- Bloquear las deudas relevantes (de la sucursal activa si se indicó)
  PERFORM 1
  FROM "Documento" d
  WHERE d."IdTenant" = p_id_tenant
    AND d."bCredito" = true
    AND d."Saldo" > 0
    AND d."Estado" = 1
    AND (p_id_negocio IS NULL OR d."IdNegocio" = p_id_negocio)
    AND ( (p_tipo = 1 AND d.id = p_id)
       OR (p_tipo = 2 AND d."IdCliente" = p_id) )
  FOR UPDATE;

  SELECT COALESCE(SUM(d."Saldo"), 0)
  INTO v_suma_saldo
  FROM "Documento" d
  WHERE d."IdTenant" = p_id_tenant
    AND d."bCredito" = true
    AND d."Saldo" > 0
    AND d."Estado" = 1
    AND (p_id_negocio IS NULL OR d."IdNegocio" = p_id_negocio)
    AND ( (p_tipo = 1 AND d.id = p_id)
       OR (p_tipo = 2 AND d."IdCliente" = p_id) );

  IF p_monto > v_suma_saldo + 0.01 THEN
    RAISE EXCEPTION 'El monto ingresado es mayor a la deuda';
  END IF;

  -- Datos para el documento padre: cliente y negocio de la deuda más antigua
  SELECT d."IdCliente", d."IdNegocio", c."Nombre"
  INTO v_id_cliente, v_id_negocio, v_cliente
  FROM "Documento" d
  LEFT JOIN "Cliente" c ON c.id = d."IdCliente"
  WHERE d."IdTenant" = p_id_tenant
    AND d."bCredito" = true
    AND d."Saldo" > 0
    AND d."Estado" = 1
    AND (p_id_negocio IS NULL OR d."IdNegocio" = p_id_negocio)
    AND ( (p_tipo = 1 AND d.id = p_id)
       OR (p_tipo = 2 AND d."IdCliente" = p_id) )
  ORDER BY d."FechaEmision" ASC, d.id ASC
  LIMIT 1;

  INSERT INTO "Documento" (
    "FechaEmision", "Descripcion", "Concepto", "Total", "bCredito",
    "IdCliente", "IdClienteDireccion", "DireccionEntrega", "TotalAbono",
    "IdTipoDocumento", "Saldo", "IdMetodoPago", "IdTenant", "IdNegocio", "Estado",
    "IdUsuarioCreacion", "FechaCreacion", "IdCaja"
  ) VALUES (
    p_fecha, 'Abono', 'Abono', 0, false,
    v_id_cliente, NULL, NULL, 0,
    2, 0, NULLIF(p_id_metodo_pago, 0),
    p_id_tenant, COALESCE(p_id_negocio, v_id_negocio), 1,
    p_id_usuario, NOW(), p_id_caja
  ) RETURNING id INTO v_doc_id;

  -- Distribuir FIFO: un DocumentoItem por deuda, todos bajo el mismo documento
  FOR v_deuda IN
    SELECT d.id, d."Total", d."Saldo", d."IdCliente", d."IdNegocio",
           d."FechaEmision", c."Nombre" AS cliente_nombre
    FROM "Documento" d
    LEFT JOIN "Cliente" c ON c.id = d."IdCliente"
    WHERE d."IdTenant" = p_id_tenant
      AND d."bCredito" = true
      AND d."Saldo" > 0
      AND d."Estado" = 1
      AND (p_id_negocio IS NULL OR d."IdNegocio" = p_id_negocio)
      AND ( (p_tipo = 1 AND d.id = p_id)
         OR (p_tipo = 2 AND d."IdCliente" = p_id) )
    ORDER BY d."FechaEmision" ASC, d.id ASC
  LOOP
    EXIT WHEN v_restante <= 0;

    v_abonar := LEAST(v_restante, v_deuda."Saldo");

    -- % de la venta original cubierto por este abono (solo informativo)
    v_pct := COALESCE(ROUND(v_abonar / NULLIF(v_deuda."Total", 0) * 100), 0);
    -- Formato "Ref": fecha de la venta · Venta #id (%). El cliente no se
    -- repite aquí (ya está en la cabecera del documento de abono).
    v_item_desc := format(
      'Ref: %s · Venta #%s (%s%%)',
      to_char(v_deuda."FechaEmision", 'DD/MM/YY'),
      lpad(v_deuda.id::text, 5, '0'),
      v_pct
    );

    INSERT INTO "DocumentoItem" (
      "IdProducto", "Descripcion", "Cantidad", "PrecioVenta",
      "MontoAbono", "Total", "IdDocumento", "IdDocumentoRef",
      "IdTenant", "IdNegocio", "Estado"
    ) VALUES (
      0, v_item_desc, 1, v_abonar,
      v_abonar, v_abonar, v_doc_id, v_deuda.id,
      p_id_tenant, COALESCE(p_id_negocio, v_deuda."IdNegocio"), 1
    );

    v_n := v_n + 1;
    v_restante := v_restante - v_abonar;
  END LOOP;

  -- Resumen del documento padre: con 1 deuda usa el texto Ref del ítem; con
  -- varias, "Abono {cliente} — {N} deudas". Respeta el concepto del usuario.
  IF v_n = 1 THEN
    v_resumen := v_item_desc;
  ELSE
    v_resumen := format('Abono %s — %s deudas', COALESCE(v_cliente, 'Cliente'), v_n);
  END IF;
  v_doc_concepto := COALESCE(NULLIF(btrim(p_concepto), ''), v_resumen);

  UPDATE "Documento" SET
    "Total"       = p_monto - v_restante,
    "Descripcion" = v_resumen,
    "Concepto"    = v_doc_concepto
  WHERE id = v_doc_id AND "IdTenant" = p_id_tenant;

  RETURN jsonb_build_object(
    'ok', true,
    'abonos', to_jsonb(ARRAY[v_doc_id]),
    'no_distribuido', v_restante
  );

EXCEPTION WHEN OTHERS THEN
  RAISE;
END;
$$;

COMMIT;
