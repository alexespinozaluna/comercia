# Reporte: vista "Movimientos" (2026-12-09)

> En pantalla se llama **"Movimientos"** (botón corto **"Mov."**; PDF y archivo `movimientos_…`) (neutral entre países; "Cartola" es solo chileno y
> "Estado de cuenta" se confunde con la deuda por cliente). Antes se llamó "Cartola"; el código
> también se renombró (`construirMovimientos`, `MovimientosView`; la exportación hoy vive en `exportar.ts`).

Tercera vista del toggle en `/reporte-ingresos` ("Por tipo" / "Por usuario" / **"Mov."**).
Usa el mismo `DateFilterBar` y la misma carga (`/api/ventas?fechaIni&fechaFin`); no hay API nueva.

## Qué muestra
- Resumen: **Ingresos** (verde), **Salidas** (rojo) y **Saldo final** (neutro; el naranjo de
  marca se confundía con el rojo) del periodo.
- Movimientos **del más reciente al más antiguo**, cada uno con fecha/hora, tipo · método ·
  cliente, monto (+ verde / − rojo) y **saldo acumulado**. El saldo se calcula en orden
  cronológico (FechaEmision, FechaCreacion, id) y luego se invierte la lista.
- Botones **Excel** y **PDF** exportan lo que se ve (mismas filas y orden).
- Tocar un movimiento abre `/venta-detalle/[id]`.

## Qué entra (por flags de `tipo-documento`, no por texto)
- Documentos con `afectaCaja` y `signo ≠ 0`: Venta, Abono, Saldo a favor (ingresos) y Gasto (salida).
- **Excluidos**: venta a crédito (`generaDeuda && bCredito` — no hubo cobro; entra después como
  abono), Abono con saldo a favor (6) y Ajuste (5).
- Diferencia con "Balance" de las otras vistas: esta vista **sí** cuenta el saldo a favor (4),
  porque es dinero recibido.

## Saldo inicial
El saldo acumulado parte en 0 al inicio del periodo. Se probó un saldo inicial calculado en BD
(`fn_cartola_saldo_inicial`) y se descartó por ahora a pedido del usuario (2026-12-09).

## Exportar (`src/lib/exportar.ts`, genérico desde 2026-12-13: ver `estado-cuenta-cliente-2026-12-13.md`)
- **Excel**: CSV (sin dependencias) con BOM UTF-8, separador `;` si el locale del negocio usa
  coma decimal (Excel en español) y montos sin separador de miles, para que Excel los lea
  como número. Archivo `movimientos_<desde>_<hasta>.csv`.
- **PDF**: `jspdf` + `jspdf-autotable`, cargados con import dinámico solo al exportar.
  Horizontal, título con el periodo, resumen y tabla.

## Código
- `construirMovimientos(docs)` en `src/lib/reportes.ts` (+ tests en `reportes.test.ts`).
- `tablaMovimientos` + `tablaCsv` / `exportarExcel` / `exportarPdf` en `src/lib/exportar.ts`
  (+ tests de CSV); botones y resumen en `BotonesExportar` / `ResumenMontos`.
- `MovimientosView` en `src/components/reportes/movimientos.tsx`.

## Encabezado con fechas (2026-12-13)
El Excel y el PDF empiezan con "Movimientos", "Desde dd/mm/aa hasta dd/mm/aa" y el resumen
(`BotonesExportar` + `textoDesdeHasta`; el Excel los pone como filas antes de la tabla).
