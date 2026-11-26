import {
  Documento,
  DocumentoItem,
  MetodoPago,
  TipoDocumento,
  ClienteDireccion,
  DeudaDetalle,
  DeudaResumen,
  SaldoFavorRow,
} from "@/types/database";
import { getSupabaseServer } from "@/lib/supabase-server";
import { auditCreate, auditUpdate } from "@/lib/audit";
import { TipoDoc } from "@/lib/tipo-documento";
import { toInputDate } from "@/lib/format";
import { traerTodo } from "@/lib/traer-todo";
import { agruparVentasDuplicadas, type GrupoDuplicado } from "@/lib/ventas-duplicadas";

const TABLE = "Documento";
const MAX_FIELD_LEN = 500;
const LOTE_IDS = 200;

/** Truncate a string to MAX_FIELD_LEN, return null if empty/null */
function truncateField(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > MAX_FIELD_LEN
    ? trimmed.substring(0, MAX_FIELD_LEN)
    : trimmed;
}

/** Build a clean JSONB object from a Documento for RPC calls (strips nested relations and id=0) */
/** Flags booleanos semánticos por los que se puede filtrar MetodoPago. */
type MetodoPagoFlags = Partial<Pick<MetodoPago, "bDeuda" | "bEfectivo">>;

/** Punto único de acceso a MetodoPago: métodos activos del tenant, filtrables
 * por flags (p. ej. { bDeuda: true } o { bEfectivo: true }). */
async function fetchMetodosPago(
  tenantId?: number,
  flags?: MetodoPagoFlags,
): Promise<MetodoPago[]> {
  let query = getSupabaseServer().from("MetodoPago").select("*");
  for (const [col, value] of Object.entries(flags ?? {})) {
    query = query.eq(col, value as boolean);
  }
  if (tenantId != null) {
    query = query.eq("IdTenant", tenantId).eq("Estado", 1);
  }
  const { data, error } = await query;
  if (error) throw new Error(`Error fetching MetodoPago: ${error.message}`);
  return (data ?? []) as MetodoPago[];
}

// Cache del id del método de deuda por tenant (catálogo casi inmutable).
const metodoDeudaCache = new Map<number, number | null>();

/** Id del método de deuda del tenant (bDeuda), o null si aún no existe. Se
 * identifica por el flag semántico bDeuda, no por el nombre (renombrable). */
async function resolveMetodoDeudaId(tenantId: number): Promise<number | null> {
  if (metodoDeudaCache.has(tenantId)) return metodoDeudaCache.get(tenantId)!;
  const [metodo] = await fetchMetodosPago(tenantId, { bDeuda: true });
  const id = metodo?.id ?? null;
  metodoDeudaCache.set(tenantId, id);
  return id;
}

function buildDocumentoJson(
  doc: Partial<Documento> & {
    FechaEmision: string;
    Total: number;
    bCredito: boolean;
  },
): Record<string, unknown> {
  return {
    FechaEmision: doc.FechaEmision,
    Descripcion: truncateField(doc.Descripcion),
    Concepto: truncateField(doc.Concepto),
    // Importe (bruto) lo recalcula el RPC desde los items; se incluye para el
    // audit. Descuento (≥ 0) sí lo lee el RPC para validar y persistir.
    Importe: doc.Importe ?? doc.Total,
    Descuento: doc.Descuento ?? 0,
    Total: doc.Total,
    bCredito: doc.bCredito,
    IdCliente: doc.IdCliente && doc.IdCliente !== 0 ? doc.IdCliente : null,
    IdClienteDireccion: doc.IdClienteDireccion ?? null,
    DireccionEntrega: doc.DireccionEntrega ?? null,
    IdTipoDocumento: doc.IdTipoDocumento ?? TipoDoc.VENTA,
    Saldo: doc.bCredito ? doc.Total : 0,
    IdMetodoPago: doc.IdMetodoPago ?? null,
  };
}

/**
 * Reshape de una fila de la vista `v_documento` (columnas planas Nom*) al
 * shape anidado que ya consume el frontend: Cliente / MetodoPago /
 * UsuarioCreacion / UsuarioModificacion como objetos `{ Nombre }`. Así la
 * vista reemplaza el embed de PostgREST sin tocar la UI. (Solo se expone
 * `Nombre`, que es lo único que la app lee de esos joins.)
 */
function reshapeVDocumento(row: Record<string, unknown>): Documento {
  const {
    NomCliente,
    NomMetodoPago,
    NomUsuarioCreacion,
    NomUsuarioModificacion,
    ...doc
  } = row as Record<string, unknown> & {
    NomCliente: string | null;
    NomMetodoPago: string | null;
    NomUsuarioCreacion: string | null;
    NomUsuarioModificacion: string | null;
  };
  return {
    ...doc,
    Cliente: NomCliente != null ? { Nombre: NomCliente } : null,
    MetodoPago: NomMetodoPago != null ? { Nombre: NomMetodoPago } : null,
    UsuarioCreacion: NomUsuarioCreacion != null ? { Nombre: NomUsuarioCreacion } : null,
    UsuarioModificacion: NomUsuarioModificacion != null ? { Nombre: NomUsuarioModificacion } : null,
  } as unknown as Documento;
}

/** Build a clean JSONB array from DocumentoItem[] for RPC calls */
function buildItemsJson(items: DocumentoItem[]): Record<string, unknown>[] {
  return items.map((item) => ({
    IdProducto: item.IdProducto,
    Descripcion: item.Descripcion,
    Cantidad: item.Cantidad,
    PrecioVenta: item.PrecioVenta,
    MontoAbono: item.MontoAbono ?? 0,
    Total: item.Total ?? item.Cantidad * item.PrecioVenta,
    IdDocumentoRef: item.IdDocumentoRef ?? null,
  }));
}

export const documentoService = {
  /** Get filtered sales list with client join */
  async getVentas(
    fechaIni: string,
    fechaFin: string,
    bCredito = false,
    idCliente = 0,
    tenantId?: number,
    id?: number,
    negocioId?: number | null,
  ): Promise<Documento[]> {
    // Lee la vista v_documento (joins ya resueltos como columnas Nom*) y
    // reshapea al shape anidado del frontend. Los filtros van sobre columnas
    // de Documento, todas presentes en la vista.
    let query = getSupabaseServer()
      .from("v_documento")
      .select("*")
      .order("FechaEmision", { ascending: false })
      .order("id", { ascending: false });

    if (tenantId != null) {
      query = query.eq("IdTenant", tenantId).eq("Estado", 1);
    }

    // Los ajustes (tipo 5: Baja/Inventario) son movimientos de inventario, no de
    // caja: viven en /producto/ajustes y NO deben listarse ni editarse aquí.
    query = query.neq("IdTipoDocumento", TipoDoc.AJUSTE);

    // Sucursal activa (si el token la trae); null → nivel cuenta.
    if (negocioId != null) {
      query = query.eq("IdNegocio", negocioId);
    }

    if (bCredito) {
      query = query.eq("bCredito", true).neq("Saldo", 0);
      if (id != null && id > 0) {
        query = query.eq("id", id);
      }
      if (idCliente > 0) {
        query = query.eq("IdCliente", idCliente);
      }
    } else {
      const fechaFinEnd = new Date(fechaFin + "T00:00:00");
      fechaFinEnd.setDate(fechaFinEnd.getDate() + 1);
      const fechaFinNext = toInputDate(fechaFinEnd);
      query = query
        .gte("FechaEmision", fechaIni)
        .lt("FechaEmision", fechaFinNext);
    }

    // Periodos largos (mes, año) pueden superar el tope de filas por respuesta.
    const { data, error } = await traerTodo((desde, hasta) => query.range(desde, hasta));
    if (error) throw new Error(`Error fetching ventas: ${error.message}`);
    return (data as Record<string, unknown>[]).map(reshapeVDocumento);
  },

  /**
   * Supuestas ventas duplicadas emitidas en el rango, cada una con su detalle.
   * Los items se piden solo para las ventas que quedaron en algún grupo.
   */
  async getVentasDuplicadas(
    fechaIni: string,
    fechaFin: string,
    tenantId: number,
    negocioId?: number | null,
  ): Promise<GrupoDuplicado[]> {
    const ventas = await this.getVentas(
      fechaIni, fechaFin, false, 0, tenantId, undefined, negocioId,
    );
    const grupos = agruparVentasDuplicadas(ventas);
    const ids = grupos.flatMap((g) => g.ventas.map((v) => v.id));

    const items: DocumentoItem[] = [];
    // Por lotes: la lista de ids viaja en la URL de la consulta.
    for (let i = 0; i < ids.length; i += LOTE_IDS) {
      const query = getSupabaseServer()
        .from("DocumentoItem")
        .select("*")
        .in("IdDocumento", ids.slice(i, i + LOTE_IDS))
        .eq("IdTenant", tenantId)
        .order("id");
      const { data, error } = await traerTodo((desde, hasta) => query.range(desde, hasta));
      if (error) throw new Error(`Error fetching DocumentoItem: ${error.message}`);
      items.push(...(data as DocumentoItem[]));
    }

    for (const venta of grupos.flatMap((g) => g.ventas)) {
      venta.DocumentoItem = items.filter((item) => item.IdDocumento === venta.id);
    }
    return grupos;
  },

  /** Get a single document with items, client and creator/modifier names. */
  async getVentaConItem(
    id: number,
    tenantId?: number,
    negocioId?: number | null,
  ): Promise<Documento | null> {
    let query = getSupabaseServer()
      .from(TABLE)
      .select(
        "*, Cliente(*), DocumentoItem(*), MetodoPago(Nombre), " +
          "UsuarioCreacion:SistemaUsuario!FK_Documento_UsuarioCreacion(Nombre), " +
          "UsuarioModificacion:SistemaUsuario!FK_Documento_UsuarioModificacion(Nombre)",
      )
      .eq("id", id);

    if (tenantId != null) {
      query = query.eq("IdTenant", tenantId).eq("Estado", 1);
    }

    if (negocioId != null) {
      query = query.eq("IdNegocio", negocioId);
    }

    const { data, error } = await query.single();

    if (error) {
      if (error.code === "PGRST116") return null;
      throw new Error(`Error fetching documento: ${error.message}`);
    }
    return data as unknown as Documento;
  },

  /**
   * Save a sale with items — create or update, fully atomic via a single RPC.
   *
   * `idDocumento` null/0 → create (items go in p_items); > 0 → update, where the
   * diff is computed here against `originalItemIds` (the item ids the sale had
   * when it loaded) and the current `items`. The whole insert/update/delete runs
   * inside one PostgreSQL transaction, so a network error or concurrent change
   * can no longer leave the sale half-saved.
   */
  async guardarVentaConItems(
    idDocumento: number | null,
    doc: Partial<Documento> & {
      FechaEmision: string;
      Total: number;
      bCredito: boolean;
    },
    items: DocumentoItem[],
    originalItemIds: number[],
    idTenant: number,
    idUsuario: number,
    idNegocio: number | null = null,
  ): Promise<Documento> {
    const docJson = buildDocumentoJson(doc);

    // Venta a crédito → método "Deuda" (no lleva forma de pago real). Si la
    // migración aún no creó el método, queda null y el reporte cae en "NINGUNO".
    if (doc.bCredito) {
      docJson.IdMetodoPago = await resolveMetodoDeudaId(idTenant);
    }

    const isNew = !idDocumento || idDocumento <= 0;

    const toDeleteIds = isNew
      ? []
      : originalItemIds.filter((oid) => !items.some((i) => i.id === oid));
    const toUpdate = isNew ? [] : items.filter((i) => i.id && i.id > 0);
    const toAdd = isNew ? [] : items.filter((i) => !i.id || i.id <= 0);

    // Audit: viaja dentro del JSON. INSERT → auditCreate; UPDATE → auditUpdate.
    const docPayload = isNew
      ? auditCreate(idUsuario, docJson)
      : auditUpdate(idUsuario, docJson);

    const { data, error } = await getSupabaseServer().rpc(
      "guardar_venta_con_items",
      {
        p_id_documento: isNew ? 0 : idDocumento,
        p_documento: docPayload,
        p_items: isNew
          ? buildItemsJson(items).map((it) => auditCreate(idUsuario, it))
          : [],
        p_items_to_delete:
          !isNew && toDeleteIds.length > 0 ? toDeleteIds : null,
        p_items_to_update:
          !isNew && toUpdate.length > 0
            ? toUpdate.map((item) =>
                auditUpdate(idUsuario, {
                  id: item.id,
                  IdProducto: item.IdProducto,
                  Descripcion: item.Descripcion,
                  Cantidad: item.Cantidad,
                  PrecioVenta: item.PrecioVenta,
                  MontoAbono: item.MontoAbono ?? 0,
                  Total: item.Total ?? item.Cantidad * item.PrecioVenta,
                  IdDocumentoRef: item.IdDocumentoRef ?? null,
                }),
              )
            : null,
        p_items_to_add:
          !isNew && toAdd.length > 0
            ? buildItemsJson(toAdd).map((it) => auditCreate(idUsuario, it))
            : null,
        p_id_tenant: idTenant,
        p_id_negocio: idNegocio,
      },
    );

    if (error) throw new Error(`Error guardando venta: ${error.message}`);
    const result = data as { ok?: boolean; error?: string } | Documento;
    if ((result as { error?: string }).error)
      throw new Error((result as { error?: string }).error);
    return data as Documento;
  },

  /**
   * Register a payment (abono) over debts — atomic, FIFO distribution server-side.
   *
   * `tipo` 1 → pay a single sale (`id` = IdDocumento); 2 → pay all of a client's
   * debts (`id` = IdCliente). Uses the RPC `registrar_abono_multi_item`: covers
   * debts oldest-first, validates the amount against the real pending balance,
   * and creates ONE Documento (the payment) with one DocumentoItem per debt
   * (IdDocumentoRef) inside a single transaction. The DB trigger then recomputes
   * each sale's Saldo/TotalAbono. `abonos` returns the single payment's id (array
   * kept for the caja link). A payment over several debts (multi-item) is
   * delete-only, not editable. The legacy `registrar_abono` (one Documento per
   * debt, 1:1) is left intact in the DB for rollback but no longer called.
   */
  async registrarAbono(
    tipo: number,
    id: number,
    monto: number,
    fecha: string,
    concepto: string | null,
    idMetodoPago: number | null,
    idTenant: number,
    idUsuario: number,
    idNegocio: number | null = null,
  ): Promise<{ ok: boolean; abonos: number[]; no_distribuido: number }> {
    const { data, error } = await getSupabaseServer().rpc("registrar_abono_multi_item", {
      p_tipo: tipo,
      p_id: id,
      p_monto: monto,
      p_fecha: fecha,
      p_concepto: concepto,
      p_id_metodo_pago: idMetodoPago,
      p_id_tenant: idTenant,
      p_id_usuario: idUsuario,
      p_id_negocio: idNegocio,
    });

    if (error) throw new Error(error.message);
    return data as { ok: boolean; abonos: number[]; no_distribuido: number };
  },

  /**
   * Edit an existing payment (abono) — atomic. Only for single-debt abonos
   * (1 item), the 1:1 model produced by registrarAbono. The RPC validates the
   * new amount against the referenced sale's available balance (its Total minus
   * payments from other abono documents) and the DB trigger recomputes the
   * sale's Saldo/TotalAbono.
   */
  async modificarAbono(
    idAbono: number,
    monto: number,
    fecha: string,
    concepto: string | null,
    idMetodoPago: number | null,
    idTenant: number,
    idUsuario: number,
  ): Promise<{ ok: boolean; id_venta: number }> {
    const { data, error } = await getSupabaseServer().rpc("modificar_abono", {
      p_id_abono: idAbono,
      p_monto: monto,
      p_fecha: fecha,
      p_concepto: concepto,
      p_id_metodo_pago: idMetodoPago,
      p_id_tenant: idTenant,
      p_id_usuario_modificacion: idUsuario,
    });

    if (error) throw new Error(error.message);
    const result = data as { ok?: boolean; error?: string; id_venta?: number };
    if (result?.error) throw new Error(result.error);
    return result as { ok: boolean; id_venta: number };
  },

  /**
   * Elimina FÍSICAMENTE un abono (Documento tipo 2).
   *
   * Se borra en duro (no soft-delete) a propósito: el FK
   * DocumentoItem.IdDocumento → Documento(id) es ON DELETE CASCADE, así que al
   * borrar el Documento se borran sus DocumentoItem, y cada DELETE de item
   * dispara fn_actualizar_saldo_total_abono (rama OLD.IdDocumentoRef) que
   * recalcula Saldo/TotalAbono de la venta referenciada. De este modo el saldo
   * se restaura siempre, sin depender de que el trigger filtre por Estado.
   */
  async eliminarAbono(idAbono: number, idTenant: number): Promise<void> {
    const { data: abono, error: fetchErr } = await getSupabaseServer()
      .from(TABLE)
      .select("id, IdTipoDocumento")
      .eq("id", idAbono)
      .eq("IdTenant", idTenant)
      .single();

    if (fetchErr || !abono) throw new Error("Abono no encontrado");
    // tipo 2 = abono normal · tipo 6 = abono con saldo a favor. Ambos se borran
    // físicamente: la cascada elimina los items y el trigger restaura el Saldo
    // de las deudas (y del crédito tipo 4, en el caso del tipo 6).
    const tipo = (abono as { IdTipoDocumento: number }).IdTipoDocumento;
    if (tipo !== 2 && tipo !== 6) {
      throw new Error("El documento no es un abono");
    }

    const { error } = await getSupabaseServer()
      .from(TABLE)
      .delete()
      .eq("id", idAbono)
      .eq("IdTenant", idTenant)
      .eq("IdTipoDocumento", tipo);

    if (error) throw new Error(`Error eliminando abono: ${error.message}`);
  },

  /** Get deleted sales ( Estado = 0 ) with client join + creador */
  async getVentasEliminadas(tenantId?: number, negocioId?: number | null): Promise<Documento[]> {
    let query = getSupabaseServer()
      .from(TABLE)
      .select(
        "*, Cliente(*), " +
          "UsuarioCreacion:SistemaUsuario!FK_Documento_UsuarioCreacion(Nombre)",
      )
      .order("FechaEmision", { ascending: false })
      .order("id", { ascending: false });

    if (tenantId != null) {
      query = query.eq("IdTenant", tenantId).eq("Estado", 0);
    }

    // Igual que getVentas: los ajustes (tipo 5) no pertenecen al flujo de ventas.
    query = query.neq("IdTipoDocumento", TipoDoc.AJUSTE);

    if (negocioId != null) {
      query = query.eq("IdNegocio", negocioId);
    }

    const { data, error } = await query;
    if (error)
      throw new Error(`Error fetching ventas eliminadas: ${error.message}`);
    return (data ?? []) as unknown as Documento[];
  },

  /** Get client addresses */
  async getClienteDirecciones(
    idCliente: number,
    tenantId?: number,
  ): Promise<ClienteDireccion[]> {
    let query = getSupabaseServer()
      .from("ClienteDireccion")
      .select("*")
      .eq("IdCliente", idCliente);

    if (tenantId != null) {
      query = query.eq("IdTenant", tenantId).eq("Estado", 1);
    }

    const { data, error } = await query;
    if (error)
      throw new Error(`Error fetching ClienteDireccion: ${error.message}`);
    return (data ?? []) as ClienteDireccion[];
  },

  /**
   * Saldos a favor activos (Documento tipo 4 con Saldo > 0). Devuelve filas
   * ligeras {IdCliente, Saldo} para agregar por cliente en el front.
   */
  async getSaldosFavor(
    tenantId: number,
    negocioId?: number | null,
    idCliente?: number,
  ): Promise<SaldoFavorRow[]> {
    let query = getSupabaseServer()
      .from(TABLE)
      .select("id, IdCliente, Total, Saldo, FechaEmision, IdCaja, Cliente(Nombre)")
      .eq("IdTipoDocumento", TipoDoc.SALDO_FAVOR)
      .eq("Estado", 1)
      .gt("Saldo", 0)
      .eq("IdTenant", tenantId)
      .order("FechaEmision", { ascending: false })
      .order("id", { ascending: false });

    if (negocioId != null) {
      query = query.eq("IdNegocio", negocioId);
    }
    if (idCliente != null && idCliente > 0) {
      query = query.eq("IdCliente", idCliente);
    }

    const { data, error } = await query;
    if (error) throw new Error(`Error fetching saldos a favor: ${error.message}`);
    return (data ?? []) as unknown as SaldoFavorRow[];
  },

  /**
   * Edita el MONTO de un saldo a favor (tipo 4). Solo si NO fue utilizado
   * (Saldo == Total). El trigger trg_bloquear_caja_cerrada impide hacerlo si su
   * caja está cerrada. Al no estar usado, Saldo = Total.
   */
  async editarSaldoFavor(
    id: number,
    monto: number,
    idTenant: number,
    idUsuario: number,
  ): Promise<void> {
    const { data: doc, error: fetchErr } = await getSupabaseServer()
      .from(TABLE)
      .select("id, IdTipoDocumento, Total, Saldo")
      .eq("id", id)
      .eq("IdTenant", idTenant)
      .single();

    if (fetchErr || !doc) throw new Error("Saldo a favor no encontrado");
    const d = doc as { IdTipoDocumento: number; Total: number; Saldo: number };
    if (d.IdTipoDocumento !== TipoDoc.SALDO_FAVOR) throw new Error("El documento no es un saldo a favor");
    if (Math.abs(d.Total - d.Saldo) >= 0.01) {
      throw new Error("No se puede editar: el saldo a favor ya fue utilizado");
    }

    const { error } = await getSupabaseServer()
      .from(TABLE)
      .update(auditUpdate(idUsuario, { Total: monto, Saldo: monto }))
      .eq("id", id)
      .eq("IdTenant", idTenant)
      .eq("IdTipoDocumento", TipoDoc.SALDO_FAVOR);

    if (error) throw new Error(`Error editando saldo a favor: ${error.message}`);
  },

  /**
   * Elimina (borrado físico) un saldo a favor (tipo 4). Solo si NO fue utilizado.
   * El trigger trg_bloquear_caja_cerrada impide hacerlo si su caja está cerrada.
   */
  async eliminarSaldoFavor(id: number, idTenant: number): Promise<void> {
    const { data: doc, error: fetchErr } = await getSupabaseServer()
      .from(TABLE)
      .select("id, IdTipoDocumento, Total, Saldo")
      .eq("id", id)
      .eq("IdTenant", idTenant)
      .single();

    if (fetchErr || !doc) throw new Error("Saldo a favor no encontrado");
    const d = doc as { IdTipoDocumento: number; Total: number; Saldo: number };
    if (d.IdTipoDocumento !== TipoDoc.SALDO_FAVOR) throw new Error("El documento no es un saldo a favor");
    if (Math.abs(d.Total - d.Saldo) >= 0.01) {
      throw new Error("No se puede eliminar: el saldo a favor ya fue utilizado");
    }

    const { error } = await getSupabaseServer()
      .from(TABLE)
      .delete()
      .eq("id", id)
      .eq("IdTenant", idTenant)
      .eq("IdTipoDocumento", TipoDoc.SALDO_FAVOR);

    if (error) throw new Error(`Error eliminando saldo a favor: ${error.message}`);
  },

  /**
   * Consume saldo a favor de un cliente para pagar sus deudas (FIFO). Crea un
   * Documento tipo 6 (sin caja/ingreso) y decrementa el crédito disponible.
   */
  async aplicarSaldoFavor(
    tipo: number,
    id: number,
    monto: number,
    fecha: string,
    concepto: string | null,
    idTenant: number,
    idUsuario: number,
    idNegocio: number | null = null,
  ): Promise<{ ok: boolean; doc_id: number | null; aplicado: number }> {
    const { data, error } = await getSupabaseServer().rpc("aplicar_saldo_favor", {
      p_tipo: tipo,
      p_id: id,
      p_monto: monto,
      p_fecha: fecha,
      p_concepto: concepto,
      p_id_tenant: idTenant,
      p_id_usuario: idUsuario,
      p_id_negocio: idNegocio,
    });

    if (error) throw new Error(error.message);
    return data as { ok: boolean; doc_id: number | null; aplicado: number };
  },

  /** Métodos de pago seleccionables (excluye el de deuda, bDeuda: no es una forma
   * de pago, solo etiqueta las ventas a crédito en reportes). */
  async getMetodoPago(tenantId?: number): Promise<MetodoPago[]> {
    return fetchMetodosPago(tenantId, { bDeuda: false });
  },

  /** Catálogo global de tipos de documento (no depende de tenant). */
  async getTipoDocumento(): Promise<TipoDocumento[]> {
    const { data, error } = await getSupabaseServer()
      .from("TipoDocumento")
      .select("*")
      .eq("Estado", 1)
      .order("Orden");
    if (error) throw new Error(`Error fetching TipoDocumento: ${error.message}`);
    return (data ?? []) as TipoDocumento[];
  },

  /**
   * Detalle de deudas activas (vista `v_deuda_detalle`).
   * Filtra por tenant siempre; si se pasa idCliente, filtra solo ese cliente.
   */
  async getDeudaDetalle(
    tenantId: number,
    idCliente?: number,
    negocioId?: number | null,
  ): Promise<DeudaDetalle[]> {
    let query = getSupabaseServer()
      .from("v_deuda_detalle")
      .select("*")
      .eq("IdTenant", tenantId)
      .order("FechaHora", { ascending: false })
      .order("id", { ascending: false });

    if (idCliente != null) {
      query = query.eq("IdCliente", idCliente);
    }

    // Sucursal activa; null (p.ej. link público) → todas las sucursales.
    if (negocioId != null) {
      query = query.eq("IdNegocio", negocioId);
    }

    const { data, error } = await query;
    if (error)
      throw new Error(`Error fetching v_deuda_detalle: ${error.message}`);
    return (data ?? []) as DeudaDetalle[];
  },

  /**
   * Resumen de deudas agrupado por cliente (función `fn_deuda_resumen`).
   * Ya viene ordenado por monto pendiente DESC desde la BD.
   */
  async getDeudaResumen(tenantId: number, negocioId?: number | null): Promise<DeudaResumen[]> {
    const { data, error } = await getSupabaseServer().rpc("fn_deuda_resumen", {
      p_id_tenant: tenantId,
      p_id_negocio: negocioId ?? null,
    });
    if (error)
      throw new Error(`Error calling fn_deuda_resumen: ${error.message}`);
    return (data ?? []) as DeudaResumen[];
  },

  /**
   * Vincula uno o varios documentos a una caja (para arqueo). Filtra por
   * tenant por seguridad y solo actualiza filas activas.
   */
  async setIdCaja(
    idDocumento: number | number[],
    idCaja: number,
    tenantId: number,
    idUsuario: number,
  ): Promise<void> {
    const ids = Array.isArray(idDocumento) ? idDocumento : [idDocumento];
    if (ids.length === 0) return;
    const { error } = await getSupabaseServer()
      .from(TABLE)
      .update(auditUpdate(idUsuario, { IdCaja: idCaja }))
      .in("id", ids)
      .eq("IdTenant", tenantId)
      .eq("Estado", 1);
    if (error) throw new Error(`Error vinculando IdCaja: ${error.message}`);
  },

  /**
   * Corrige el método de pago de un documento (cuando se marcó el equivocado).
   * Update de UN solo campo (IdMetodoPago), auditado; no toca items ni saldos.
   *
   * Reglas (server-side):
   *   * El método destino debe existir, ser del tenant y NO ser "Deuda"
   *     (bDeuda) — la deuda es un placeholder de ventas a crédito, no una
   *     forma de pago seleccionable.
   *   * El documento debe ser elegible: NO crédito y tipo ∉ {Ajuste,
   *     Abono con saldo a favor} — esos no llevan método real.
   *   * Solo mientras la caja del documento siga abierta (idCajaAbierta):
   *     cambiar el método re-categoriza el arqueo/reporte por método.
   */
  async actualizarMetodoPago(
    id: number,
    idMetodoPago: number,
    tenantId: number,
    idUsuario: number,
    negocioId: number | null = null,
    idCajaAbierta: number | null = null,
  ): Promise<void> {
    // 1. Método destino válido (del tenant, activo, no Deuda)
    const metodos = await fetchMetodosPago(tenantId, { bDeuda: false });
    if (!metodos.some((m) => m.id === idMetodoPago)) {
      throw new Error("Método de pago inválido");
    }

    // 2. Documento elegible + caja aún abierta
    const { data: doc, error: fetchErr } = await getSupabaseServer()
      .from(TABLE)
      .select("IdTipoDocumento, bCredito, IdCaja")
      .eq("id", id)
      .eq("IdTenant", tenantId)
      .eq("Estado", 1)
      .single();
    if (fetchErr || !doc) throw new Error("Documento no encontrado");
    const d = doc as { IdTipoDocumento: number; bCredito: boolean; IdCaja: number | null };

    const elegible =
      !d.bCredito &&
      d.IdTipoDocumento !== TipoDoc.AJUSTE &&
      d.IdTipoDocumento !== TipoDoc.ABONO_FAVOR;
    if (!elegible) {
      throw new Error("Este documento no permite corregir el método de pago");
    }
    if (d.IdCaja != null && idCajaAbierta != null && d.IdCaja !== idCajaAbierta) {
      throw new Error("La caja del documento ya no está abierta");
    }

    // 3. Update de un solo campo, auditado, aislado por tenant/sucursal
    let query = getSupabaseServer()
      .from(TABLE)
      .update(auditUpdate(idUsuario, { IdMetodoPago: idMetodoPago }))
      .eq("id", id)
      .eq("IdTenant", tenantId)
      .eq("Estado", 1);
    if (negocioId != null) query = query.eq("IdNegocio", negocioId);
    const { error } = await query;
    if (error) throw new Error(`Error actualizando método de pago: ${error.message}`);
  },
};
