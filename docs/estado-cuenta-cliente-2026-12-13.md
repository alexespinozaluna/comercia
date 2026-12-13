# Estado de cuenta del cliente (2026-12-13)

Página `/cliente/estado-cuenta/[id]`: todo el historial del cliente (ventas, abonos, saldo a
favor y pagos con saldo a favor) con **saldo acumulado**, del más reciente al más antiguo.
Tocar un movimiento abre `/venta-detalle/[id]`.

## Accesos
- Ficha del cliente (`/cliente/datos/[id]`): botón **"Estado de cuenta"** en el encabezado.
- Detalle de deuda (`/deuda-detalle/[idCliente]`): ícono de recibo en el encabezado
  (también para SUPERVISOR: es solo lectura).

## Reglas (por flags de `tipo-documento`, no por texto)
| Documento | Cargo | Abono | Efecto en el saldo |
|---|---|---|---|
| Venta a crédito (1, `bCredito`) | Total | — | sube lo que debe |
| Venta de contado (1) | Total | Total | ninguno (pagada al momento) |
| Abono (2) | — | Total | baja la deuda |
| Saldo a favor (4) | — | Total | queda a favor |
| Abono con saldo a favor (6) | Total | Total | ninguno (baja deuda y crédito a la vez) |
| Gasto (3), Ajuste (5) | no entran | | |

Saldo = cargos − abonos → **> 0 "Debe"** (rojo), **< 0 "A favor"** (violeta), **0 "Al día"**.
Equivale a *deuda pendiente − saldo a favor disponible*.

Los movimientos neutros (contado, pago con saldo a favor) se muestran en gris, sin signo.

## Datos
Sin API nueva: `GET /api/ventas?idCliente=N` **sin fechas** ahora devuelve el historial del
cliente (`getVentas`: con `idCliente > 0` filtra por cliente y solo aplica el rango si viene
`fechaIni`). Sin `idCliente` el comportamiento no cambia. Respeta tenant, sucursal activa y
`Estado = 1` (no incluye eliminadas).

## Código
- `construirEstadoCuenta(docs)` en `src/lib/reportes.ts` (+ tests en `reportes.test.ts`);
  comparte `ordenCronologico` con `construirMovimientos`.
- Página `src/app/cliente/estado-cuenta/[id]/page.tsx`.

## Pendiente / posibles mejoras
- Filtro por fechas con saldo inicial, exportar a PDF/Excel y compartir con el cliente.
