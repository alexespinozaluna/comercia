---
name: dry-kiss-yagni
description: Cómo aplicar DRY, KISS y YAGNI en comercia-web con criterios concretos y ejemplos reales del proyecto. Usar al escribir o cambiar código cuando el usuario diga "aplicando dry, kiss y yagni", "simplifica", "sin duplicar", "refactoriza", "lo mínimo", y también por iniciativa propia antes de agregar una función, un componente, un parámetro, una opción o un archivo. Cubre cuándo reutilizar, cuándo NO, cómo elegir la solución más simple, qué dejar fuera y cómo reportarlo.
---

# DRY, KISS y YAGNI en comercia-web

Los tres apuntan a lo mismo: **el menor código que resuelve bien lo pedido**. Antes de
escribir, buscar si ya existe. Al escribir, elegir lo más simple. Al terminar, quitar lo
que sobra y decir qué se dejó fuera.

## DRY: una regla, un lugar

**Antes de escribir una función, buscar si ya existe** (`grep` por el concepto, no solo por
el nombre) en `lib/format.ts`, `lib/date-utils.ts`, `lib/permisos.ts`,
`lib/tipo-documento.ts`, `lib/terminologia.ts`, `hooks/` y `components/shared/`.

| En vez de… | Hacer… | Caso real |
|---|---|---|
| La misma lógica copiada en varios servicios | Un helper en `lib/` con test | `diaSiguiente()` reemplazó 5 copias del filtro "hasta" |
| Formatear a mano en cada página | Un helper de formato | `fechaHoraCompleta()` reemplazó 8 `format(new Date(...))` |
| Un helper nuevo que repite otro | Que uno use al otro | `fechaCortaHora` llama a `fechaHora` |
| Varias cadenas de ternarios en paralelo (avatar, etiqueta, color) | Una función que devuelve todo y un mapa de estilos | `estiloDocumento(venta) → { label, tono }` + `TONO` |
| Dos rutas casi iguales | Un helper con lo que cambia como parámetro | `cambiarEstadoVenta(..., 0 \| 1)` para eliminar y restaurar |
| Repetir en la UI la lista de roles que ya usa la API | Reusar la misma política | `puedeEscribir(rol, PERMISOS.X)` usa los grupos de `withAuth` |
| Escribir un texto de nuevo | Reusar el catálogo | Etiqueta "Abono" ← `NOMBRE_TIPO_DOC`; "Deuda pagada" ← `terminologia.ts` |
| Identificar por el texto visible (`Nombre`) | Identificar por un id o flag semántico | `TipoDoc.ABONO`, `bEfectivo`, `bDeuda` |

**Cuándo NO reutilizar:** cuando el helper existente no hace lo que se necesita. Primero
la corrección, después la reutilización. `fechaHora()` no muestra el año, así que en los
historiales se usó `fechaHoraCompleta()` y no se forzó el reuso. Si dos cosas solo se
parecen pero cambian por motivos distintos, no se juntan.

## KISS: la solución más simple que funciona

Antes de implementar, preguntar: **¿hay una forma con menos piezas?**

| Opción compleja | Opción simple elegida |
|---|---|
| Agregar un parámetro a la RPC (cambia la firma, DROP y despliegue sincronizado) | Agregar el campo al JSON que la RPC ya recibe (`p_documento->>'IdCaja'`): misma firma y compatible |
| Dos RPC, una para eliminar y otra para restaurar | Una sola con `p_estado` |
| Un trigger para tolerar datos de un cliente que ya no existe | Exigir el dato (NOT NULL) y que falle en voz alta |
| Calcular en milisegundos y corregir los casos borde | `differenceInCalendarDays` |
| Una opción configurable "por si acaso" | El valor fijo hasta que alguien lo pida |

- Una función hace una cosa. Si hay que explicarla con "y además…", partirla.
- Menos archivos y capas: un helper chico en el archivo que corresponde, no un módulo
  nuevo.
- La ruta delgada: autenticación + validación + `.rpc()`. La lógica de datos va en la RPC.

## YAGNI: solo lo que se pidió o lo que hoy hace falta

- **No agregar funcionalidad no pedida.** Se propone en una línea y se espera la respuesta.
  Ejemplo: "Deuda pagada" se propuso como opcional y se hizo solo cuando el usuario lo
  pidió.
- **Quitar lo que queda sin uso en el mismo cambio:**
  - helpers sin llamadas (`setIdCaja`, `getOperacion`, `formatHora`);
  - campos de respuesta que nadie lee (`operacion`, `tipoMovimiento`);
  - código muerto (`supabase-service.ts` entero);
  - imports sobrantes (los marca el lint).

  Confirmar antes con `grep` que no hay otros usos.
- **Quitar lo que existía solo por algo que desapareció.** Retirada la app MAUI, salieron
  el trigger que toleraba sus datos y los `DEFAULT 1` de `IdTenant`.
- **No resolver problemas hipotéticos.** Las páginas de venta accesibles solo por URL no se
  redirigieron, porque el backend ya bloquea y ningún botón lleva a ellas.
- **No tocar datos históricos "por si acaso".** El stock de los 133 items de MAUI no se
  recalculó, porque desajustaría el stock actual; se ofreció un reporte en su lugar.

## Equilibrio con la robustez

YAGNI **no** justifica dejar un hueco de seguridad o de integridad. Esto se hace aunque no
se haya pedido explícitamente:
- filtrar por `IdTenant`;
- transacciones para escrituras de varias tablas (skill `rpc-transaccional`);
- `FOR UPDATE` contra carreras;
- `throw` en vez de tragar errores;
- permisos en la API **y** en la UI.

Lo que se omite es lo **especulativo**: opciones, generalizaciones, capas o datos sin uso
real hoy.

## Al terminar: reportar

En la respuesta al usuario, incluir siempre:
1. **Qué se reutilizó o unificó** (DRY), con el número de copias eliminadas si aplica.
2. **Qué se dejó fuera a propósito** (YAGNI) y por qué, en una línea cada cosa, para que
   el usuario pueda pedirlo.
3. **Qué se borró** por quedar sin uso.

Correr el lint: los imports y variables sin uso que marque se quitan, no se silencian.
