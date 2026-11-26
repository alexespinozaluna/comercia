# Menú "Duplicadas": supuestas ventas duplicadas

Fecha: 2026-11-26
Ruta: `/ventas-duplicadas` (menú Gestión). Roles: todos los del negocio (ADMIN,
CAJERO, VENDEDOR, COBRANZA y SUPERVISOR); cada usuario ve las ventas de su
sucursal activa. Al ser solo consulta, no amplía permisos de edición.

## Qué muestra

Ventas (`IdTipoDocumento = 1`) activas, emitidas en el rango elegido, que
coinciden en **fecha de emisión, cliente, dirección y total** (2 o más). Cada
coincidencia lista sus ventas lado a lado con: hora de registro, usuario, forma
de venta, método de pago, dirección, nota, abonado/saldo, productos y descuento.
Cada venta enlaza a `/venta-detalle/[id]`.

Filtro: `DateFilterBar` (Día, Semana, Mes, Año, Rango). Inicia en el mes actual y
se conserva al volver desde el detalle.

## Diferencias con la consulta SQL de partida

| Tema          | Consulta original                         | Implementado                              |
|---------------|-------------------------------------------|-------------------------------------------|
| Dirección     | Agrupa por ella, pero el `JOIN` la omite (puede mezclar direcciones y repetir filas) | Forma parte de la coincidencia |
| Dirección nula| —                                         | Dos ventas sin dirección coinciden        |
| Eliminadas    | Las incluye                               | Excluidas (`Estado = 1`)                  |
| Tenant / sucursal | Sin filtro                            | Los de la sesión                          |
| Sin cliente   | Excluidas por el `JOIN`                   | Excluidas (igual)                         |

## Implementación

- `lib/ventas-duplicadas.ts`: agrupación (función pura, con tests).
- `documentoService.getVentasDuplicadas`: reutiliza `getVentas` y pide los items
  solo de las ventas agrupadas.
- `GET /api/ventas/duplicadas?fechaIni&fechaFin`.
- Sin cambios de base de datos.

## Limitaciones

- Es una pantalla de consulta: no elimina. Desde el detalle se aplican las reglas
  habituales (sin abonos y con su caja abierta).
- Una coincidencia no prueba un duplicado; hay que comparar productos y hora.
- La agrupación se hace en el servidor de la aplicación sobre todos los
  movimientos del rango; en rangos muy grandes convendría moverla a una función
  de base de datos.
