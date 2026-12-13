import { notFound } from "next/navigation";
import { BotonDesactivarLink } from "@/components/shared/boton-desactivar-link";

// Ruta solo de desarrollo: 404 en producción. Usada por e2e/estado-cuenta.spec.ts.
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="p-6">
      <BotonDesactivarLink tipoRecurso="estado_cuenta_cliente" idRecurso={7} />
    </div>
  );
}
