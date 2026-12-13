# Estado de cuenta del cliente (2026-12-13)

Página `/cliente/estado-cuenta/[id]`: ventas, abonos, saldo a favor y pagos con saldo a favor
del cliente en el periodo elegido, con **saldo acumulado**, del más reciente al más antiguo.

## Filtro por fechas y saldo anterior
- Mismo `DateFilterBar` que los reportes (Día/Semana/Mes/Año/Rango); por defecto **el año actual**.
- Se carga **todo el historial una sola vez** y el periodo se filtra en memoria: lo anterior al
  periodo forma el **Saldo anterior** (sin otra consulta ni RPC) y lo posterior no entra.
- Resumen: Saldo anterior · Cargos · Pagos · Debe/A favor/Al día.

## Exportar
Botones **Excel** (CSV) y **PDF**, iguales a los de "Movimientos". Columnas: Fecha, Tipo,
Descripción, Método, Cargo, Abono, Saldo (con signo: positivo = debe, negativo = a favor).
El PDF lleva título con cliente y periodo y la línea de resumen.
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
- `construirEstadoCuenta(docs, periodo)` y `etiquetaSaldo` en `src/lib/reportes.ts` (+ tests);
  comparte `ordenCronologico` con `construirMovimientos`.
- Exportación genérica en `src/lib/exportar.ts` (antes `exportar-movimientos.ts`): una
  `TablaExport` (columnas, filas, columnas de montos) + `tablaCsv` / `exportarExcel` /
  `exportarPdf`; cada reporte solo define su tabla (`tablaMovimientos`, `tablaEstadoCuenta`).
- Componentes compartidos con "Movimientos": `BotonesExportar` y `ResumenMontos`
  (`src/components/reportes/`).
- Página `src/app/cliente/estado-cuenta/[id]/page.tsx`.

## Pendiente / posibles mejoras
- Compartir el estado de cuenta con el cliente (link público, como la deuda).
