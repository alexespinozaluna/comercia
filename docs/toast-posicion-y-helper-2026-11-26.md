# Toast: posición y helper de errores

Fecha: 2026-11-26

## Posición

**Motivo:** al vender en la versión móvil, el aviso (abajo a la izquierda) tapaba
la parte inferior de la pantalla y estorbaba los botones del menú. No volver a
ubicarlo abajo.

Los avisos salen **arriba a la derecha** (`top-right`). Se define solo en el
`<Toaster>` de `src/app/layout.tsx`; las llamadas no indican `position`. En
pantallas pequeñas `sonner` los muestra arriba casi a todo el ancho.

## `toastError` (DRY)

`src/lib/toast-error.ts` reemplaza el patrón que se repetía 22 veces en 15
archivos:

```ts
// Antes
toast.error(err instanceof Error ? err.message : "Error al guardar");
// Ahora
toastError(err, "Error al guardar");
toastError(err); // alternativo por defecto: "Error"
```

Usarlo en todo `catch` que muestre el error al usuario. `toast.error("...")`
directo queda para validaciones con texto fijo. Los mensajes visibles no
cambiaron.

## Pendiente

Algunos `catch` muestran un texto fijo y descartan el mensaje del error (por
ejemplo, al guardar cliente, producto, gasto o la venta clásica). Pasarlos a
`toastError` mostraría la causa real; cambia lo que ve el usuario, así que
requiere decidirlo.
