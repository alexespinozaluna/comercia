import { NextResponse } from "next/server";
import { withAuth, ApiError } from "@/lib/api-handler";
import { PERMISOS } from "@/lib/permisos";
import { cajaService } from "@/services/caja-service";
import { kardexService } from "@/services/kardex-service";
import { getSupabaseServer } from "@/lib/supabase-server";
import { TIPO_MOVIMIENTO } from "@/types/database";

const MOTIVOS_BAJA = ["Merma", "Vencimiento", "Daño", "Robo", "Ajuste de Inventario"] as const;
const MOTIVOS_INVENTARIO = ["Inventario Fisico", "Reconteo"] as const;

type AjusteMode = "baja" | "inventario";

interface AjusteBody {
  mode: AjusteMode;
  IdProducto: number;
  Cantidad: number;
  Motivo: string;
  Observacion?: string;
  /** Fecha local del cliente ("YYYY-MM-DD"); el servidor está en UTC. */
  FechaEmision: string;
}

/** Map baja motivo to TipoMovimiento ID */
function getTipoMovimientoForBaja(motivo: string): number {
  if (motivo === "Vencimiento") return TIPO_MOVIMIENTO.VENCIMIENTO; // 5
  return TIPO_MOVIMIENTO.MERMA_DANO; // 4 (Merma, Daño, Robo, Ajuste de Inventario)
}

// Listado de ajustes de inventario (tipos 3-6) del tenant/sucursal activos,
// filtrado por rango de fechas. Solo ADMIN/SUPERVISOR (igual que el POST).
export const GET = withAuth(
  async (req, { user }) => {
    const { searchParams } = new URL(req.url);
    const fechaInicio = searchParams.get("fechaInicio") ?? undefined;
    const fechaFin = searchParams.get("fechaFin") ?? undefined;
    const tipo = searchParams.get("tipo");
    const tipos = tipo ? [parseInt(tipo, 10)] : undefined;

    const data = await kardexService.getAjustes(
      user.idTenant,
      user.idNegocio,
      fechaInicio,
      fechaFin,
      tipos,
    );
    return NextResponse.json({ data });
  },
  { roles: PERMISOS.ADMINISTRACION },
);

export const POST = withAuth(
  async (req, { user }) => {
    const caja = await cajaService.getCajaAbierta(user.idTenant, user.idNegocio);
    if (!caja) {
      throw new ApiError(400, "No hay caja abierta");
    }

    const body: AjusteBody = await req.json();
    const { mode = "baja", IdProducto, Cantidad, Motivo, Observacion, FechaEmision } = body;

    if (!FechaEmision) {
      throw new ApiError(400, "FechaEmision requerida");
    }

    if (!IdProducto || IdProducto <= 0) {
      throw new ApiError(400, "Producto requerido");
    }

    // Validate motivo based on mode
    const validMotivos: readonly string[] = mode === "inventario" ? MOTIVOS_INVENTARIO : MOTIVOS_BAJA;
    if (!Motivo || !validMotivos.includes(Motivo)) {
      throw new ApiError(400, "Motivo no valido");
    }

    // Documento + item + movimiento + stock de la sucursal en una sola
    // transacción (RPC registrar_ajuste_stock). El stock anterior se lee ahí
    // con la fila bloqueada, y ahí se valida (insuficiente / sin diferencia).
    const { data, error } = await getSupabaseServer().rpc("registrar_ajuste_stock", {
      p_id_tenant: user.idTenant,
      p_id_negocio: user.idNegocio,
      p_id_usuario: user.id,
      p_id_producto: IdProducto,
      p_modo: mode,
      p_cantidad: Cantidad,
      // Inventario físico siempre es tipo 6; la baja depende del motivo.
      p_tipo_movimiento:
        mode === "inventario" ? TIPO_MOVIMIENTO.INVENTARIO_FISICO : getTipoMovimientoForBaja(Motivo),
      p_motivo: Motivo,
      p_observacion: Observacion ?? null,
      p_fecha_emision: FechaEmision,
    });

    if (error) throw new ApiError(500, error.message);

    const result = data as {
      ok: boolean; code?: number; error?: string;
      id?: number; stockAnterior?: number; stockNuevo?: number;
    };
    if (!result.ok) throw new ApiError(result.code ?? 400, result.error ?? "No se pudo registrar");

    return NextResponse.json(
      { data: { id: result.id, stockAnterior: result.stockAnterior, stockNuevo: result.stockNuevo } },
      { status: 201 },
    );
  },
  { roles: PERMISOS.ADMINISTRACION },
);
