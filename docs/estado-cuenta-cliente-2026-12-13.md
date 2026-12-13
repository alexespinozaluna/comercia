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
Excel y PDF llevan el mismo encabezado: título, **"Desde dd/mm/aa hasta dd/mm/aa"** (fechas
exactas del filtro, `textoDesdeHasta`) y resumen. En el Excel van como filas antes de la tabla
(con una fila en blanco). Lo arma `BotonesExportar`, así que vale también para "Movimientos".
Tocar un movimiento abre `/venta-detalle/[id]`.

## Accesos
- Menú lateral → **"Estado de cuenta"** (grupo Gestión, mismos roles que Clientes):
  `/cliente/estado-cuenta` muestra la lista de clientes (`ListaClientes paraEstadoCuenta`) y
  al tocar uno abre su estado de cuenta. La lista vive en `src/components/cliente/lista-clientes.tsx`
  y la usan `/cliente` y esta página. Se quitó el modo `?select=true&returnTo=` de `/cliente`:
  nadie lo usaba y no pasaba el cliente elegido.
- El menú marca solo el ítem más específico (antes en `/cliente/estado-cuenta` se habría
  marcado también "Clientes", y en `/producto/ajustes` también "Inventario").
- Lista de clientes (`/cliente`): ícono de recibo a la derecha de cada fila (botón hermano de
  la fila, no anidado; oculto en modo "Seleccionar cliente").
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

## Compartir con el cliente (link público)
- Botón **WhatsApp** en el encabezado del estado de cuenta (oculto para SUPERVISOR). Genera o
  reutiliza un `LinkPublico` con `TipoRecurso = 'estado_cuenta_cliente'` (token propio, distinto
  del de la deuda) y abre WhatsApp con un mensaje: saldo **a hoy** (Debe/A favor/Al día),
  fecha y link.
- Página pública `/p/estado-cuenta/[token]` (sin login): la misma vista (filtro de fechas,
  saldo anterior, Excel/PDF), sin enlaces internos. Usa el formato de moneda del negocio.
- API pública `GET /api/estado-cuenta/publica/[token]` (en `PUBLIC_PATHS` del middleware):
  tenant y cliente salen del link validado; cliente de otro tenant o inexistente → 404.
  Abarca todas las sucursales (como el link de deuda) y devuelve solo los campos que usa la
  vista (sin IdTenant, auditoría ni usuarios).
- Revocar: `DELETE /api/link-publico?tipoRecurso=estado_cuenta_cliente&idRecurso=N` (igual que deuda).

### Reutilizado (DRY)
- `EstadoCuentaView` (`src/components/reportes/estado-cuenta.tsx`): una sola vista para la
  página interna y la pública.
- `BotonCompartirWhatsApp` (`src/components/shared/`): genérico; `BotonCompartirDeuda` ahora
  solo arma su mensaje.
- `negocioPublico(n)` en `negocio-service.ts`: campos públicos del negocio, compartido con
  `/api/deudas/publica`.
- `entraEnEstadoCuenta(idTipo)` en `reportes.ts`: el mismo filtro en el cálculo y en la API pública.

### Vista previa del link (WhatsApp)
- `/p/estado-cuenta/[token]/page.tsx` es server component con `generateMetadata`:
  título "Estado de cuenta — {cliente}", descripción "{Debe/A favor X | Al día} · {negocio}"
  (saldo de todo el historial, `saldoActual`) y `openGraph` con el nombre del negocio.
- La UI sigue en el client component `vista.tsx` (fija el formato del negocio solo en el
  navegador, nunca en el estado de módulo del servidor).
- La consulta vive en `getEstadoCuentaPublico(token)` (`src/services/estado-cuenta-service.ts`),
  usada por la API pública y por los metadatos (la ruta quedó delgada).
- `formatoDeNegocio(negocio)` (`src/types/locale.ts`) reemplazó a `fmtDeNegocio`, que estaba
  local en `/p/deuda`; ahora lo usan los dos links. `textoSaldo(saldo, fmt?)` pasó a `reportes.ts`.

### Datos de transferencia
- La página pública muestra las tarjetas "Datos para transferencia" al final **solo si el
  cliente debe** (saldo a hoy > 0; si el saldo a favor cubre la deuda, no se muestran).
- Las cuentas se calculan en el servidor (`getEstadoCuentaPublico`) con `cuentasPorSucursal`
  sobre las ventas a crédito pendientes (`mostrarDatosTransferencia`), igual que el link de
  deuda: si debe en varias sucursales, una tarjeta por sucursal con su monto.
- `CuentasTransferencia` (en `datos-transferencia-card.tsx`) es la lista de tarjetas que
  ahora usan los dos links (antes el `map` estaba en `/p/deuda`).
