"use client";

import { Button } from "@/components/ui/button";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { apiPost } from "@/lib/api-client";
import { useGuardar } from "@/hooks/use-guardar";

interface BotonCompartirWhatsAppProps {
  /** Recurso del link público (ver RUTAS_PUBLICAS en /api/link-publico). */
  tipoRecurso: string;
  idRecurso: number;
  /** Teléfono del cliente; sin él WhatsApp pide elegir el contacto. */
  nroTelefono?: string | null;
  /** Mensaje a enviar con el link público generado. */
  mensaje: (link: string) => string;
}

// Normaliza a formato wa.me: solo dígitos, con código de país 56.
// "+56937392804" → "56937392804" (quita +); "937392804" → "56937392804" (antepone 56).
function normalizarTelefono(raw: string | null | undefined): string {
  const tel = (raw ?? "").replace(/\D/g, "");
  if (!tel) return "";
  return tel.startsWith("56") ? tel : `56${tel}`;
}

/** Genera (o reutiliza) el link público del recurso y lo abre en WhatsApp con el mensaje. */
export function BotonCompartirWhatsApp({ tipoRecurso, idRecurso, nroTelefono, mensaje }: BotonCompartirWhatsAppProps) {
  const { saving: loading, guardar } = useGuardar();

  const handleWhatsApp = () => guardar(async () => {
    try {
      const { url } = await apiPost<{ token: string; url: string }>("/api/link-publico", {
        tipoRecurso,
        idRecurso,
      });
      const tel = normalizarTelefono(nroTelefono);
      const destino = tel ? `https://wa.me/${tel}` : "https://wa.me/";
      window.open(`${destino}?text=${encodeURIComponent(mensaje(url))}`, "_blank");
    } catch {
      toast.error("Error al generar link");
    }
  });

  return (
    <Button
      size="sm"
      onClick={handleWhatsApp}
      disabled={loading}
      className="gap-1.5 bg-green-600 hover:bg-green-700 text-white shrink-0"
    >
      <MessageCircle className="h-4 w-4" />
      <span className="hidden sm:inline">{loading ? "..." : "WhatsApp"}</span>
    </Button>
  );
}
