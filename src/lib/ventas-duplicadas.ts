import { TipoDoc } from "@/lib/tipo-documento";
import type { Documento } from "@/types/database";

/** Ventas que coinciden en fecha de emisión, cliente, dirección y total. */
export interface GrupoDuplicado {
  clave: string;
  /** Ordenadas por id ascendente: la primera es la registrada antes. */
  ventas: Documento[];
}

/**
 * Agrupa las ventas (tipo 1) que parecen duplicadas y devuelve solo los grupos
 * con 2 o más. Las ventas sin cliente no se evalúan: en mostrador es normal que
 * se repitan montos el mismo día. Grupos más recientes primero.
 */
export function agruparVentasDuplicadas(docs: Documento[]): GrupoDuplicado[] {
  const porClave = new Map<string, Documento[]>();

  for (const doc of docs) {
    if (doc.IdTipoDocumento !== TipoDoc.VENTA || doc.IdCliente == null) continue;
    const clave = [
      doc.FechaEmision,
      doc.IdCliente,
      doc.IdClienteDireccion ?? "",
      doc.Total,
    ].join("|");
    const grupo = porClave.get(clave);
    if (grupo) grupo.push(doc);
    else porClave.set(clave, [doc]);
  }

  return [...porClave]
    .filter(([, ventas]) => ventas.length > 1)
    .map(([clave, ventas]) => ({ clave, ventas: ventas.sort((a, b) => a.id - b.id) }))
    .sort((a, b) => {
      const [x, y] = [a.ventas[0], b.ventas[0]];
      return y.FechaEmision.localeCompare(x.FechaEmision) || y.id - x.id;
    });
}
