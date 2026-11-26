/**
 * PostgREST recorta cada respuesta a un máximo de filas (1000 por defecto en
 * Supabase) sin avisar. Trae el resultado completo pidiendo bloques hasta
 * recibir uno vacío. Avanza según las filas recibidas, por lo que funciona
 * aunque el tope del servidor sea menor que el bloque pedido.
 *
 * La consulta debe tener un orden determinista para no repetir ni saltar filas.
 */
export async function traerTodo<T>(
  pedirBloque: (
    desde: number,
    hasta: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  bloque = 1000,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const filas: T[] = [];
  for (;;) {
    const { data, error } = await pedirBloque(filas.length, filas.length + bloque - 1);
    if (error || !data?.length) return { data: filas, error };
    filas.push(...data);
  }
}
