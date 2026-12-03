# Auditoría — manejo de fechas (bug "-1 día")

Fecha: 2026-06-06
Alcance: revisión general del manejo de fechas en el frontend y fixes.

## Contexto

Supabase está en **UTC**; el cliente en es-CL (UTC-3/-4). El síntoma reportado
("-1 día" en listas) viene de construir fechas de columnas `date` con
`new Date("YYYY-MM-DD")`, que JS interpreta como **UTC medianoche** → en zona
negativa renderiza el **día anterior**.

`format.ts` ya tenía la solución (`parseDateOnly` para `date`, `toInputDate`
para inputs), pero no se usaba en todos lados.

## Clasificación

- `date` (FechaEmision, MaxFechaEmision): día de calendario → `toInputDate` al
  escribir, `parseDateOnly` al mostrar.
- `timestamptz` (FechaCreacion/Modificacion): instante → `nowIso`/`NOW()` al
  escribir, `new Date(iso)` al mostrar (correcto, trae zona).

## Hallazgos y fixes aplicados

| Archivo | Antes | Fix |
|---|---|---|
| `deuda/page.tsx` | `new Date(r.MaxFechaEmision)` | `parseDateOnly(...)` |
| `deuda-detalle/[idCliente]/page.tsx` | `new Date(d.FechaEmision)` | `parseDateOnly(...)` |
| `venta-eliminadas/page.tsx` | `new Date(d.FechaEmision)` | `parseDateOnly(...)` |
| `venta-abono/page.tsx` | `new Date(d.FechaEmision)` | `parseDateOnly(...)` |
| `saldo-favor/page.tsx` | `new Date(row.FechaEmision)` | `parseDateOnly(...)` |
| `p/deuda/[token]/page.tsx` | `new Date(d.FechaEmision)` | `parseDateOnly(...)` |
| `caja/historial/page.tsx` | `new Date().toISOString().split("T")[0]` (rangos por defecto) | `toInputDate()` (local) |
| `types/database.ts` | `MaxFechaEmision: Date` (incorrecto) | `: string` (lo que devuelve el JSON) |

## Lugares que YA estaban correctos (sin cambios)

- `venta-list-item.tsx` (home): `new Date(fecha + "T12:00:00")` (mediodía local).
- `venta-detalle`: `fechaCortaHora` usa `parseDateOnly`.
- `*.split("T")[0]` para poblar `<input type="date">` (venta-gasto, venta-abono,
  producto/datos): solo extrae el día del string almacenado, sin riesgo.
- Filtros de rango server-side (`documento-service`, `auditoria-service`):
  `new Date(fechaFin + "T00:00:00")` + `setDate(+1)` + `toISOString().split` →
  produce el string del día siguiente de forma robusta en el server (UTC). Se
  deja como está; no afecta el display.
- `FechaCreacion` con `new Date(iso)` (deuda-detalle): correcto (timestamptz).

## Verificación de esquema

`Documento.FechaCreacion` = `timestamp with time zone` (TIMESTAMPTZ, DEFAULT
`now()`, NOT NULL); `Documento.FechaEmision` = `date`. Confirma la
clasificación.

## Convención (añadida a AGENTS.md)

`date` → `toInputDate` / `parseDateOnly`. `timestamptz` → `nowIso` /
`new Date()`. Nunca `new Date("YYYY-MM-DD")` ni `toISOString().split` para días
de calendario.

---

## Unificación de helpers de fecha (2026-12-03)

**Filtro "hasta" inclusivo:** `diaSiguiente(fecha)` en `lib/date-utils.ts` reemplaza 5
copias de la misma lógica:
- `auditoria-service.ts` (2)
- `caja-service.ts`
- `documento-service.ts`
- `endExclusive` en `kardex-service.ts`

Se usa así: `.lt(col, diaSiguiente(fechaFin))`. Tiene test que cruza fin de mes y de año.

**Formatos de hora, todos en `lib/format.ts`:**

| Helper | Formato | Dónde se usa |
|---|---|---|
| `fechaHora(iso)` | `dd/MMM \| h:mm tt`, sin año, según el locale del negocio | Detalle de venta (Creación) y ticket (vía `fechaCortaHora`) |
| `horaString(iso)` | `h:mm tt`, según el locale del negocio | `deuda-detalle`. Reemplaza su `formatHora`, que fijaba `"es-ES"` |
| `fechaHoraCompleta(iso)` | `dd/MM/yyyy HH:mm`, con año | Historiales que cruzan años: auditoría, caja, historial de caja, kardex, ajustes |

**Cambio visible:** kardex y ajustes pasan de `03 dic 2026 · 14:05` a `03/12/2026 14:05`,
igual que auditoría y caja.

**Queda igual:** `cerró dd/MM HH:mm` en el historial de caja (formato corto a propósito,
dentro de la misma fila) y `formatDistanceToNow` ("hace 3 días") en `deuda-detalle`.
