# Reporte: vista "Cartola" (2026-12-09)

Tercera vista del toggle en `/reporte-ingresos` ("Por tipo" / "Por usuario" / **"Cartola"**).
Usa el mismo `DateFilterBar` y la misma carga (`/api/ventas?fechaIni&fechaFin`); no hay API nueva.

## Qué muestra
- Resumen: **Ingresos**, **Salidas** y **Saldo** (ingresos − salidas) del periodo.
- Movimientos en orden cronológico (FechaEmision, luego FechaCreacion, luego id), cada uno con
  fecha/hora, tipo · método · cliente, monto (+ verde / − rojo) y **saldo acumulado**.
- Tocar un movimiento abre `/venta-detalle/[id]`.

## Qué entra (por flags de `tipo-documento`, no por texto)
- Documentos con `afectaCaja` y `signo ≠ 0`: Venta, Abono, Saldo a favor (ingresos) y Gasto (salida).
- **Excluidos**: venta a crédito (`generaDeuda && bCredito` — no hubo cobro; entra después como
  abono), Abono con saldo a favor (6) y Ajuste (5).
- Diferencia con "Balance" de las otras vistas: la cartola **sí** cuenta el saldo a favor (4),
  porque es dinero recibido.

## Saldo inicial
El saldo acumulado parte en 0 al inicio del periodo (no arrastra saldo de periodos anteriores).

## Código
- `construirCartola(docs)` en `src/lib/reportes.ts` (+ tests en `reportes.test.ts`).
- `CartolaView` en `src/components/reportes/cartola.tsx`.
