import { NextResponse } from "next/server";
import { withAuth, ApiError } from "@/lib/api-handler";
import { PERMISOS } from "@/lib/permisos";
import { documentoService } from "@/services/documento-service";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export const GET = withAuth(
  async (req, { user }) => {
    const { searchParams } = new URL(req.url);
    const fechaIni = searchParams.get("fechaIni") ?? "";
    const fechaFin = searchParams.get("fechaFin") ?? "";

    if (!FECHA.test(fechaIni) || !FECHA.test(fechaFin) || fechaIni > fechaFin) {
      throw new ApiError(400, "Rango de fechas inválido");
    }

    const data = await documentoService.getVentasDuplicadas(
      fechaIni,
      fechaFin,
      user.idTenant,
      user.idNegocio,
    );
    return NextResponse.json({ data });
  },
  { roles: PERMISOS.CUALQUIER_OPERADOR },
);
