import { toast } from "sonner";

/**
 * Toast para un error capturado en un `catch`: muestra su mensaje o, si lo
 * lanzado no es un `Error`, el texto alternativo.
 */
export function toastError(err: unknown, alternativo = "Error") {
  toast.error(err instanceof Error ? err.message : alternativo);
}
