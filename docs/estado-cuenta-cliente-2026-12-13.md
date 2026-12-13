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
- **Desactivar link**: botón con ícono de link tachado junto a WhatsApp (estado de cuenta y
  detalle de deuda; oculto para SUPERVISOR). Pide confirmación y llama a
  `DELETE /api/link-publico?tipoRecurso=…&idRecurso=N`: el link ya enviado deja de abrir y al
  volver a compartir se genera uno nuevo. Componente genérico `BotonDesactivarLink`.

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

## Arreglos menores (2026-12-13)
- Nombre de archivo exportado seguro (`nombreArchivoSeguro`: sin `/ \ : * ? " < > |` ni espacios).
- WhatsApp: código de país según el locale del negocio (`telefonoWhatsApp` +
  `CODIGO_PAIS_POR_LOCALE` en `types/locale.ts`); antes siempre 56 (Chile). Vale también para
  el link de deuda. Ojo: Argentina (móviles con 9 tras el 54) no se ajusta.
- Link público inválido → **404** real (`notFound()`); metadatos y página comparten una sola
  consulta por request (`cache`).

## Verificación contra la base (2026-12-13, solo lectura)
Por cliente se comparó el saldo del estado de cuenta (reglas de arriba) con el saldo real
(Σ `Saldo` de ventas a crédito pendientes − Σ `Saldo` de saldos a favor):
- **55 de 56 clientes cuadran exacto.** No hay abonos vivos apuntando a ventas eliminadas (Estado 0).
- **1 descuadre: MINIMARKET ALEX (tenant 1, cliente 2).** Estado de cuenta "A favor 678.750" vs
  deuda real 687.000. La diferencia (1.365.750) son **36 abonos de MAUI** (sin usuario ni caja,
  2025-05-21 a 2025-07-16) que pagan **ventas que ya no existen** (borradas físicamente en MAUI).
- Aparte: **20 ventas de contado con `Saldo > 0`** en el tenant 1 (990.600, todas MAUI; 3 de
  este cliente). No afectan el estado de cuenta ni la lista de deudas (solo miran crédito).
- Origen confirmado por el usuario: ventas eliminadas en MAUI. Decisión: **limpiar los datos**.
- Script `supabase/script/limpieza-datos-maui-2026-12-13.sql` (carpeta fuera de git; lo ejecuta
  el usuario). Corre en transacción, valida cantidades (aborta si no coinciden) y termina en
  ROLLBACK para probar:
  1. borra los 36 abonos huérfanos, como "eliminar abono" de la app (ítems por cascada; el
     kardex solo actúa en tipos 1 y 5 → sin efecto en stock; sin caja → sin bloqueo);
  2. pone `Saldo = 0` en las 20 ventas de contado.
  Selección simulada en solo lectura: 36 / 1.365.750 y 20 / 990.600.
- **Ejecutado por el usuario y verificado (2026-12-13):** 0 abonos huérfanos, 0 ventas de contado
  con saldo, documentos de clientes 1.466 → 1.430, y **56 de 56 clientes cuadran**
  (MINIMARKET ALEX: Debe 687.000).

## Pruebas e2e (`e2e/estado-cuenta.spec.ts`)
Harness `/dev-harness/estado-cuenta` (vista del link público con la API mockeada) y
`/dev-harness/desactivar-link`. Cubren: resumen y saldo anterior, saldo acumulado por fila,
filtro "Mes", contenido del Excel (Desde/hasta, columnas, nombre seguro), descarga del PDF,
datos de transferencia solo si debe, link inválido y el botón Desactivar (confirmación + DELETE).

## Sucursales (decisión del usuario, 2026-12-13)
"Si existe más de una sucursal, que agrupe por sucursal."
- El estado de cuenta (app y link) toma **todas las sucursales** del tenant:
  `/api/ventas?idCliente=N&sucursales=todas` (sin el parámetro, `/api/ventas` sigue filtrando
  por la sucursal activa).
- Con movimientos o saldo en **más de una sucursal**: resumen total arriba y una sección por
  sucursal con su saldo, su saldo anterior y sus movimientos (cada sucursal es su propia
  cuenta). Con una sola, la vista no cambia.
- Excel/PDF agregan la columna **Sucursal** (filas agrupadas por sucursal, saldo por sucursal).
- `estadoCuentaPorSucursal` e `idSucursalDe` en `reportes.ts` (documento sin sucursal o de
  una desconocida → la principal, la misma regla que `cuentasPorSucursal`, que ahora la reutiliza).
- El link público envía solo las sucursales con movimientos del cliente.

## Notas del personal fuera de los links (decisión del usuario, 2026-12-13)
En una venta, **Concepto** es la "Nota" que escribe el personal y **Descripción** el resumen
automático de productos. Los links públicos (estado de cuenta y deuda) muestran la
**Descripción** y la API pública ya **no envía el Concepto**. Dentro de la app no cambia.
