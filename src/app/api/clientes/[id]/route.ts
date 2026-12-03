import { NextResponse } from "next/server";
import { withAuth, ApiError } from "@/lib/api-handler";
import { PERMISOS } from "@/lib/permisos";
import { clienteService } from "@/services/cliente-service";
import { getSupabaseServer } from "@/lib/supabase-server";
import { auditCreate, auditUpdate } from "@/lib/audit";
import { ClienteDireccion } from "@/types/database";

export const GET = withAuth<{ id: string }>(async (_req, { user, params }) => {
  const data = await clienteService.getByIdWithDirecciones(parseInt(params.id), user.idTenant);
  return NextResponse.json({ data });
});

export const PUT = withAuth<{ id: string }>(
  async (req, { user, params }) => {
    const idCliente = parseInt(params.id);
    const body = await req.json();
    const { Nombre, NroTelefono, TipoDocumento, NroDocumento, Comentario, ClienteDireccion: direcciones } = body;

    if (!Nombre) {
      throw new ApiError(400, "Nombre requerido");
    }

    // Cliente + diff de direcciones en una sola transacción (RPC).
    // El RPC soft-borra las activas ausentes, actualiza las de id > 0 e
    // inserta las de id 0.
    const { data, error } = await getSupabaseServer().rpc("guardar_cliente_con_direcciones", {
      p_id_cliente: idCliente,
      p_cliente: auditUpdate(user.id, {
        Nombre,
        NroTelefono: NroTelefono ?? null,
        TipoDocumento: TipoDocumento ?? null,
        NroDocumento: NroDocumento ?? null,
        Comentario: Comentario ?? null,
      }),
      p_direcciones: ((direcciones ?? []) as ClienteDireccion[]).map((d) =>
        d.id > 0
          ? auditUpdate(user.id, {
              id: d.id,
              Direccion: d.Direccion,
              Telefono: d.Telefono ?? null,
              Contacto: d.Contacto,
              bPrincipal: d.bPrincipal ?? false,
            })
          : auditCreate(user.id, {
              id: 0,
              Direccion: d.Direccion,
              Telefono: d.Telefono ?? null,
              Contacto: d.Contacto,
              bPrincipal: d.bPrincipal ?? false,
            }),
      ),
      p_id_tenant: user.idTenant,
    });

    if (error) throw new ApiError(500, error.message);

    const result = data as { ok?: boolean; error?: string } | null;
    if (result && result.ok === false) {
      throw new ApiError(404, result.error ?? "Cliente no encontrado");
    }

    return NextResponse.json({ ok: true });
  },
  { roles: PERMISOS.CUALQUIER_OPERADOR },
);

export const DELETE = withAuth<{ id: string }>(
  async (_req, { user, params }) => {
    // Guard de documentos activos + soft-delete de direcciones y cliente en una
    // sola transacción (RPC): o se borra todo o nada.
    const { data, error } = await getSupabaseServer().rpc("eliminar_cliente_con_direcciones", {
      p_id_cliente: parseInt(params.id),
      p_id_tenant: user.idTenant,
      p_id_usuario: user.id,
    });

    if (error) throw new ApiError(500, error.message);

    const result = data as { ok: boolean; code?: number; error?: string };
    if (!result.ok) throw new ApiError(result.code ?? 400, result.error ?? "No se pudo eliminar");

    return NextResponse.json({ ok: true });
  },
  { roles: PERMISOS.ADMINISTRACION },
);
