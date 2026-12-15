import { beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";

/**
 * El servidor de los platos de «Carta en línea» (`apps/web/servidor/platos-de-la-carta.ts`, DEC-CAT-048): ↑/↓ toma la posición y el sentido del botón tocado (uno y solo uno de `subir`/`bajar`) y lo
 * demás de lo ligado por la página; la foto lee la dirección y «Mostrar en la carta» como texto (lo ausente llega `undefined`); «Ocultar» es en este local con el caso de siempre y «Volver a mostrar» el de
 * la lista de ocultos; tras CUALQUIER resultado se vuelve a pedir la pantalla; la miniatura sin sucursal es un 404 neutro, sin pedir nada.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const mundo = vi.hoisted(() => ({
  pedidos: [] as unknown[][],
  ocultados: [] as unknown[][],
  mostrados: [] as unknown[][],
  fotos: [] as unknown[][],
  sucursal: "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f",
}));
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: { casosDeUsoDeCarta: () => ({}), consultasDeCatalogo: () => ({}) },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({ dependenciasDeSesion: { respuesta: {} } }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => Promise<unknown>) => hacer({ empresaId: "e1" }),
}));
vi.mock("../../apps/web/servidor/carta-en-linea", () => ({
  sucursalDeLaCarta: () => Promise.resolve(mundo.sucursal),
}));
vi.mock("../../apps/web/servidor/ocultar", () => ({
  ocultarOMostrar: (...args: unknown[]) => {
    mundo.ocultados.push(args);
    return Promise.resolve({ error: null });
  },
  volverAMostrar: (...args: unknown[]) => {
    mundo.mostrados.push(args);
    return Promise.resolve({ error: null });
  },
}));
vi.mock("../../src/composicion/platos-de-la-carta-web", () => ({
  moverElRenglon: (...args: unknown[]) => {
    mundo.pedidos.push(args);
    return Promise.resolve({ ok: true, dato: { yaEstaba: false } });
  },
  guardarLaFotoDelPlato: (...args: unknown[]) => {
    mundo.pedidos.push(args);
    return Promise.resolve({ ok: true, dato: { version: 2 } });
  },
  fotoDelPlatoParaAdministrar: (...args: unknown[]) => {
    mundo.fotos.push(args);
    return Promise.resolve(null);
  },
  verLosPlatos: vi.fn(),
}));

import {
  atenderLaFotoDelPlato,
  guardarLaFotoDelPlatoDeLaCarta,
  moverElRenglonDeLaCarta,
  mostrarElPlatoDeLaCarta,
  ocultarElPlatoDeLaCarta,
} from "../../apps/web/servidor/platos-de-la-carta";

const LIGADO = {
  seccionId: "7e2a1b3c-4d5e-4f60-8a1b-2c3d4e5f6a7b",
  versionDelOrden: 3,
  renglones: [{ tipo: "PRODUCTO" as const, id: "p-1" }],
};
const formulario = (campos: Record<string, string>) => {
  const datos = new FormData();
  for (const [k, v] of Object.entries(campos)) datos.set(k, v);
  return datos;
};

beforeEach(() => {
  Object.assign(mundo, { pedidos: [], ocultados: [], mostrados: [], fotos: [] });
  vi.mocked(revalidatePath).mockClear();
});

describe("moverElRenglonDeLaCarta", () => {
  it("toma la posición y el sentido del botón tocado y lo demás de lo ligado; vuelve a pedir la pantalla", async () => {
    expect(await moverElRenglonDeLaCarta(LIGADO, formulario({ bajar: "0" }))).toEqual({
      error: null,
    });
    expect(mundo.pedidos[0]?.[2]).toEqual({ ...LIGADO, posicion: "0", hacia: "BAJAR" });
    await moverElRenglonDeLaCarta(LIGADO, formulario({ subir: "2" }));
    expect(mundo.pedidos[1]?.[2]).toEqual({ ...LIGADO, posicion: "2", hacia: "SUBIR" });
    expect(revalidatePath).toHaveBeenCalledWith("/catalogo/carta-en-linea");
  });

  it("sin ninguno de los dos, o con los dos, es el genérico sin pedir nada (y vuelve a pedir la pantalla)", async () => {
    for (const campos of [{}, { subir: "1", bajar: "1" }]) {
      const r = await moverElRenglonDeLaCarta(LIGADO, formulario(campos));
      expect(r.error?.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    }
    expect(mundo.pedidos).toEqual([]);
    expect(revalidatePath).toHaveBeenCalledTimes(2);
  });
});

describe("la hoja del plato", () => {
  it("«Guardar» manda la dirección y «Mostrar en la carta» como en la ficha; lo ausente llega `undefined`", async () => {
    const ligado = { productoId: "p-1", versionEsperada: 7 };
    await guardarLaFotoDelPlatoDeLaCarta(
      ligado,
      formulario({
        foto: "https://res.cloudinary.com/demo/image/upload/v1/a.jpg",
        fotoVisible: "false",
      }),
    );
    expect(mundo.pedidos[0]?.slice(2)).toEqual([
      ligado,
      { foto: "https://res.cloudinary.com/demo/image/upload/v1/a.jpg", fotoVisible: false },
    ]);
    await guardarLaFotoDelPlatoDeLaCarta(ligado, formulario({ foto: "" }));
    expect(mundo.pedidos[1]?.[3]).toEqual({ foto: "", fotoVisible: undefined });
  });

  it("«Ocultar» es en este local con el caso de siempre; «Volver a mostrar», el de la lista de ocultos; los dos vuelven a pedir la pantalla", async () => {
    await ocultarElPlatoDeLaCarta("p-1");
    expect(mundo.ocultados).toEqual([["p-1", "LOCAL", true]]);
    await mostrarElPlatoDeLaCarta("p-2");
    expect(mundo.mostrados).toEqual([[["p-2"]]]);
    expect(revalidatePath).toHaveBeenCalledWith("/catalogo/carta-en-linea");
  });
});

describe("atenderLaFotoDelPlato", () => {
  it("sin sucursal es un 404 sin pedir nada; con sucursal pide la foto con la sucursal del servidor", async () => {
    mundo.sucursal = "";
    expect((await atenderLaFotoDelPlato("p-1", "1.webp")).status).toBe(404);
    expect(mundo.fotos).toEqual([]);
    mundo.sucursal = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
    expect((await atenderLaFotoDelPlato("p-1", "1.webp")).status).toBe(404);
    expect(mundo.fotos[0]?.[2]).toEqual({
      sucursalId: mundo.sucursal,
      productoId: "p-1",
      tramoDeVersion: "1.webp",
    });
  });
});
