import { describe, it, expect } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { traerTodo } from "./traer-todo";

const FILAS = Array.from({ length: 25 }, (_, id) => ({ id }));

/** Servidor simulado que nunca devuelve más de `tope` filas por respuesta. */
const servidor = (tope: number) => async (desde: number, hasta: number) => ({
  data: FILAS.slice(desde, Math.min(hasta + 1, desde + tope)),
  error: null,
});

describe("traerTodo", () => {
  it("junta todos los bloques", async () => {
    const { data } = await traerTodo(servidor(1000), 10);
    expect(data).toEqual(FILAS);
  });

  it("no corta si el tope del servidor es menor que el bloque pedido", async () => {
    const { data } = await traerTodo(servidor(7), 10);
    expect(data).toEqual(FILAS);
  });

  it("propaga el error de un bloque", async () => {
    const error = { message: "falló" };
    const res = await traerTodo(async () => ({ data: null, error }));
    expect(res.error).toBe(error);
  });

  // La misma consulta de Supabase se reutiliza en cada bloque: cada `.range()`
  // debe reemplazar el offset anterior y volver a llamar al servidor.
  it("reutiliza un query builder de Supabase", async () => {
    const offsets: number[] = [];
    const supabase = createClient("http://localhost", "anon", {
      global: {
        fetch: async (input) => {
          const params = new URL(String(input)).searchParams;
          const desde = Number(params.get("offset"));
          offsets.push(desde);
          const filas = FILAS.slice(desde, desde + Number(params.get("limit")));
          return new Response(JSON.stringify(filas), {
            headers: { "Content-Type": "application/json" },
          });
        },
      },
    });
    const query = supabase.from("v_documento").select("*").order("id");

    const { data } = await traerTodo((desde, hasta) => query.range(desde, hasta), 10);

    expect(data).toEqual(FILAS);
    expect(offsets).toEqual([0, 10, 20, 25]);
  });
});
