import type { Documento } from "@/types/database";
import { linkPublicoService } from "@/services/link-publico-service";
import { documentoService } from "@/services/documento-service";
import { clienteService } from "@/services/cliente-service";
import { negocioService, negocioPublico } from "@/services/negocio-service";
import { entraEnEstadoCuenta, saldoActual } from "@/lib/reportes";
import { cuentasPorSucursal, mostrarDatosTransferencia, type CuentasSucursal } from "@/lib/datos-transferencia";

export interface EstadoCuentaPublico {
  cliente: string;
  negocio: ReturnType<typeof negocioPublico> | null;
  docs: Documento[];
  /** Cuentas para transferir: solo si el cliente debe (saldo a hoy > 0). */
  cuentas: CuentasSucursal[];
}

/**
 * Estado de cuenta del link público `estado_cuenta_cliente`, o null si el token
 * no es válido. Tenant y cliente salen del link validado (sin fuga entre
 * tenants); abarca todas las sucursales, como el link de deuda. Devuelve solo
 * los documentos y campos que usa la vista (endpoint anónimo). Las cuentas
 * para transferir salen de las sucursales de las ventas a crédito pendientes,
 * igual que en el link de deuda.
 */
export async function getEstadoCuentaPublico(token: string): Promise<EstadoCuentaPublico | null> {
  const link = await linkPublicoService.validar(token);
  if (!link || link.TipoRecurso !== "estado_cuenta_cliente") return null;

  const [cliente, todos, sucursales] = await Promise.all([
    clienteService.getByIdWithDirecciones(link.IdRecurso, link.IdTenant),
    documentoService.getVentas("", "", false, link.IdRecurso, link.IdTenant),
    negocioService.listByTenant(link.IdTenant),
  ]);
  if (!cliente) return null;

  const docs = todos.filter((d) => entraEnEstadoCuenta(d.IdTipoDocumento));
  const negocio = sucursales[0] ?? null;

  return {
    cliente: cliente.Nombre,
    negocio: negocio && negocioPublico(negocio),
    cuentas:
      saldoActual(docs) > 0
        ? cuentasPorSucursal(docs.filter(mostrarDatosTransferencia), sucursales)
        : [],
    docs: docs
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
