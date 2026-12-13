import { NextRequest, NextResponse } from "next/server";
import { linkPublicoService } from "@/services/link-publico-service";
import { documentoService } from "@/services/documento-service";
import { clienteService } from "@/services/cliente-service";
import { negocioService, negocioPublico } from "@/services/negocio-service";
import { entraEnEstadoCuenta } from "@/lib/reportes";

// Pública (sin auth): historial de cuenta del cliente referenciado por el token.
// Tenant y cliente salen del link validado en el servidor (sin fuga entre
// tenants). Abarca todas las sucursales, como el link de deuda.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params;
    const link = await linkPublicoService.validar(token);
    if (!link || link.TipoRecurso !== "estado_cuenta_cliente") {
      return NextResponse.json({ error: "Token inválido" }, { status: 404 });
    }

    const [cliente, docs, negocio] = await Promise.all([
      clienteService.getByIdWithDirecciones(link.IdRecurso, link.IdTenant),
      documentoService.getVentas("", "", false, link.IdRecurso, link.IdTenant),
      negocioService.getDefaultForTenant(link.IdTenant),
    ]);
    if (!cliente) {
      return NextResponse.json({ error: "Token inválido" }, { status: 404 });
    }

    // Endpoint anónimo: solo los documentos y campos que usa la vista.
    const movimientos = docs
      .filter((d) => entraEnEstadoCuenta(d.IdTipoDocumento))
      .map((d) => ({
        id: d.id,
        IdTipoDocumento: d.IdTipoDocumento,
        FechaEmision: d.FechaEmision,
        FechaCreacion: d.FechaCreacion,
        Total: d.Total,
        bCredito: d.bCredito,
        Concepto: d.Concepto,
        Descripcion: d.Descripcion,
        MetodoPago: d.MetodoPago ? { Nombre: d.MetodoPago.Nombre } : null,
      }));

    return NextResponse.json({
      data: {
        cliente: cliente.Nombre,
        negocio: negocio && negocioPublico(negocio),
        docs: movimientos,
      },
    });
  } catch (err) {
    console.error("GET /api/estado-cuenta/publica error:", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
