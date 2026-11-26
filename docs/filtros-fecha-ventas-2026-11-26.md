# Filtros de fecha en Ventas

Fecha: 2026-11-26
Alcance: Ventas (`/`) y Reporte de ingresos (`/reporte-ingresos`), que comparten
`DateFilterBar`.

## Revisión

El filtro **Mes** mostraba solo **6 meses** (el actual y 5 anteriores). Además:

1. Se guardaba un `index` relativo a hoy: al cambiar el día, la etiqueta podía
   nombrar un periodo distinto del consultado.
2. La etiqueta "nov 26" se confundía con "26 de noviembre".
3. Límites fijos (30 días, 6 semanas, 6 meses, 3 años) y sin rango libre.
4. `getVentas` no paginaba: PostgREST recorta cada respuesta (1000 filas por
   defecto en Supabase; no se verificó el valor configurado en el proyecto), así
   que en periodos largos los totales podían quedar incompletos sin aviso.

## Comportamiento nuevo

| Tipo   | Selector                              | Flechas ‹ › |
|--------|---------------------------------------|-------------|
| Día    | Calendario (hasta hoy)                | Sí          |
| Semana | Calendario; toma domingo a sábado     | Sí          |
| Mes    | Cuadrícula Ene–Dic con cambio de año  | Sí          |
| Año    | Últimos 5 años                        | Sí          |
| Rango  | Desde / Hasta + Aplicar               | No          |

- Pulsar un tipo salta al periodo actual. **Rango** parte de las fechas visibles y
  abre el selector.
- No se puede elegir ni avanzar a periodos que empiezan después de hoy (salvo en
  Rango, donde solo se exige Desde ≤ Hasta).
- Etiquetas: "Hoy", "Ayer", "3 nov 2026", "22 nov – 28 nov", "Noviembre 2026",
  "2026". El año se omite en semana/rango solo si ambos extremos son del actual.
- Los filtros de Método de pago / Usuario / Cliente no cambian.

## Decisiones técnicas

- El periodo es `{ tipo, fechaInicio, fechaFin }` (`Periodo` en
  `lib/date-utils.ts`). La etiqueta se deriva de las fechas; ya no hay `index`.
- `sessionStorage.HistoryState` conserva sus claves; el `Index` antiguo se ignora.
- `lib/traer-todo.ts` pide bloques con `.range()` hasta recibir uno vacío; cuesta
  una petición extra por consulta, a cambio de no depender del tope del servidor.
  `getVentas` lo usa (Ventas, Reporte de ingresos y Deudas).

## Pendientes

- Otras consultas de listas (kardex, ajustes, auditoría) tampoco paginan; pueden
  reutilizar `traerTodo`.
- El filtro de Reporte de ingresos sigue sin recordarse al salir de la página.
- Si el volumen anual crece mucho, convendrá calcular los totales en la base de
  datos en lugar de descargar todos los movimientos.
