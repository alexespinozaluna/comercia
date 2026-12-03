---
name: fechas
description: Reglas para manejar fechas y horas en comercia-web (columnas DATE vs TIMESTAMPTZ, servidor en UTC, negocio en Chile). Usar siempre que se escriba o revise código que muestre, filtre, compare o guarde una fecha; al ver "Hace -1 d.", fechas corridas un día, ajustes con la fecha de mañana o un formato de fecha armado a mano con date-fns o toLocale*. Indica qué helper usar para cada caso.
---

# Fechas en comercia-web

Hay dos tipos de columna y un servidor en UTC. Casi todos los bugs de fecha vienen de
mezclarlos.

| Columna | Tipo | Ejemplo | Significa |
|---|---|---|---|
| `FechaEmision` | **DATE** | `"2026-12-03"` | Día de negocio, sin hora ni zona |
| `FechaCreacion`, `FechaModificacion`, `FechaAudit`, `FechaApertura`, `ProductoMovimiento.Fecha` | **TIMESTAMPTZ** | `"2026-12-03T22:03:06Z"` | Un instante; se muestra en hora local |

## Reglas

1. **Una DATE se parsea con `parseDateOnly(s)`** (`lib/format.ts`), que da la medianoche
   **local**. Nunca `new Date("2026-12-03")` (lo toma como UTC y en Chile da el día
   anterior) ni `new Date(s + "T12:00:00")`.
2. **La fecha de negocio la manda el cliente:** `toInputDate()` en el navegador, con la
   fecha local, como venta, gasto, abono, saldo a favor y ajuste. **Nunca** `NOW()` en
   SQL ni `new Date().toISOString()` en una ruta para `FechaEmision`: el servidor está en
   UTC y de noche en Chile (después de las ~21:00) da el día siguiente.
3. **Diferencias en días = días de calendario** (`differenceInCalendarDays`), no
   milisegundos divididos por 86.400.000. Restar milisegundos contra la hora actual dio
   "Hace -1 d." cada mañana.
4. **Filtro "hasta" inclusivo** sobre una columna con hora: `.lt(col, diaSiguiente(fechaFin))`
   (`lib/date-utils.ts`). `.lte(col, fechaFin)` corta a la medianoche y deja fuera el día.
5. **No formatear a mano** con `format(new Date(x), "...")` ni `toLocaleTimeString("es-ES")`:
   usar un helper. Así el formato es uno solo y respeta el locale del negocio.

## Qué helper usar (`lib/format.ts` salvo que se indique)

| Necesito | Helper | Salida |
|---|---|---|
| Parsear una DATE | `parseDateOnly(s)` | `Date` a medianoche local |
| Fecha de hoy (o de un `Date`) para enviar o para un `<input type="date">` | `toInputDate(d?)` | `"2026-12-03"` |
| Mostrar una DATE | `fechaString(parseDateOnly(s))` | `03/12/26` |
| "Hoy / Ayer / Hace N d." de una DATE | `tiempoRelativo(s)` | `Hoy` · `Hace 3 d.` · `26/11/26` |
| Instante: fecha + hora, sin año | `fechaHora(iso)` | `03 dic. \| 9:15 a. m.` |
| Instante: solo hora | `horaString(iso)` | `9:15 a. m.` |
| Instante con año (historiales: auditoría, caja, kardex, ajustes) | `fechaHoraCompleta(iso)` | `03/12/2026 09:05` |
| Emisión, con la hora de creación si es el mismo día (ticket) | `fechaCortaHora(emision, creacion)` | |
| Día siguiente de una DATE | `diaSiguiente(s)` (`date-utils`) | `"2026-12-04"` |
| Rangos de período (día, semana, mes, año) | `rangoDe`, `moverPeriodo` (`date-utils`) | |

Si falta un formato, **agregar un helper** en `format.ts` con su test en `format.test.ts`.
No repetirlo inline (regla DRY de CLAUDE.md).

## Tests

Las funciones que dependen de "hoy" reciben `hoy: Date = new Date()` como parámetro, para
poder probarlas. Probar **a dos horas distintas**, mañana (09:00) y noche (18:00 o 23:00),
porque es justo donde fallan los cálculos con hora.

## Revisar datos ya guardados

Para saber si quedaron registros con la fecha corrida, comparar `FechaEmision` con el día
local de `FechaCreacion` (zona `America/Santiago`). Ver el skill `verificar-bd`.
