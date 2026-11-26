"use client";

import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import {
  TIPOS_PERIODO,
  etiquetaPeriodo,
  mesesDelAnio,
  moverPeriodo,
  rangoDe,
  type Periodo,
  type TipoPeriodo,
} from "@/lib/date-utils";
import { parseDateOnly, toInputDate } from "@/lib/format";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Años ofrecidos en el selector "Año" (actual y anteriores). */
const ANIOS_VISIBLES = 5;
/** Descarta fechas a medio teclear en el input (año "0002", "0202"...). */
const FECHA_MINIMA = "2000-01-01";

const PILL = "h-7 rounded-full text-xs font-medium transition-colors";
const PILL_INACTIVA = "bg-muted/60 text-muted-foreground hover:bg-muted";
const PILL_ACTIVA = "bg-brand-surface text-brand-dark";
const OPCION =
  "h-9 rounded-md text-xs font-medium transition-colors hover:bg-accent disabled:opacity-40 disabled:pointer-events-none";

interface SelectorProps {
  value: Periodo;
  onSelect: (periodo: Periodo) => void;
}

interface DateFilterBarProps {
  value: Periodo;
  onChange: (periodo: Periodo) => void;
}

export function DateFilterBar({ value, onChange }: DateFilterBarProps) {
  const [open, setOpen] = useState(false);
  const hoy = toInputDate();

  // Flechas ‹ ›: un rango libre no tiene "anterior/siguiente".
  const anterior = value.tipo === "Rango" ? null : moverPeriodo(value.tipo, value.fechaInicio, -1);
  const siguiente = value.tipo === "Rango" ? null : moverPeriodo(value.tipo, value.fechaInicio, 1);

  const handleSelectTipo = (tipo: TipoPeriodo) => {
    if (tipo === "Rango") {
      // Parte de las fechas actuales y abre el selector para ajustarlas.
      onChange({ ...value, tipo });
      setOpen(true);
    } else {
      onChange(rangoDe(tipo));
    }
  };

  const handleSelect = (periodo: Periodo) => {
    onChange(periodo);
    setOpen(false);
  };

  return (
    <div className="flex items-center gap-x-3 gap-y-2 flex-wrap">
      {/* Tipo pills */}
      <div className="flex gap-1">
        {TIPOS_PERIODO.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => handleSelectTipo(t.key)}
            aria-pressed={value.tipo === t.key}
            className={cn(PILL, "px-2.5", value.tipo === t.key ? PILL_ACTIVA : PILL_INACTIVA)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ‹ periodo ▾ › */}
      <div className="flex items-center gap-1">
        {anterior && (
          <button
            type="button"
            onClick={() => onChange(anterior)}
            aria-label="Periodo anterior"
            className={cn(PILL, PILL_INACTIVA, "w-7 flex items-center justify-center")}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}

        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            className={cn(PILL, PILL_INACTIVA, "flex items-center gap-1 px-3 outline-none")}
          >
            <span>{etiquetaPeriodo(value)}</span>
            <ChevronDown className="h-3 w-3 shrink-0" />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-60">
            {value.tipo === "Mes" ? (
              <SelectorMes value={value} onSelect={handleSelect} />
            ) : value.tipo === "Ano" ? (
              <SelectorAnio value={value} onSelect={handleSelect} />
            ) : (
              <SelectorFechas value={value} onSelect={handleSelect} />
            )}
          </PopoverContent>
        </Popover>

        {siguiente && (
          <button
            type="button"
            onClick={() => onChange(siguiente)}
            disabled={siguiente.fechaInicio > hoy}
            aria-label="Periodo siguiente"
            className={cn(
              PILL,
              PILL_INACTIVA,
              "w-7 flex items-center justify-center disabled:opacity-40 disabled:pointer-events-none",
            )}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Cuadrícula Ene–Dic con navegación de año. */
function SelectorMes({ value, onSelect }: SelectorProps) {
  const [anio, setAnio] = useState(() => parseDateOnly(value.fechaInicio).getFullYear());
  const hoy = toInputDate();
  const anioActual = new Date().getFullYear();

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setAnio(anio - 1)}
          aria-label="Año anterior"
          className={cn(OPCION, "w-9 flex items-center justify-center")}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-sm font-semibold tabular-nums">{anio}</span>
        <button
          type="button"
          onClick={() => setAnio(anio + 1)}
          disabled={anio >= anioActual}
          aria-label="Año siguiente"
          className={cn(OPCION, "w-9 flex items-center justify-center")}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1">
        {mesesDelAnio(anio).map(({ etiqueta, ...mes }) => (
          <button
            key={mes.fechaInicio}
            type="button"
            onClick={() => onSelect(mes)}
            disabled={mes.fechaInicio > hoy}
            className={cn(OPCION, mes.fechaInicio === value.fechaInicio && PILL_ACTIVA)}
          >
            {etiqueta}
          </button>
        ))}
      </div>
    </div>
  );
}

function SelectorAnio({ value, onSelect }: SelectorProps) {
  const anioActual = new Date().getFullYear();

  return (
    <div className="flex flex-col gap-1">
      {Array.from({ length: ANIOS_VISIBLES }, (_, i) => {
        const periodo = rangoDe("Ano", new Date(anioActual - i, 0, 1));
        return (
          <button
            key={periodo.fechaInicio}
            type="button"
            onClick={() => onSelect(periodo)}
            className={cn(OPCION, periodo.fechaInicio === value.fechaInicio && PILL_ACTIVA)}
          >
            {anioActual - i}
          </button>
        );
      })}
    </div>
  );
}

/** Día y Semana: una fecha. Rango: Desde / Hasta. */
function SelectorFechas({ value, onSelect }: SelectorProps) {
  const [desde, setDesde] = useState(value.fechaInicio);
  const [hasta, setHasta] = useState(value.fechaFin);
  const { tipo } = value;
  const esRango = tipo === "Rango";
  const hoy = toInputDate();

  const valido = esRango
    ? desde >= FECHA_MINIMA && hasta >= desde
    : desde >= FECHA_MINIMA && desde <= hoy;

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valido) return;
        onSelect(
          tipo === "Rango"
            ? { tipo, fechaInicio: desde, fechaFin: hasta }
            : rangoDe(tipo, parseDateOnly(desde)),
        );
      }}
    >
      <label className="block text-xs font-medium text-muted-foreground">
        {esRango ? "Desde" : tipo === "Semana" ? "Semana del día" : "Día"}
        <Input
          type="date"
          value={desde}
          max={esRango ? undefined : hoy}
          onChange={(e) => setDesde(e.target.value)}
          className="mt-1 h-9 text-foreground"
        />
      </label>
      {esRango && (
        <label className="block text-xs font-medium text-muted-foreground">
          Hasta
          <Input
            type="date"
            value={hasta}
            min={desde}
            onChange={(e) => setHasta(e.target.value)}
            className="mt-1 h-9 text-foreground"
          />
        </label>
      )}
      <Button
        type="submit"
        disabled={!valido}
        className="w-full h-9 bg-brand hover:bg-brand-dark text-white"
      >
        Aplicar
      </Button>
    </form>
  );
}
