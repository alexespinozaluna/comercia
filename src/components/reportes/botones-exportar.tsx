"use client";

import { FileSpreadsheet, FileText } from "lucide-react";
import { exportarExcel, exportarPdf, type TablaExport } from "@/lib/exportar";
import { textoDesdeHasta, type Periodo } from "@/lib/date-utils";
import { toastError } from "@/lib/toast-error";
import { Button } from "@/components/ui/button";

interface BotonesExportarProps {
  tabla: TablaExport;
  periodo: Periodo;
  /** Inicio del nombre del archivo; se le agregan las fechas del periodo. */
  prefijoArchivo: string;
  titulo: string;
  resumen: string;
}

/** Botones Excel y PDF de un reporte; ambos llevan título, "Desde … hasta …" y resumen. */
export function BotonesExportar({ tabla, periodo, prefijoArchivo, titulo, resumen }: BotonesExportarProps) {
  const nombreArchivo = `${prefijoArchivo}_${periodo.fechaInicio}_${periodo.fechaFin}`;
  const encabezado = [titulo, textoDesdeHasta(periodo), resumen];
  return (
    <div className="flex justify-end gap-2">
      <Button variant="outline" size="sm" onClick={() => exportarExcel(tabla, nombreArchivo, encabezado)}>
        <FileSpreadsheet className="h-4 w-4" />
        Excel
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          exportarPdf(tabla, nombreArchivo, encabezado).catch((e) => toastError(e, "No se pudo generar el PDF"))
        }
      >
        <FileText className="h-4 w-4" />
        PDF
      </Button>
    </div>
  );
}
