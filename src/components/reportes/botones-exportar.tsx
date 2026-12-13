"use client";

import { FileSpreadsheet, FileText } from "lucide-react";
import { exportarExcel, exportarPdf, type TablaExport } from "@/lib/exportar";
import { toastError } from "@/lib/toast-error";
import { Button } from "@/components/ui/button";

interface BotonesExportarProps {
  tabla: TablaExport;
  nombreArchivo: string;
  /** Título y línea de resumen del PDF. */
  titulo: string;
  resumen: string;
}

/** Botones Excel y PDF de un reporte. */
export function BotonesExportar({ tabla, nombreArchivo, titulo, resumen }: BotonesExportarProps) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="outline" size="sm" onClick={() => exportarExcel(tabla, nombreArchivo)}>
        <FileSpreadsheet className="h-4 w-4" />
        Excel
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          exportarPdf(tabla, nombreArchivo, titulo, resumen).catch((e) =>
            toastError(e, "No se pudo generar el PDF"),
          )
        }
      >
        <FileText className="h-4 w-4" />
        PDF
      </Button>
    </div>
  );
}
