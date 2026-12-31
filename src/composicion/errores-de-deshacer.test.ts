import { describe, expect, it } from "vitest";
import { traducirErrorAlDeshacer } from "./errores-de-reservas";

describe("lo que ve quien no puede deshacer", () => {
  it.each([
    ["VERSION_DESACTUALIZADA", "FISCAL_VERSION_DESACTUALIZADA"],
    ["RECURSO_OCUPADO", "RESERVAS_DESHACER_OCUPADA"],
    ["DESHACER_CON_PERMISO", "RESERVAS_DESHACER_CON_PERMISO"],
    ["SENA_RESUELTA", "RESERVAS_DESHACER_SENA"],
    ["CUENTA_CERRADA", "RESERVAS_DESHACER_CUENTA_CERRADA"],
    ["FACTURA_VIGENTE", "RESERVAS_DESHACER_CON_FACTURA"],
    ["COBRO_AL_SALIR", "RESERVAS_DESHACER_CON_COBRO"],
    ["ENTRADA_CON_CONSUMOS", "RESERVAS_DESHACER_CON_CONSUMOS"],
    ["ENTRADA_CON_COBROS", "RESERVAS_DESHACER_CON_PAGOS"],
    ["HABITACION_BLOQUEADA", "RESERVAS_DESHACER_BLOQUEADA"],
    ["MOTIVO_INVALIDO", "RESERVAS_DESHACER_SIN_MOTIVO"],
  ])("%s sale como %s", (interno, publico) => {
    expect(traducirErrorAlDeshacer(interno)).toEqual({ codigo: publico });
  });
});
