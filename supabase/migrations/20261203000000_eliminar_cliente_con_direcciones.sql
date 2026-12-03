-- =====================================================================
-- BORRADO TRANSACCIONAL — Cliente + Direcciones
-- =====================================================================
-- Problema que resuelve:
--   DELETE /api/clientes/[id] hacía 3 llamadas PostgREST sueltas (guard de
--   documentos activos, soft-delete de direcciones, soft-delete del cliente).
--   Si fallaban las direcciones el error solo se logueaba y el cliente se
--   borraba igual, dejando direcciones activas colgando; y entre el guard y el
--   borrado podía registrarse un documento nuevo.
--
-- Solución: una función plpgsql (una transacción: o todo o nada), en la línea
-- de guardar_cliente_con_direcciones.
--   * FOR UPDATE sobre el Cliente: una venta concurrente valida su FK
--     (Documento.IdCliente) con FOR KEY SHARE sobre esta misma fila, así que
--     queda serializada con el borrado y el guard no tiene carrera.
--   * Resultado { ok, error, code } para que el route mapee 404 / 400.
--
-- Auditoría: el IdUsuarioModificacion viaja como parámetro (lib/audit.ts).
-- Idempotente.
-- Base: docs/borrado-cliente-transaccional-2026-12-03.md
-- =====================================================================

CREATE OR REPLACE FUNCTION public.eliminar_cliente_con_direcciones(
  p_id_cliente  BIGINT,
  p_id_tenant   INT,
  p_id_usuario  BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM 1 FROM "Cliente"
  WHERE id = p_id_cliente AND "IdTenant" = p_id_tenant AND "Estado" = 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 404, 'error', 'Cliente no encontrado');
  END IF;

  IF EXISTS (
    SELECT 1 FROM "Documento"
    WHERE "IdCliente" = p_id_cliente AND "IdTenant" = p_id_tenant AND "Estado" = 1
  ) THEN
    RETURN jsonb_build_object(
      'ok', false, 'code', 400,
      'error', 'No se puede eliminar: el cliente tiene documentos activos'
    );
  END IF;

  UPDATE "ClienteDireccion" SET
    "Estado"                = 0,
    "IdUsuarioModificacion" = p_id_usuario,
    "FechaModificacion"     = NOW()
  WHERE "IdCliente" = p_id_cliente AND "IdTenant" = p_id_tenant AND "Estado" = 1;

  UPDATE "Cliente" SET
    "Estado"                = 0,
    "IdUsuarioModificacion" = p_id_usuario,
    "FechaModificacion"     = NOW()
  WHERE id = p_id_cliente AND "IdTenant" = p_id_tenant;

  RETURN jsonb_build_object('ok', true);
END;
$$;
