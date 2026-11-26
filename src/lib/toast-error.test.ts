import { describe, it, expect, vi, beforeEach } from "vitest";
import { toast } from "sonner";
import { toastError } from "./toast-error";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

describe("toastError", () => {
  beforeEach(() => vi.clearAllMocks());

  it("muestra el mensaje del Error", () => {
    toastError(new Error("No hay caja abierta"), "Error al guardar");
    expect(toast.error).toHaveBeenCalledWith("No hay caja abierta");
  });

  it("usa el texto alternativo si no es un Error", () => {
    toastError("fallo", "Error al guardar");
    expect(toast.error).toHaveBeenCalledWith("Error al guardar");
  });

  it("sin alternativo muestra 'Error'", () => {
    toastError(null);
    expect(toast.error).toHaveBeenCalledWith("Error");
  });
});
