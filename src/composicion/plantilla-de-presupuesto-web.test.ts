import { describe, expect, it, vi } from "vitest";
import { err, ok } from "../primitivas/resultado/resultado";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  guardarLaPlantilla,
  proponerElTitular,
  verLaPlantilla,
} from "./plantilla-de-presupuesto-web";
import type { DependenciasDePresupuestosWeb } from "./presupuestos-web";

/**
 * Qué arma la pantalla de la plantilla para los casos de uso (dobles; la base se prueba en `test/integracion/presupuestos-plantilla.test.ts`): primero la imagen elegida y después la versión
 * con su id; sin firma no se guarda; si la imagen falla no se escribe la versión; y la ficha devuelve textos para el formulario.
 */
const ID = "01a1b2c3-d4e5-7f60-8a9b-0c1d2e3f4a5b";
const OTRO = "01a1b2c3-d4e5-7f60-8a9b-0c1d2e3f4a5c";
const contexto = {} as ContextoOperativo;
const datos = {
  banco: "",
  tipoDeCuenta: "",
  cbu: "",
  alias: "",
  firmante: "Persona",
  cargo: "Gerencia",
  titular: "",
};
const pedido = {
  claveDeGuardado: ID,
  versionEsperada: 0,
  firmaId: null,
  datos,
};
const imagen = (id: string) => ({ id, bytes: new Uint8Array([1]) });

function armar() {
  const cargar = vi.fn<(c: unknown, e: { id: string }) => Promise<unknown>>(() =>
    Promise.resolve(ok({ imagenId: "guardada-FIRMA", yaExistia: false })),
  );
  const guardar = vi.fn<(c: unknown, e: unknown) => Promise<unknown>>(() =>
    Promise.resolve(ok({ plantilla: { version: 1 }, yaEstaba: false })),
  );
  const ver = vi.fn<() => Promise<unknown>>(() => Promise.resolve(ok(null)));
  const d = {
    casosDeUso: () => ({
      cargarImagenDePlantilla: cargar,
      guardarPlantillaDePresupuesto: guardar,
    }),
    consultas: () => ({ verPlantillaDePresupuesto: ver }),
    respuesta: { registrar: () => undefined },
  } as unknown as DependenciasDePresupuestosWeb;
  return { d, cargar, guardar, ver };
}

describe("guardar la plantilla desde la pantalla", () => {
  it("carga la firma elegida y guarda la versión con su id", async () => {
    const { d, cargar, guardar } = armar();
    const r = await guardarLaPlantilla(d, contexto, pedido, imagen(OTRO));
    expect(r).toEqual({ ok: true, dato: { version: 1 } });
    expect(cargar.mock.calls.map((c) => c[1].id)).toEqual([OTRO]);
    expect(guardar.mock.calls[0]?.[1]).toEqual({
      id: ID,
      versionEsperada: 0,
      datos,
      firmaId: "guardada-FIRMA",
    });
  });

  it("sin elegir archivo conserva la vigente", async () => {
    const { d, cargar, guardar } = armar();
    await guardarLaPlantilla(d, contexto, { ...pedido, versionEsperada: 2, firmaId: OTRO }, null);
    expect(cargar).not.toHaveBeenCalled();
    expect(guardar.mock.calls[0]?.[1]).toMatchObject({ versionEsperada: 2, firmaId: OTRO });
  });

  it("sin firma, con un pedido mal formado o si una imagen falla, no se guarda la versión", async () => {
    const { d, cargar, guardar } = armar();
    expect((await guardarLaPlantilla(d, contexto, pedido, null)).ok).toBe(false);
    expect(
      (await guardarLaPlantilla(d, contexto, { ...pedido, claveDeGuardado: "x" }, null)).ok,
    ).toBe(false);
    cargar.mockResolvedValueOnce(err("IMAGEN_INVALIDA"));
    const r = await guardarLaPlantilla(d, contexto, pedido, imagen(OTRO));
    expect(r.ok).toBe(false);
    expect(guardar).not.toHaveBeenCalled();
  });
});

describe("la ficha de la plantilla", () => {
  it("sin plantilla devuelve nada; con una, los datos vacíos como texto vacío", async () => {
    const { d, ver } = armar();
    expect(await verLaPlantilla(d, contexto)).toEqual({ ok: true, dato: null });
    const firma = { id: OTRO, enlace: null };
    ver.mockResolvedValueOnce(
      ok({
        plantilla: {
          version: 3,
          banco: null,
          tipoDeCuenta: null,
          cbu: null,
          alias: null,
          firmante: "Persona",
          cargo: "Gerencia",
          titular: "",
        },
        firma,
      }),
    );
    expect(await verLaPlantilla(d, contexto)).toEqual({
      ok: true,
      dato: { version: 3, datos, firma },
    });
  });
});

describe("la razón social propuesta como titular", () => {
  function conRazonSocial(razonSocial: string | null) {
    const ver = vi.fn(() => Promise.resolve(ok(razonSocial)));
    const d = {
      consultas: () => ({ verTitularPropuesto: ver }),
      respuesta: { registrar: () => undefined },
    } as unknown as DependenciasDePresupuestosWeb;
    return { d, ver };
  }

  it("sin plantilla guardada viene propuesta; sin Datos fiscales, vacía", async () => {
    const { d } = conRazonSocial("Hostería de Prueba SRL");
    expect(await proponerElTitular(d, contexto, false)).toBe("Hostería de Prueba SRL");
    expect(await proponerElTitular(conRazonSocial(null).d, contexto, false)).toBe("");
  });

  it("con una plantilla guardada no se propone: el titular borrado no vuelve, tampoco al cambiar otro dato", async () => {
    const { d, ver } = conRazonSocial("Hostería de Prueba SRL");
    expect(await proponerElTitular(d, contexto, true)).toBe("");
    expect(ver).not.toHaveBeenCalled();
  });
});
