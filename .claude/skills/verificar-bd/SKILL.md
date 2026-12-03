---
name: verificar-bd
description: Leer datos o comprobar una migración en la base Supabase de comercia-web SIN escribir nada, desde Node con la clave anon del .env.local. Usar cuando el usuario diga "ya ejecuté el script", "revisa que quedó", "cuántos registros hay sin X", antes de escribir una migración que agrega NOT NULL o quita defaults, o para averiguar de dónde salieron datos raros. Cubre la línea de Node, conteos, llamar una RPC sin efectos, qué NO se puede ver desde aquí y cómo pedírselo al usuario.
---

# Verificar la base sin escribir

Claude **no escribe** en la base: el usuario ejecuta los scripts. Lo que sí se puede hacer
es **leer** con el mismo cliente que usan las rutas (supabase-js con la clave anon).

## La línea

```bash
cd /d/Proyectos/NodeJs/comercia-web; node --env-file=.env.local -e '
const { createClient } = require("@supabase/supabase-js");
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
(async () => {
  // ...
})();
'
```

- Las comillas simples envuelven el script de bash, así que **adentro solo comillas dobles**.
- Nunca imprimir las variables de entorno.

## Recetas

**Conteo sin traer filas:**
```js
const r = await sb.from("DocumentoItem").select("*", { count: "exact", head: true }).is("IdNegocio", null);
console.log(r.count, r.error?.message ?? "");
```

**Agrupar para entender el origen** (traer columnas mínimas y agrupar en JS):
```js
const r = await sb.from("DocumentoItem").select("IdUsuarioCreacion, FechaCreacion, Documento(IdTipoDocumento, IdNegocio, FechaCreacion)").is("IdNegocio", null).limit(1000);
```
Pistas de origen que ya sirvieron:
- **Sin usuario** (`IdUsuarioCreacion` null) → no lo escribió esta app, que siempre audita.
  En este proyecto era la **app MAUI antigua** (ya retirada).
- **Item con `FechaCreacion` distinta a la de su documento** → otra transacción. Las RPC de
  la app escriben todo en una, así que los instantes coinciden.

**Comprobar una RPC sin efectos:** llamarla con ids inexistentes (`-1`).
```js
const r = await sb.rpc("eliminar_cliente_con_direcciones", { p_id_cliente: -1, p_id_tenant: -1, p_id_usuario: null });
// esperado: {"ok":false,"code":404,...}
```
- **Antes de llamarla, leer la función** y confirmar que valida (y sale) **antes del primer
  INSERT/UPDATE**. Si no, no llamarla.
- **Firma cambiada:** llamar con los parámetros viejos tiene que dar *"Could not find the
  function ... in the schema cache"*. Con un parámetro nuevo `DEFAULT NULL`, las dos
  llamadas funcionan; eso también es la prueba de compatibilidad.
- **Una RPC con la misma firma** no se puede verificar así si el cambio está en la rama
  que escribe. Decirlo y pedir la prueba en la app.

**Fechas locales:** la base está en UTC; para comparar con el día del negocio, convertir
con `Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" })`.

## Qué NO se ve desde aquí

El esquema **no** se expone por la API (el OpenAPI de PostgREST viene vacío). No se ven
defaults, NOT NULL, triggers ni índices. Para eso, darle al usuario la consulta y lo que
debe devolver:

```sql
-- columnas: nulabilidad / defaults
SELECT table_name, column_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND column_name = 'IdNegocio';

-- trigger
SELECT tgname FROM pg_trigger WHERE tgname = '<nombre>';
```

**Nunca** comprobar algo intentando escribir, por ejemplo un insert sin tenant para ver si
falla.

## Al terminar

- Informar en tabla qué se verificó y qué no (y por qué).
- Si era una migración pendiente, actualizar la memoria: "aplicada y verificada (fecha)".
- Si apareció algo raro en los datos, preguntarle al usuario qué lo produjo antes de
  decidir. El usuario conoce el sistema (por ejemplo, la app MAUI).
