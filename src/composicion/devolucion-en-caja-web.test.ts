import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ErrorDeDevolucion } from "../modulos/compras/publico";
import { datosDeLaDevolucion, type DependenciasDeLaDevolucion } from "./devolucion-en-caja-web";

const SUCURSAL = "0b0b0b0b-1111-4222-8333-444444444444";

const dependencias = (veCajas: boolean): DependenciasDeLaDevolucion =>
  ({
    consultasDeEmpresas: () => ({
      sucursalesElegibles: () =>
        Promise.resolve({
          ok: true,
          valor: [{ id: SUCURSAL, nombre: "Centro", activa: true }],
        }),
    }),
    consultasDeCaja: () => ({
      estadoDeLaCaja: () =>
        Promise.resolve(
          veCajas
            ? {
                ok: true,
                valor: {
                  cajas: [
                    { cajaId: "a", nombre: "Mostrador", estado: "ABIERTA" },
                    { cajaId: "b", nombre: "Cerrando", estado: "EN_CIERRE" },
                  ],
                },
              }
            : { ok: false, error: "SIN_PERMISO" },
        ),
    }),
    respuesta: { registrar: () => undefined },
  }) as never;

const rechazo = (porque: ErrorDeDevolucion["porque"]): ErrorDeDevolucion => ({
  error: "DEVOLUCION_EN_CAJA",
  porque,
  sucursalId: SUCURSAL,
  efectivo: "2420.00",
});

describe("lo que la hoja necesita para elegir dónde entra el efectivo", () => {
  const leer = (veCajas: boolean, porque: ErrorDeDevolucion["porque"]) =>
    datosDeLaDevolucion(dependencias(veCajas), {} as ContextoOperativo, rechazo(porque));

  it("ofrece solo las cajas abiertas, con la sucursal y el importe del egreso", async () => {
    expect(await leer(true, "CAJA_CERRADA_PARA_ANULAR")).toEqual({
      efectivo: "2420.00",
      sucursal: "Centro",
      laElegidaNoSirve: false,
      cajas: [{ cajaId: "a", nombre: "Mostrador" }],
    });
  });

  it("que la caja elegida cerró o está en cierre se marca aparte; un permiso o un módulo, no", async () => {
    for (const porque of ["SIN_SESION_ABIERTA", "CAJA_EN_CIERRE", "CAJA_INACTIVA"] as const) {
      expect((await leer(true, porque))?.laElegidaNoSirve, porque).toBe(true);
    }
    for (const porque of ["SIN_PERMISO", "MODULO_NO_ACTIVO"] as const) {
      expect((await leer(true, porque))?.laElegidaNoSirve, porque).toBe(false);
    }
  });

  it("sin poder ver las cajas no devuelve datos (la acción nombra ese permiso)", async () => {
    expect(await leer(false, "CAJA_CERRADA_PARA_ANULAR")).toBeNull();
  });
});
