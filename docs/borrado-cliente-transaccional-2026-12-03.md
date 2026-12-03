# Borrado de cliente transaccional y permiso del botón

**Fecha:** 2026-12-03 · **Estado:** implementado; **falta aplicar la migración**
`supabase/migrations/20261203000000_eliminar_cliente_con_direcciones.sql`

## Problemas (diagnóstico del 2026-07-12)

`DELETE /api/clientes/[id]` hacía 3 llamadas PostgREST sueltas, cada una en su propia
transacción:

1. Verificaba que el cliente no tuviera documentos activos.
2. Hacía el soft-delete de las direcciones (`Estado = 0`).
3. Hacía el soft-delete del cliente.

| # | Problema | Efecto |
|---|---|---|
| 1 | No era atómico | Un fallo a mitad dejaba el cliente borrado con direcciones activas, o al revés |
| 2 | Se perdía el error de las direcciones (`console.error` sin `throw`) | El cliente se borraba igual y nadie se enteraba |
| 3 | Había una carrera entre la verificación y el borrado | Se podía registrar una venta justo después de la verificación y borrar el cliente con un documento activo |
| 4 | El botón "Eliminar cliente" no revisaba el rol | Todos los roles lo veían y recibían 403. Solo ADMIN puede borrar (SUPERVISOR es solo lectura) |
| 5 | El mensaje de error era genérico | "Error al eliminar cliente" ocultaba el motivo real, por ejemplo "tiene documentos activos" |

## Solución

### RPC `eliminar_cliente_con_direcciones(p_id_cliente, p_id_tenant, p_id_usuario)`

Sigue la convención de que todo guardado maestro-detalle va en una RPC transaccional,
igual que `guardar_cliente_con_direcciones`:

- Bloquea el cliente con `FOR UPDATE`. Al registrar una venta, la FK
  `Documento.IdCliente` toma `FOR KEY SHARE` sobre esa misma fila, así que la venta y el
  borrado no pueden pasar al mismo tiempo y se elimina la carrera.
- Verifica los documentos activos, después hace el soft-delete de las direcciones y luego
  el del cliente. O se hace todo o no se hace nada.
- Devuelve `{ ok, code, error }`: **404** si el cliente no existe y **400** si tiene
  documentos activos.
- Guarda la auditoría (`IdUsuarioModificacion`, `FechaModificacion`) en las dos tablas.

### Ruta

`DELETE` queda reducida a autenticación, la llamada `.rpc()` y la traducción del
resultado a `ApiError`. El permiso no cambia: `PERMISOS.ADMINISTRACION`, y `withAuth`
bloquea al SUPERVISOR.

### UI (`src/app/cliente/datos/[id]/page.tsx`)

- Hay un helper nuevo, `puedeEscribir(rol, grupo)`, en `src/lib/permisos.ts`. Aplica la
  misma regla que `withAuth` (el rol está en el grupo y no es de solo lectura). La
  pantalla reutiliza el mismo grupo `PERMISOS` que la ruta, así que la regla vive en un
  solo lugar.
- El botón se muestra solo si `puedeEscribir(rol, PERMISOS.ADMINISTRACION)`, que en la
  práctica es solo ADMIN.
- El error usa `toastError(err, ...)`, que muestra el mensaje que manda el servidor.

## También en este cambio: "Deuda pagada" en la lista de ventas

Una venta a crédito saldada con abonos (`bCredito && Saldo === 0`) ahora muestra
**"Deuda pagada"** y no "Deuda". Usa el color de marca de "Deuda" pero solo con borde,
sin relleno (`TONO.deudaPagada`), para que se vea de la misma familia y saldada.
"Pagado" (verde) y "Abono" (azul cielo) usan el mismo estilo con borde: el borde marca
lo ya pagado y el relleno de "Deuda" queda solo para lo pendiente. La etiqueta está en `lib/terminologia.ts`
(`ventaDeudaPagada`) y el caso se agregó en `estiloDocumento()` de `venta-list-item.tsx`.
Ver [lista-ventas-fecha-relativa-abono-ticket-2026-12-03.md](lista-ventas-fecha-relativa-abono-ticket-2026-12-03.md).

## Despliegue

1. Aplicar la migración `20261203000000_eliminar_cliente_con_direcciones.sql` **antes**
   de desplegar el código. Si no, `DELETE /api/clientes/[id]` falla con 500 porque la
   función no existe.
2. Probar manualmente:
   - Un cliente sin documentos se elimina y sus direcciones quedan con `Estado = 0`.
   - Un cliente con una venta activa muestra "tiene documentos activos".
   - Con CAJERO o SUPERVISOR el botón no aparece.
