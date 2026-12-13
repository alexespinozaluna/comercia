"use client";

import { use, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Cliente, Documento, Negocio } from "@/types/database";
import { apiGet } from "@/lib/api-client";
import { useResource } from "@/hooks/use-resource";
import { useAppStore } from "@/stores/app-store";
import { esSoloLectura } from "@/lib/permisos";
import { fechaString } from "@/lib/format";
import { saldoActual, textoSaldo } from "@/lib/reportes";
import { EstadoCuentaView } from "@/components/reportes/estado-cuenta";
import { BotonCompartirWhatsApp } from "@/components/shared/boton-compartir-whatsapp";
import { BotonDesactivarLink } from "@/components/shared/boton-desactivar-link";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";

/** Estado de cuenta del cliente (historial completo; el periodo se filtra en la vista). */
export default function EstadoCuentaPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const idCliente = parseInt(use(params).id);
  const soloLectura = esSoloLectura(useAppStore((s) => s.authUser)?.rol);

  const { data, loading } = useResource(
    () =>
      Promise.all([
        apiGet<Cliente | null>(`/api/clientes/${idCliente}`),
        apiGet<Documento[]>(`/api/ventas?idCliente=${idCliente}&sucursales=todas`),
        apiGet<Negocio[]>("/api/negocio"),
      ]),
    [idCliente],
  );
  const cliente = data?.[0];
  const nombre = cliente?.Nombre ?? "Cliente";
  const docs = useMemo(() => data?.[1] ?? [], [data]);
  const sucursales = useMemo(() => data?.[2] ?? [], [data]);
  // Saldo a hoy (no el del periodo filtrado) para el mensaje al cliente.
  const saldoHoy = useMemo(() => saldoActual(docs), [docs]);

  const mensaje = (link: string) =>
    `Estimado/a ${nombre}

Le compartimos su estado de cuenta:

*_${textoSaldo(saldoHoy)}_*
*_Fecha: ${fechaString(new Date())}_*

Ver detalle:
${link}`;

  return (
    <div className="space-y-2 max-w-lg">
      <PageHeader
        title={nombre}
        subtitle="Estado de cuenta"
        onBack={() => router.back()}
        actions={
          cliente && !soloLectura ? (
            <>
              <BotonDesactivarLink tipoRecurso="estado_cuenta_cliente" idRecurso={idCliente} />
              <BotonCompartirWhatsApp
                tipoRecurso="estado_cuenta_cliente"
                idRecurso={idCliente}
                nroTelefono={cliente.NroTelefono}
                mensaje={mensaje}
              />
            </>
          ) : undefined
        }
      />

      {loading ? (
        <LoadingState variant="skeleton-list" count={6} />
      ) : (
        <EstadoCuentaView
          docs={docs}
          sucursales={sucursales}
          nombreCliente={nombre}
          onSelect={(id) => router.push(`/venta-detalle/${id}`)}
        />
      )}
    </div>
  );
}
