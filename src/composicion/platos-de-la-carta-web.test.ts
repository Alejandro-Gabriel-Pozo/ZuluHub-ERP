import { describe, expect, it, vi } from "vitest";
import { crearMemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import type { ContextoOperativo } from "../contexto/contexto";
import type { PlatosDeLaCartaLeidos } from "../modulos/catalogo/publico";
import {
  fotoDelPlatoParaAdministrar,
  guardarLaFotoDelPlato,
  moverElRenglon,
  rutaDeLaFotoDelPlato,
  verLosPlatos,
  type DependenciasDePlatosDeLaCartaWeb,
} from "./platos-de-la-carta-web";

/**
 * Los platos de «Carta en línea» (DEC-CAT-048) sin base: qué arma la lectura (orden, precio, «Oculto», miniatura solo con cuenta activa), qué lista manda ↑/↓ al caso de uso, cómo llega la foto y
 * qué sirve la ruta de la miniatura. Con la base real: `test/integracion/platos-de-la-carta-web.test.ts`.
 */
const CONTEXTO = { empresaId: "e", personaId: "p" } as unknown as ContextoOperativo;
const SUC = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const SEC = "7e2a1b3c-4d5e-4f60-8a1b-2c3d4e5f6a7b";
const P1 = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const P2 = "1f2e3d4c-5b6a-4978-8a69-5b4c3d2e1f0a";
const P3 = "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d";
const FOTO = {
  proveedor: "CLOUDINARY" as const,
  cuenta: "demo",
  idPublico: "platos/provoleta",
  version: "1700000000",
  extension: "jpg",
};
const paraLaCarta = (id: string, nombre: string, extra = {}) => ({
  id,
  nombre,
  descripcion: null,
  activo: true,
  precioBase: { precio: "6800", sucursalId: null },
  grupos: [],
  foto: null,
  fotoVisible: true,
  ...extra,
});
const LEIDOS: PlatosDeLaCartaLeidos = {
  secciones: [
    {
      id: SEC,
      nombre: "Entradas",
      activa: true,
      orden: { seccionId: SEC, modo: "A_MANO", version: 3 },
    },
    { id: "apagada", nombre: "Viejas", activa: false, orden: null },
  ],
  platos: [
    { id: P1, nombre: "Provoleta", version: 2, seccionId: SEC, orden: 1 },
    { id: P2, nombre: "Empanada", version: 5, seccionId: SEC, orden: 0 },
    { id: P3, nombre: "Soda", version: 1, seccionId: null, orden: null },
  ],
  familias: [],
  ocultos: [{ productoId: P2, sucursalId: null }],
  paraLaCarta: [
    paraLaCarta(P1, "Provoleta", { foto: FOTO, fotoVisible: false }),
    paraLaCarta(P2, "Empanada", { precioBase: null, foto: { ...FOTO, cuenta: "retirada" } }),
  ],
  cuentasDeImagen: ["demo"],
};

const dependencias = (extra: Partial<DependenciasDePlatosDeLaCartaWeb> = {}) => {
  const ordenar = vi.fn(() =>
    Promise.resolve({
      ok: true as const,
      valor: { versionDelOrden: 4, yaEstaba: false, movidos: 2 },
    }),
  );
  const foto = vi.fn(() => Promise.resolve({ ok: true as const, valor: { version: 9 } }));
  const verPlatos = vi.fn(() => Promise.resolve({ ok: true as const, valor: LEIDOS }));
  const verProducto = vi.fn(() =>
    Promise.resolve({ ok: true as const, valor: { producto: { foto: FOTO } } }),
  );
  const traer = vi.fn(() => Promise.resolve({ ok: true as const, valor: new Uint8Array([1, 2]) }));
  const d = {
    casosDeUso: () => ({ ordenarRenglonesDeSeccion: ordenar, editarFotoDeProducto: foto }),
    consultas: () => ({ verPlatosDeLaCarta: verPlatos, verProducto }),
    respuesta: { registrar: () => undefined },
    traedorDeImagen: () => ({ traerImagenDelPortal: traer }),
    memoriaDeImagenes: () => crearMemoriaDeLogos(() => 0),
    ...extra,
  } as unknown as DependenciasDePlatosDeLaCartaWeb;
  return { d, ordenar, foto, verPlatos, traer };
};

describe("verLosPlatos", () => {
  it("una sección: en su orden a mano, con precio o `null`, «Oculto» y miniatura solo si la cuenta está activa; chips de las secciones ACTIVAS", async () => {
    const { d, verPlatos } = dependencias();
    const r = await verLosPlatos(d, CONTEXTO, { sucursalId: SUC, seccionId: SEC });
    expect(verPlatos).toHaveBeenCalledWith(CONTEXTO, { sucursalId: SUC, seccionId: SEC });
    if (!r.ok) throw new Error("se esperaba ok");
    expect(r.dato.secciones).toEqual([{ id: SEC, nombre: "Entradas", cantidad: 2 }]);
    expect(r.dato.sinSeccion).toBe(1);
    expect(r.dato.elegida).toEqual({
      seccionId: SEC,
      versionDelOrden: 3,
      renglones: [
        {
          tipo: "PRODUCTO",
          id: P2,
          nombre: "Empanada",
          version: 5,
          precio: null,
          oculto: true,
          foto: {
            direccion:
              "https://res.cloudinary.com/retirada/image/upload/v1700000000/platos/provoleta.jpg",
            miniatura: null,
          },
          fotoVisible: true,
        },
        {
          tipo: "PRODUCTO",
          id: P1,
          nombre: "Provoleta",
          version: 2,
          precio: "$ 6.800",
          oculto: false,
          foto: {
            direccion:
              "https://res.cloudinary.com/demo/image/upload/v1700000000/platos/provoleta.jpg",
            miniatura: rutaDeLaFotoDelPlato(P1, "1700000000"),
          },
          fotoVisible: false,
        },
      ],
    });
  });

  it("los sin sección sin versión del orden; ninguna o una sección que no está, sin lista; un error de la consulta pasa traducido", async () => {
    const { d } = dependencias();
    const sin = await verLosPlatos(d, CONTEXTO, { sucursalId: SUC, seccionId: null });
    expect(sin.ok && sin.dato.elegida?.versionDelOrden).toBeNull();
    expect(sin.ok && sin.dato.elegida?.renglones.map((r) => r.id)).toEqual([]);
    expect((await verLosPlatos(d, CONTEXTO, { sucursalId: SUC })).ok && true).toBe(true);
    const ninguna = await verLosPlatos(d, CONTEXTO, { sucursalId: SUC });
    expect(ninguna.ok && ninguna.dato.elegida).toBeNull();
    const apagada = await verLosPlatos(d, CONTEXTO, { sucursalId: SUC, seccionId: "apagada" });
    expect(apagada.ok && apagada.dato.elegida).toBeNull();
    const conError = dependencias({
      consultas: () =>
        ({
          verPlatosDeLaCarta: () => Promise.resolve({ ok: false, error: "SIN_PERMISO" }),
        }) as never,
    });
    const r = await verLosPlatos(conError.d, CONTEXTO, { sucursalId: SUC });
    expect(r.ok).toBe(false);
  });
});

describe("moverElRenglon", () => {
  const vista = {
    seccionId: SEC,
    versionDelOrden: 3,
    renglones: [
      { tipo: "PRODUCTO", id: P2 },
      { tipo: "FAMILIA", id: P3 },
      { tipo: "PRODUCTO", id: P1 },
    ],
  };

  it("↓ y ↑ mandan la lista ENTERA con el cambio, en «A mano» y con la versión vista; «ya estaba» pasa tal cual", async () => {
    const { d, ordenar } = dependencias();
    expect(await moverElRenglon(d, CONTEXTO, { ...vista, posicion: 0, hacia: "BAJAR" })).toEqual({
      ok: true,
      dato: { yaEstaba: false },
    });
    expect(ordenar).toHaveBeenLastCalledWith(CONTEXTO, {
      seccionId: SEC,
      versionDelOrdenEsperada: 3,
      modo: "A_MANO",
      renglones: [vista.renglones[1], vista.renglones[0], vista.renglones[2]],
    });
    await moverElRenglon(d, CONTEXTO, { ...vista, posicion: "2", hacia: "SUBIR" });
    expect(ordenar).toHaveBeenLastCalledWith(CONTEXTO, {
      seccionId: SEC,
      versionDelOrdenEsperada: 3,
      modo: "A_MANO",
      renglones: [vista.renglones[0], vista.renglones[2], vista.renglones[1]],
    });
  });

  it("un pedido mal formado o un movimiento imposible es el genérico y no llama al caso de uso", async () => {
    const { d, ordenar } = dependencias();
    for (const malo of [
      { ...vista, posicion: 0, hacia: "SUBIR" },
      { ...vista, posicion: 2, hacia: "BAJAR" },
      { ...vista, posicion: 7, hacia: "BAJAR" },
      { ...vista, posicion: -1, hacia: "BAJAR" },
      { ...vista, posicion: 0, hacia: "AL_COSTADO" },
      { ...vista, seccionId: "no-es-un-id", posicion: 0, hacia: "BAJAR" },
      { ...vista, renglones: [], posicion: 0, hacia: "BAJAR" },
      {
        ...vista,
        renglones: [{ tipo: "OTRO", id: P1 }, ...vista.renglones],
        posicion: 0,
        hacia: "BAJAR",
      },
    ]) {
      const r = await moverElRenglon(d, CONTEXTO, malo);
      expect(!r.ok && r.error.codigo, JSON.stringify(malo)).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    }
    expect(ordenar).not.toHaveBeenCalled();
  });

  it("un rechazo del caso de uso (versión vieja, sin permiso) sale como error", async () => {
    const { d } = dependencias({
      casosDeUso: () =>
        ({
          ordenarRenglonesDeSeccion: () =>
            Promise.resolve({ ok: false, error: "VERSION_DESACTUALIZADA" }),
        }) as never,
    });
    expect((await moverElRenglon(d, CONTEXTO, { ...vista, posicion: 0, hacia: "BAJAR" })).ok).toBe(
      false,
    );
  });
});

describe("guardarLaFotoDelPlato", () => {
  it("lee la foto como la ficha (vacía la quita, una de Cloudinary en partes) y la manda con la versión vista", async () => {
    const { d, foto } = dependencias();
    expect(
      await guardarLaFotoDelPlato(
        d,
        CONTEXTO,
        { productoId: P1, versionEsperada: 2 },
        {
          foto: "https://res.cloudinary.com/demo/image/upload/v1700000000/platos/provoleta.jpg",
          fotoVisible: false,
        },
      ),
    ).toEqual({ ok: true, dato: { version: 9 } });
    expect(foto).toHaveBeenLastCalledWith(CONTEXTO, {
      productoId: P1,
      versionEsperada: 2,
      foto: FOTO,
      fotoVisible: false,
    });
    await guardarLaFotoDelPlato(d, CONTEXTO, { productoId: P1, versionEsperada: 2 }, { foto: "" });
    expect(foto).toHaveBeenLastCalledWith(CONTEXTO, {
      productoId: P1,
      versionEsperada: 2,
      foto: null,
      fotoVisible: undefined,
    });
  });

  it("una dirección que no es de Cloudinary o un producto mal ligado es el genérico sin llamar al caso de uso", async () => {
    const { d, foto } = dependencias();
    for (const [ligado, crudo] of [
      [{ productoId: P1, versionEsperada: 2 }, { foto: "https://ejemplo.test/a.jpg" }],
      [{ productoId: "x", versionEsperada: 2 }, { foto: "" }],
    ] as const) {
      expect((await guardarLaFotoDelPlato(d, CONTEXTO, ligado, crudo)).ok).toBe(false);
    }
    expect(foto).not.toHaveBeenCalled();
  });
});

describe("fotoDelPlatoParaAdministrar", () => {
  const pedir = (d: DependenciasDePlatosDeLaCartaWeb, extra = {}) =>
    fotoDelPlatoParaAdministrar(d, CONTEXTO, {
      sucursalId: SUC,
      productoId: P1,
      tramoDeVersion: "1700000000.webp",
      ...extra,
    });

  it("trae la foto guardada con su versión y cuenta activa", async () => {
    const { d, traer } = dependencias();
    expect(await pedir(d)).toEqual(new Uint8Array([1, 2]));
    expect(traer).toHaveBeenCalledTimes(1);
  });

  it("una versión que no es la guardada, sin extensión, un id malo o una cuenta no activa es `null` sin salir a buscarla", async () => {
    const { d, traer } = dependencias();
    expect(await pedir(d, { tramoDeVersion: "1600000000.webp" })).toBeNull();
    expect(await pedir(d, { tramoDeVersion: "1700000000" })).toBeNull();
    expect(await pedir(d, { productoId: "x" })).toBeNull();
    const sinCuenta = dependencias({
      consultas: () =>
        ({
          verProducto: () =>
            Promise.resolve({
              ok: true,
              valor: { producto: { foto: { ...FOTO, cuenta: "otra" } } },
            }),
          verPlatosDeLaCarta: () => Promise.resolve({ ok: true, valor: LEIDOS }),
        }) as never,
    });
    expect(await pedir(sinCuenta.d)).toBeNull();
    expect(traer).not.toHaveBeenCalled();
  });
});
