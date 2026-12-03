# Ajustes de stock y eliminar/restaurar venta en transacción + retiro de código muerto

**Fecha:** 2026-12-03 · **Estado:** implementado; **falta aplicar la migración**
`supabase/migrations/20261203030000_ajuste_stock_y_estado_venta_rpc.sql`

Se sigue el mismo patrón que [borrado-cliente-transaccional-2026-12-03.md](borrado-cliente-transaccional-2026-12-03.md):
las escrituras de varias tablas van en una RPC transaccional y la ruta queda en
autenticación, validación y `.rpc()`.

## 1. Ajustes de stock: `registrar_ajuste_stock`

### Antes
`POST /api/ajustes` hacía 4 escrituras por separado: `Documento`, `DocumentoItem`,
`ProductoMovimiento` y `ProductoStock`.
- **No era atómico.** Si fallaba el movimiento o el stock, quedaba una baja sin su
  movimiento de kardex, o un kardex sin el cambio de stock.
- **Había una carrera con las ventas.** El stock se leía en la ruta y se escribía como
  valor absoluto. Si se registraba una venta entre la lectura y la escritura, su descuento
  se perdía.

### Ahora
La RPC hace todo en una transacción:
1. Valida el producto y bloquea la fila de stock de la sucursal (`FOR UPDATE`).
2. Valida que haya stock suficiente o que exista diferencia en el inventario.
3. Inserta el documento, el item y el movimiento, y actualiza el stock.

- La ruta solo valida el motivo y la caja abierta, y elige el tipo de movimiento.
- Se quitó el respaldo antiguo para cuando la sesión no traía sucursal (escribía en
  `Producto.Cantidad`). Con la Fase 3d la sucursal es obligatoria, así que ya no aplica.
- La respuesta devuelve `{ id, stockAnterior, stockNuevo }`, que es lo que usa el
  formulario. Se quitaron `operacion`, `tipoMovimiento` y `cantidadMovimiento` porque
  nadie los usaba, y con ellos la consulta extra a `TipoMovimiento`.
- El trigger de stock **no** actúa al insertar items de ajuste (tipo 5); por eso la RPC
  escribe el movimiento y el stock. Cuando se anula o se borra un ajuste, el trigger sigue
  revirtiendo el stock como antes (`20260609000000`).

## 2. Eliminar y restaurar venta: `cambiar_estado_venta`

### Antes
`DELETE` y `POST` (restaurar) en `/api/ventas/[id]` cambiaban el estado de los items y
del documento en dos llamadas separadas. Si fallaban los items, el error solo quedaba en
el log y el documento cambiaba igual. Podía quedar una venta eliminada con items activos,
o al revés, y con el stock desalineado, porque el trigger de stock actúa sobre los items.

### Ahora
Una sola RPC, con `p_estado` 0 para eliminar y 1 para restaurar, hace todo en una
transacción:
1. Bloquea el documento (`FOR UPDATE`), lo que la serializa con un abono que se registre
   al mismo tiempo.
2. Al eliminar, aplica los mismos controles que antes: no se pueden eliminar ajustes ni
   documentos con abonos.
3. Actualiza los items y luego el documento.

Las dos rutas comparten un helper `cambiarEstadoVenta()` (DRY).

## 3. Código muerto retirado

Se eliminaron `src/services/supabase-service.ts` y su test. Tenía `add`, `update` y
`deleteItem` genéricos, que operaban por `id` **sin filtrar por tenant**. Solo los usaba
`productoService.add/update/delete`, que no tenía llamadas, y `cleanJsonId` solo lo usaba
`add`. Estaba señalado en `auditoria-cumplimiento-reglas-2026-06-10.md` §2.5 y en
`auditoria-solid-dry-2026-06-13.md`.

## Fecha de emisión local (corregido)

La `FechaEmision` del ajuste era la fecha **UTC** del servidor (`new Date().toISOString()` y
después `NOW()`). Un ajuste hecho de noche en Chile (después de las ~21:00) quedaba con la
fecha del día siguiente. **Corregido** en `20261203040000_ajuste_stock_fecha_local.sql`:
- El formulario envía `FechaEmision: toInputDate()`, igual que gastos y abonos.
- La ruta la exige.
- La RPC la recibe en `p_fecha_emision`.

El kardex (`ProductoMovimiento.Fecha`) sigue con `NOW()`: es un instante y se muestra en
hora local. Había 2 ajustes y ninguno quedó con la fecha corrida, así que no hubo datos
que corregir.

## Despliegue

1. Aplicar la migración **antes** de desplegar el código. Si no, ajustes, eliminar venta
   y restaurar venta fallan con 500 porque las funciones no existen.
2. Probar manualmente:
   - **Baja de stock:** el stock baja y el kardex muestra el movimiento.
   - **Inventario físico:** el stock pasa a lo contado. Con el mismo valor que el stock
     actual, muestra "No hay diferencia".
   - **Eliminar una venta sin abonos:** desaparece y el stock vuelve.
   - **Eliminar una venta con abonos:** muestra "tiene abonos registrados".
   - **Restaurar desde Papelera:** la venta vuelve y el stock se descuenta de nuevo.
