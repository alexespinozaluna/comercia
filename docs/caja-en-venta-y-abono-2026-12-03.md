# Caja en la misma transacción que la venta y el abono

**Fecha:** 2026-12-03 · **Estado:** implementado; **falta aplicar la migración**
`supabase/migrations/20261203050000_caja_en_venta_y_abono.sql`, **antes** que el código.

## Problema

Al crear una venta o un abono, la ruta llamaba a la RPC (`guardar_venta_con_items` o
`registrar_abono_multi_item`) y **después** hacía otro UPDATE (`setIdCaja`) para ponerle
`IdCaja`. Si ese segundo paso fallaba:

- el documento **ya estaba guardado**, pero sin caja, así que quedaba fuera del arqueo;
- el usuario recibía un error y, al reintentar, **la venta quedaba duplicada**.

Pasaba en `api/ventas` (POST), `api/ventas/[id]` (PUT al crear) y `api/abonos` (POST).
Al 2026-12-03 no había documentos de la app sin caja: los 51 activos sin caja
(jul–sep 2026) son todos de la app MAUI. Era un riesgo latente, no un problema en los datos.

## Solución

El `IdCaja` se inserta **junto con el documento**, en la misma transacción:

| RPC | Cambio |
|---|---|
| `guardar_venta_con_items` | Lee `p_documento->>'IdCaja'` en el INSERT (solo al crear; al modificar no lo toca). **Misma firma.** |
| `registrar_abono_multi_item` | Nuevo parámetro `p_id_caja BIGINT DEFAULT NULL` al final. Como cambia la firma, se hace DROP de la versión anterior. |

En TypeScript:
- `buildDocumentoJson` incluye `IdCaja`.
- `registrarAbono(..., idCaja)` lo pasa a la RPC.
- Las tres rutas envían la caja activa.
- Se eliminó `documentoService.setIdCaja`, que quedó sin uso.

## Orden de despliegue

1. **Primero la migración.** Es compatible con el código anterior: si no se envía la
   caja, queda NULL y el `setIdCaja` del código viejo la completa como antes.
2. **Después el código.** Si el código nuevo llega antes que la migración, la RPC vieja
   ignora el `IdCaja` (las ventas quedan sin caja) y la llamada del abono falla, porque
   la función con `p_id_caja` no existe.

## Prueba

Hacer una venta y un abono con la caja abierta: los dos deben aparecer en el arqueo de
esa caja.
