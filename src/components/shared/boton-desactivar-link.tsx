"use client";

import { Link2Off } from "lucide-react";
import { toast } from "sonner";
import { apiDelete } from "@/lib/api-client";
import { toastError } from "@/lib/toast-error";
import { useGuardar } from "@/hooks/use-guardar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

interface BotonDesactivarLinkProps {
  /** Mismo recurso que usa BotonCompartirWhatsApp. */
  tipoRecurso: string;
  idRecurso: number;
}

/**
 * Desactiva el link público del recurso: el link ya compartido deja de abrir.
 * Al volver a compartir se genera uno nuevo.
 */
export function BotonDesactivarLink({ tipoRecurso, idRecurso }: BotonDesactivarLinkProps) {
  const { saving, guardar } = useGuardar();

  const desactivar = () =>
    guardar(async () => {
      try {
        await apiDelete(
          `/api/link-publico?tipoRecurso=${encodeURIComponent(tipoRecurso)}&idRecurso=${idRecurso}`,
        );
        toast.success("Link desactivado");
      } catch (e) {
        toastError(e, "No se pudo desactivar el link");
      }
    });

  return (
    <AlertDialog>
      <AlertDialogTrigger
        disabled={saving}
        aria-label="Desactivar link compartido"
        title="Desactivar link compartido"
        className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors shrink-0 disabled:opacity-50"
      >
        <Link2Off className="h-5 w-5" />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Desactivar el link compartido?</AlertDialogTitle>
          <AlertDialogDescription>
            Quien tenga el link ya no podrá abrirlo. Si vuelves a compartir, se genera un link nuevo.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={desactivar} className="bg-destructive hover:bg-destructive/90">
            Desactivar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
