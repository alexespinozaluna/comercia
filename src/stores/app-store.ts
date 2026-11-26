import { create } from "zustand";
import { AuthUser } from "@/lib/auth-client";
import { rangoDe, type Periodo } from "@/lib/date-utils";
import {
  getLocale,
  getDecimales,
  getSimbolo,
  setLocale as setFormatLocale,
  setDecimales as setFormatDecimales,
  setSimbolo as setFormatSimbolo,
} from "@/lib/format";

interface AppState {
  // Filter state (persisted in sessionStorage)
  periodo: Periodo;
  /** Rango de /ventas-duplicadas: se conserva al volver desde el detalle. */
  periodoDuplicadas: Periodo;

  // Refresh trigger (replaces RefreshService.OnRefresh)
  refreshCounter: number;

  // Auth user
  authUser: AuthUser | null;

  // Formato regional del negocio activo (locale + decimales + símbolo de
  // moneda ya resuelto). Espeja lib/format para que la UI re-renderice.
  locale: string;
  decimales: number;
  simbolo: string;

  // Actions
  setPeriodo: (periodo: Periodo) => void;
  setPeriodoDuplicadas: (periodo: Periodo) => void;
  triggerRefresh: () => void;
  setAuthUser: (user: AuthUser | null) => void;
  setFormato: (locale: string, decimales: number, simbolo: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  periodo: rangoDe("Dia"),
  periodoDuplicadas: rangoDe("Mes"),

  refreshCounter: 0,
  authUser: null,
  locale: getLocale(),
  decimales: getDecimales(),
  simbolo: getSimbolo(),

  setPeriodo: (periodo) => set({ periodo }),
  setPeriodoDuplicadas: (periodoDuplicadas) => set({ periodoDuplicadas }),

  triggerRefresh: () => set((state) => ({ refreshCounter: state.refreshCounter + 1 })),
  setAuthUser: (user) => set({ authUser: user }),
  setFormato: (locale, decimales, simbolo) => {
    setFormatLocale(locale);
    setFormatDecimales(decimales);
    setFormatSimbolo(simbolo);
    set({ locale, decimales, simbolo });
  },
}));