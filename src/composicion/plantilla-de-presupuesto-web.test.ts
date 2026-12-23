import { describe, expect, it, vi } from "vitest";
import { err, ok } from "../primitivas/resultado/resultado";
import type { ContextoOperativo } from "../contexto/contexto";
import { guardarLaPlantilla, verLaPlantilla } from "./plantilla-de-presupuesto-web";
import type { DependenciasDePresupuestosWeb } from "./presupuestos-web";

/**
 * Qué arma la pantalla de la plantilla para los casos de uso (dobles; la base se prueba en `test/integracion/presupuestos-plantilla.test.ts`): primero las imágenes elegidas y después la versión
 * con sus ids; sin firma no se guarda; si una imagen falla no se escribe la versión; y la ficha devuelve textos para el formulario.
 */
const ID = "01a1b2c3-d4e5-7f60-8a9b-0c1d2e3f4a5b";
const OTRO = "01a1b2c3-d4e5-7f60-8a9b-0c1d2e3f4a5c";
const contexto = {} as ContextoOperativo;
const datos = {
  razonSocial: "Prueba SRL",
  cuit: "30123456781",
  banco: "",
  tipoDeCuenta: "",
  cbu: "",
  alias: "",
  telefono: "",
  correo: "",
  web: "",
  direccion: "",
  firmante: "Persona",
  cargo: "Gerencia",
};
const pedido = {
  claveDeGuardado: ID,
  versionEsperada: 0,
  cabeceraId: null,
  firmaId: null,
  datos,
};
const imagen = (id: string) => ({ id, bytes: new Uint8Array([1]) });

function armar() {
  const cargar = vi.fn((_c: unknown, e: { id: string; clase: string }) =>
    Promise.resolve(ok({ imagenId: `guardada-${e.clase}`, yaExistia: false })),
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
  it("carga las imágenes elegidas y guarda la versión con sus ids", async () => {
    const { d, cargar, guardar } = armar();
    const r = await guardarLaPlantilla(d, contexto, pedido, {
      cabecera: imagen(ID),
      firma: imagen(OTRO),
    });
    expect(r).toEqual({ ok: true, dato: { version: 1 } });
    expect(cargar.mock.calls.map((c) => [c[1].clase, c[1].id])).toEqual([
      ["CABECERA", ID],
      ["FIRMA", OTRO],
    ]);
    expect(guardar.mock.calls[0]?.[1]).toEqual({
      id: ID,
      versionEsperada: 0,
      datos,
      cabeceraId: "guardada-CABECERA",
      firmaId: "guardada-FIRMA",
    });
  });

  it("sin elegir archivos conserva las vigentes", async () => {
    const { d, cargar, guardar } = armar();
    await guardarLaPlantilla(
      d,
      contexto,
      { ...pedido, versionEsperada: 2, cabeceraId: ID, firmaId: OTRO },
      { cabecera: null, firma: null },
    );
    expect(cargar).not.toHaveBeenCalled();
    expect(guardar.mock.calls[0]?.[1]).toMatchObject({
      versionEsperada: 2,
      cabeceraId: ID,
      firmaId: OTRO,
    });
  });

  it("sin firma, con un pedido mal formado o si una imagen falla, no se guarda la versión", async () => {
    const { d, cargar, guardar } = armar();
    const nada = { cabecera: null, firma: null };
    expect((await guardarLaPlantilla(d, contexto, pedido, nada)).ok).toBe(false);
    expect(
      (await guardarLaPlantilla(d, contexto, { ...pedido, claveDeGuardado: "x" }, nada)).ok,
    ).toBe(false);
    cargar.mockResolvedValueOnce(err("IMAGEN_INVALIDA") as never);
    const r = await guardarLaPlantilla(d, contexto, pedido, {
      cabecera: null,
      firma: imagen(OTRO),
    });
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
          razonSocial: "Prueba SRL",
          cuit: "30123456781",
          banco: null,
          tipoDeCuenta: null,
          cbu: null,
          alias: null,
          telefono: null,
          correo: null,
          web: null,
          direccion: null,
          firmante: "Persona",
          cargo: "Gerencia",
        },
        cabecera: null,
        firma,
      }),
    );
    expect(await verLaPlantilla(d, contexto)).toEqual({
      ok: true,
      dato: { version: 3, datos, cabecera: null, firma },
    });
  });
});
