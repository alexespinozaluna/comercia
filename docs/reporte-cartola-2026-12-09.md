# Reporte: vista "Cartola" (2026-12-09)

Tercera vista del toggle en `/reporte-ingresos` ("Por tipo" / "Por usuario" / **"Cartola"**).
Usa el mismo `DateFilterBar` y la misma carga (`/api/ventas?fechaIni&fechaFin`); no hay API nueva.

## Qué muestra
- Resumen: **Saldo inicial**, **Ingresos**, **Salidas** y **Saldo final**
  (saldo inicial + ingresos − salidas).
- Movimientos **del más reciente al más antiguo**, cada uno con fecha/hora, tipo · método ·
  cliente, monto (+ verde / − rojo) y **saldo acumulado** tras ese movimiento. El saldo se
  calcula en orden cronológico (FechaEmision, FechaCreacion, id) y luego se invierte la lista.
  La última fila es el saldo inicial.
- Tocar un movimiento abre `/venta-detalle/[id]`.

## Qué entra (por flags de `tipo-documento`, no por texto)
- Documentos con `afectaCaja` y `signo ≠ 0`: Venta, Abono, Saldo a favor (ingresos) y Gasto (salida).
- **Excluidos**: venta a crédito (`generaDeuda && bCredito` — no hubo cobro; entra después como
  abono), Abono con saldo a favor (6) y Ajuste (5).
- Diferencia con "Balance" de las otras vistas: la cartola **sí** cuenta el saldo a favor (4),
  porque es dinero recibido.

## Saldo inicial
Suma de todos los movimientos (mismo criterio) con `FechaEmision` anterior al inicio del
periodo, de la sucursal activa. Se calcula en la BD con `fn_cartola_saldo_inicial(p_id_tenant,
p_fecha, p_id_negocio)` (migración `20261209000000`), que lee los flags de `TipoDocumento`
(`bAfectaCaja`, `Signo`, `bGeneraDeuda`). Se expone en `GET /api/ventas/saldo-inicial?fecha=`
y solo se pide en la vista Cartola. Si falla (p. ej. migración sin aplicar), la vista muestra
"—" y un aviso, y los saldos parten en 0.

## Código
- `construirCartola(docs)` en `src/lib/reportes.ts` (+ tests en `reportes.test.ts`).
- `fn_cartola_saldo_inicial` en `supabase/migrations/20261209000000_fn_cartola_saldo_inicial.sql`.
- `documentoService.getSaldoInicialCartola` + `src/app/api/ventas/saldo-inicial/route.ts`.
- `CartolaView` en `src/components/reportes/cartola.tsx`.
