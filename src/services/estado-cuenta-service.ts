import type { Documento } from "@/types/database";
import { linkPublicoService } from "@/services/link-publico-service";
import { documentoService } from "@/services/documento-service";
import { clienteService } from "@/services/cliente-service";
import { negocioService, negocioPublico } from "@/services/negocio-service";
import { entraEnEstadoCuenta } from "@/lib/reportes";

export interface EstadoCuentaPublico {
  cliente: string;
  negocio: ReturnType<typeof negocioPublico> | null;
  docs: Documento[];
}

/**
 * Estado de cuenta del link público `estado_cuenta_cliente`, o null si el token
 * no es válido. Tenant y cliente salen del link validado (sin fuga entre
 * tenants); abarca todas las sucursales, como el link de deuda. Devuelve solo
 * los documentos y campos que usa la vista (endpoint anónimo).
 */
export async function getEstadoCuentaPublico(token: string): Promise<EstadoCuentaPublico | null> {
  const link = await linkPublicoService.validar(token);
  if (!link || link.TipoRecurso !== "estado_cuenta_cliente") return null;

  const [cliente, docs, negocio] = await Promise.all([
    clienteService.getByIdWithDirecciones(link.IdRecurso, link.IdTenant),
    documentoService.getVentas("", "", false, link.IdRecurso, link.IdTenant),
    negocioService.getDefaultForTenant(link.IdTenant),
  ]);
  if (!cliente) return null;

  return {
    cliente: cliente.Nombre,
    negocio: negocio && negocioPublico(negocio),
    docs: docs
      .filter((d) => entraEnEstadoCuenta(d.IdTipoDocumento))
      .map(
        (d) =>
          ({
            id: d.id,
            IdTipoDocumento: d.IdTipoDocumento,
            FechaEmision: d.FechaEmision,
            FechaCreacion: d.FechaCreacion,
            Total: d.Total,
            bCredito: d.bCredito,
            Concepto: d.Concepto,
            Descripcion: d.Descripcion,
            MetodoPago: d.MetodoPago ? { Nombre: d.MetodoPago.Nombre } : null,
          }) as Documento,
      ),
  };
}
