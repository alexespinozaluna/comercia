"use client";

import { numToString, fechaString } from "@/lib/format";
import { BotonCompartirWhatsApp } from "@/components/shared/boton-compartir-whatsapp";

interface BotonCompartirDeudaProps {
  idCliente: number;
  nombreCliente: string;
  totalDeuda: number;
  /** Teléfono del cliente (campo NroTelefono); se usa como destinatario. */
  nroTelefono?: string | null;
}

export function BotonCompartirDeuda({
  idCliente,
  nombreCliente,
  totalDeuda,
  nroTelefono,
}: BotonCompartirDeudaProps) {
  // Mensaje al cliente — montos y fechas SOLO con funciones de @/lib/format.
  const mensaje = (link: string) =>
    `Estimado/a ${nombreCliente}

Le informamos que tiene una deuda pendiente:

*_Deuda: ${numToString(totalDeuda)}_*
*_Fecha: ${fechaString(new Date())}_*

Ver detalle:
${link}`;

  return (
    <BotonCompartirWhatsApp
      tipoRecurso="deuda_cliente"
      idRecurso={idCliente}
      nroTelefono={nroTelefono}
      mensaje={mensaje}
    />
  );
}
