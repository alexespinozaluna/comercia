---
name: rpc-transaccional
description: Pasar a una RPC transaccional de Postgres (Supabase) cualquier escritura de comercia-web que toque más de una tabla o haga más de una llamada PostgREST, y desplegarla sin romper producción. Usar al crear o corregir un guardado, borrado, restauración, ajuste o vínculo (p. ej. "esto no es atómico", "se traga el error", "puede duplicar", "mueve a una RPC", "agrega un parámetro a la función"), o al cambiar la firma de una RPC existente. Cubre el diseño de la función, la migración, la ruta delgada, el orden de despliegue y la verificación.
---

# Escritura de varias tablas → RPC transaccional

PostgREST no comparte transacción entre llamadas. **Toda escritura que toque más de una
tabla, o que haga dos llamadas seguidas, va en una función plpgsql**, y la ruta queda en
autenticación + validación de entrada + `.rpc()` (regla de CLAUDE.md).

## Señales de que hace falta

- Dos o más `.insert/.update/.delete` seguidos en una ruta o servicio.
- `if (err) console.error(...)` **sin `throw`**: el error se pierde y lo siguiente se ejecuta igual.
- Un UPDATE "de vínculo" después de la RPC (era `setIdCaja`). Si falla, el usuario ve un
  error y reintenta, y el registro queda **duplicado**.
- Leer un valor en TypeScript y escribirlo como absoluto, como el stock. Una escritura
  concurrente entre la lectura y la escritura se pierde.
- Un control previo ("no tiene documentos activos") en una llamada y el cambio en otra.
  Entre las dos hay carrera.

## La función

```sql
CREATE OR REPLACE FUNCTION public.<verbo>_<objeto>(
  p_id_...    BIGINT,
  p_id_tenant INT,
  p_id_usuario BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
BEGIN
  -- 1. Bloquear la fila que decide (y serializa con escrituras concurrentes)
  SELECT ... INTO v_x FROM "Tabla"
  WHERE id = p_id AND "IdTenant" = p_id_tenant AND "Estado" = 1
  FOR UPDATE;
  IF v_x.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 404, 'error', 'X no encontrado');
  END IF;

  -- 2. Controles de negocio → 400 con mensaje para el usuario
  -- 3. Escrituras (detalle antes que maestro si un trigger actúa sobre el detalle)
  RETURN jsonb_build_object('ok', true /*, datos que la UI realmente usa */);
END;
$$;
```

- **Siempre filtrar por `IdTenant`.** Nada de CRUD genérico por `id`: se eliminó
  `supabase-service.ts` justamente por eso.
- **Resultado `{ ok, code, error }`.** Los errores esperables se devuelven, no se lanzan con
  `RAISE`, para que la ruta los traduzca al status HTTP. `RAISE EXCEPTION` queda para lo
  imposible o inválido, y revierte todo.
- **Auditoría:** `IdUsuarioCreacion` en INSERT; `IdUsuarioModificacion` y `FechaModificacion = NOW()`
  en UPDATE. Va como parámetro o dentro del JSON (helpers `lib/audit.ts`).
- **`FOR UPDATE` en la fila correcta.** La de stock para ajustes, la del documento para
  eliminar o restaurar, la del cliente para borrarlo. Una FK que apunta a esa fila toma
  `FOR KEY SHARE`, así que también queda serializada.
- **Triggers existentes.** Antes de escribir, leer la **última** versión del trigger que
  toca esas tablas (`grep -l "FUNCTION public.<fn>" supabase/migrations/*.sql | tail -1`).
  Ejemplo: `fn_registrar_movimiento_stock` **no** actúa en el INSERT de items de ajuste
  (tipo 5), así que la RPC escribe el kardex y el stock; en ventas (tipo 1) **sí** actúa,
  y escribirlos en la RPC los duplicaría.
- **Fechas:** `FechaEmision` llega del cliente como fecha local (ver skill `fechas`). Nunca
  `NOW()` para una fecha de negocio: el servidor está en UTC.
- **Parámetros `INT` en vez de `SMALLINT`:** PostgREST manda números JSON y `SMALLINT` da
  problemas al resolver la función.

## La migración

Archivo `supabase/migrations/AAAAMMDDhhmmss_<tema>.sql`. Cabecera con:
- **Problema:** qué hacía antes y qué podía fallar.
- **Solución.**
- **Estado de los datos** si se revisó.
- **Compatibilidad / orden de despliegue.**
- **"Idempotente."**
- **Ruta a la doc.**

Todo dentro de `BEGIN; … COMMIT;`.

- **Modificar una RPC existente:** copiar el cuerpo de su **última** migración y cambiar
  solo lo necesario (generarlo con un script que extraiga y reemplace, con
  `assert s.count(old) == 1`). No reescribir a mano.
- **Si cambia la firma** (parámetros nuevos o tipos), `CREATE OR REPLACE` crea **otra
  función** (sobrecarga). Primero:
  `DROP FUNCTION IF EXISTS public.fn(<tipos exactos de la versión anterior>);`
- **Preferir no cambiar la firma:** si la RPC ya recibe un JSON (`p_documento`), agregar el
  campo ahí (`NULLIF(p_documento->>'IdCaja','')::BIGINT`). Si hay que agregar un parámetro,
  ponerlo **al final con `DEFAULT NULL`**: el código que no lo envía sigue funcionando.
- No hace falta `GRANT EXECUTE`: los privilegios por defecto de Supabase alcanzan, ya
  verificado al recrear funciones.

## La ruta

```ts
const { data, error } = await getSupabaseServer().rpc("fn", { p_...: ..., p_id_tenant: user.idTenant, p_id_usuario: user.id });
if (error) throw new ApiError(500, error.message);
const result = data as { ok: boolean; code?: number; error?: string };
if (!result.ok) throw new ApiError(result.code ?? 400, result.error ?? "No se pudo completar");
```

- Si dos rutas hacen lo mismo con un valor distinto (eliminar o restaurar), un solo helper
  con ese valor como parámetro (DRY), como `cambiarEstadoVenta(..., 0 | 1)`.
- Borrar los helpers que queden sin uso (`grep` antes).
- En la UI, el `catch` usa `toastError(err, "...")` para mostrar el mensaje del servidor.

## Orden de despliegue: escribirlo SIEMPRE en la respuesta y en la doc

| Caso | Orden |
|---|---|
| Función nueva o firma compatible (`DEFAULT NULL`, campo en JSON) | Migración primero. El código viejo sigue andando. |
| Firma incompatible (DROP + parámetro obligatorio) | Migración y código **juntos**. Entre una y otro, esa operación **falla en producción**: avisarlo con ⚠️. |

El usuario ejecuta la migración. Claude no tiene acceso de escritura a la base.

## Verificación después de que el usuario la ejecuta

Usar el skill `verificar-bd`: llamar la RPC con ids inexistentes (`-1`), que debe responder
`{ok:false, code:404}` **sin escribir**. Antes, leer la función para confirmar que valida
**antes** del primer INSERT. Para una firma vieja eliminada, llamarla sin el parámetro
nuevo debe dar *"Could not find the function"*.

## Cierre

1. Correr `npx tsc --noEmit -p .`, `npx eslint <archivos>` y `npx vitest run`.
2. Escribir la doc en `docs/<tema>-AAAA-MM-DD.md`: problema, solución, despliegue y pruebas
   manuales.
3. Anotar en memoria la RPC y el estado de la migración (pendiente o aplicada).
4. Pedir confirmación para el commit, en main. El push lo hace el usuario.
