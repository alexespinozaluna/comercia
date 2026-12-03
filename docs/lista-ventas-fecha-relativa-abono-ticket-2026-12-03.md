# Lista de ventas: "Hace -1 d.", badge Abono, creación en detalle y Nro en ticket

**Fecha:** 2026-12-03 · **Estado:** implementado (commit `fe7af29`)

## 1. Bug: la lista mostraba "Hace -1 d."

### Causa

`tiempoRelativo` (antes en `src/components/ventas/venta-list-item.tsx`) hacía:

```ts
const fecha = new Date(fechaEmision + "T12:00:00");   // fecha de emisión al mediodía
const diffDias = Math.floor((new Date() - fecha) / 86_400_000);
```

`FechaEmision` es una columna DATE, o sea solo el día. Al ponerle **12:00** y compararla
con la **hora actual**, la etiqueta cambiaba al mediodía y no a medianoche:

| Hora actual | Doc. de hoy | Doc. de ayer | Doc. de hace 2 días |
|---|---|---|---|
| 00:00 – 11:59 | `floor(-0.x)` = −1 → **"Hace -1 d."** ❌ | 0 → **"Hoy"** ❌ | **"Ayer"** ❌ |
| 12:00 – 23:59 | "Hoy" ✅ | "Ayer" ✅ | "Hace 2 d." ✅ |

Por eso solo fallaba con algunos registros: los de hoy, vistos antes del mediodía. A esa
hora además todas las etiquetas estaban corridas un día. Una fecha de emisión futura daba
el mismo resultado.

### Solución

`tiempoRelativo` se movió a `src/lib/format.ts` y ahora cuenta **días de calendario**:

```ts
const diff = differenceInCalendarDays(hoy, parseDateOnly(fechaEmision));
// 0 → "Hoy", 1 → "Ayer", 2..6 → "Hace N d.", otro caso (incluidas fechas futuras) → dd/MM/yy
```

- Reutiliza `parseDateOnly`, que lee la fecha DATE como hora local y no como UTC.
- Recibe `hoy` como parámetro para poder probarla; los tests cubren las 09:00 y las 18:00.

## 2. Distinguir los abonos de las ventas pagadas

### Problema

El abono (`IdTipoDocumento = 2`) no tenía un caso propio y terminaba en
`labelFormaVenta(bCredito=false)`. Salía con la etiqueta verde **"Pagado"**, igual que
una venta pagada, y en la lista no se distinguían.

### Solución

| Tipo | Etiqueta | Color (avatar y etiqueta) | Monto |
|---|---|---|---|
| Venta pagada | Pagado | verde | verde |
| Venta a crédito | Deuda | marca | verde |
| **Abono (2)** | **Abono** | **azul cielo (`sky`)** | verde (es ingreso) |
| Saldo a favor (4) | A favor | violeta | verde |
| Pago con saldo a favor (6) | Pago a favor | violeta | violeta |
| Gasto (3) | Gasto | rojo | rojo |

- **DRY:** las tres cadenas de ternarios (avatar, etiqueta y monto) se reemplazaron por
  una sola función `estiloDocumento(venta) → { label, tono }` y un mapa `TONO`. El avatar
  y la etiqueta comparten el mismo tono.
- El tipo se identifica por `TipoDoc.ABONO` y no por el texto. La etiqueta sale de
  `NOMBRE_TIPO_DOC`, así que no se agregó ningún texto nuevo.
- La segunda línea del abono ya mostraba el método de pago y el concepto
  `Ref: fecha · Venta #id`, así que no se agregó más información.

## 3. Detalle de venta: fecha y hora de creación

Antes había una sola fila, **Fecha**, que usaba `fechaCortaHora`: mostraba la hora solo
si la emisión y la creación eran del mismo día. Si la venta se registraba con otra fecha,
la hora de creación no se veía.

Ahora:
- **Fecha** muestra la fecha de emisión (`fechaString(parseDateOnly(...))`).
- **Creación** es una fila nueva con la fecha y hora de `FechaCreacion`, vía `fechaHora()`.

`fechaHora(iso)` es un helper nuevo en `format.ts`. `fechaCortaHora`, que usa el ticket,
lo reutiliza, así que el formato de fecha-hora vive en un solo lugar.

## 4. Ticket: número de venta

`src/lib/ticket.ts` agrega `Nro Venta: 00123` antes de la fecha. Usa `doc.NroVenta`, el id
con ceros a la izquierda que ya calcula `toDisplayDocumento` y que se usa en el título
del detalle.

## Fuera de alcance (YAGNI)

- ~~**"Deuda pagada"**~~: implementado después, ver
  [borrado-cliente-transaccional-2026-12-03.md](borrado-cliente-transaccional-2026-12-03.md).
- **`formatHora` en `deuda-detalle`:** esa página tiene su propia función para formatear
  la hora, que repite `formatTimePart`. Se podría unificar en un cambio aparte.

## Archivos

- `src/lib/format.ts`: `tiempoRelativo` y `fechaHora`
- `src/lib/format.test.ts`: tests de `tiempoRelativo` (mañana y tarde, fecha futura)
- `src/components/ventas/venta-list-item.tsx`: `estiloDocumento` y la etiqueta Abono
- `src/app/venta-detalle/[id]/page.tsx`: filas Fecha y Creación
- `src/lib/ticket.ts`: Nro Venta
