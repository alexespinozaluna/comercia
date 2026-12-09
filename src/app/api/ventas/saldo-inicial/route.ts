import { NextResponse } from "next/server";
import { withAuth, ApiError } from "@/lib/api-handler";
import { PERMISOS } from "@/lib/permisos";
import { documentoService } from "@/services/documento-service";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Saldo de la cartola antes de `fecha` (ingresos − salidas acumulados). */
export const GET = withAuth(
  async (req, { user }) => {
    const fecha = new URL(req.url).searchParams.get("fecha") ?? "";
    if (!FECHA.test(fecha)) throw new ApiError(400, "Fecha inválida");

    const data = await documentoService.getSaldoInicialCartola(fecha, user.idTenant, user.idNegocio);
    return NextResponse.json({ data });
  },
  { roles: PERMISOS.CUALQUIER_OPERADOR },
);
