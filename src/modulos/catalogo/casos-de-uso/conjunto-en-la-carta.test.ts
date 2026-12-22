import { describe, expect, it, vi } from "vitest";
import { REGLAS_DE_EMPRESA } from "../../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import type { ConjuntoEnLaCarta } from "../persistencia/repositorio-de-conjunto-en-la-carta";
import { armarCambiarSaleEnLaCarta, type EntradaDeSaleEnLaCarta } from "./conjunto-en-la-carta";
import type { DependenciasDeCatalogo, TxDeCatalogo } from "./contrato";

const perilla = vi.hoisted(() => ({ abierta: true }));
vi.mock("./contenido-de-conjunto", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  exigirLaPerilla: () =>
    Promise.resolve(
      perilla.abierta ? ok(null) : err({ codigo: "FUNCION_NO_INCLUIDA", perilla: "conjuntos" }),
    ),
}));

/**
 * «Sale en la carta» con una transacción simulada: lo que escribe y audita en cada caso, lo que NO escribe cuando ya estaba así o cuando algo se rechaza, el permiso doble, la perilla (prender
 * sí, apagar no), la sección y el local. La base real, la concurrencia y el aislamiento los prueba `test/integracion/conjunto-en-la-carta.test.ts`.
 * Previene: una auditoría duplicada por un reintento, un cambio sin rastro, una promoción puesta en la carta sin el permiso del precio o sin la perilla del plan, y una escritura a medias tras un rechazo.
 */
const EMPRESA = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const COMBO = "1c0a7b2f-3d4e-4f60-9b8c-0d1e2f3a4b5c";
const LOCAL = "2d1b8c3a-4e5f-4071-8c9d-1e2f3a4b5c6d";
const OTRO_LOCAL = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const BEBIDAS = "3e2c9d4b-5f60-4182-9dae-2f3a4b5c6d7e";
const PLATOS = "5a4ebf6d-7182-43a4-bfc0-4b5c6d7e8f90";
const PERSONA = "4f3dae5c-6071-4293-aebf-3a4b5c6d7e8f";
const CONTEXTO = {
  empresaId: EMPRESA,
  personaId: PERSONA,
  ahora: new Date("2026-12-21T12:00:00Z"),
} as unknown as ContextoOperativo;
const BASE: EntradaDeSaleEnLaCarta = {
  productoId: COMBO,
  sucursalId: LOCAL,
  sale: true,
  seccionId: BEBIDAS,
};
const fila = (cambios: Partial<ConjuntoEnLaCarta> = {}): ConjuntoEnLaCarta => ({
  sucursalId: LOCAL,
  productoId: COMBO,
  seccionId: BEBIDAS,
  sale: true,
  version: 1,
  ...cambios,
});

type Montaje = Readonly<{
  acciones?: readonly string[];
  actual?: ConjuntoEnLaCarta | null;
  combo?: boolean;
  secciones?: readonly Readonly<{ id: string; activa: boolean }>[];
  alcance?: "TODAS" | readonly string[];
  localActivo?: boolean | null;
  contexto?: ContextoOperativo;
}>;

async function correr(m: Montaje, entrada: EntradaDeSaleEnLaCarta = BASE) {
  const escrituras: string[] = [];
  const fijadas: Array<Record<string, unknown>> = [];
  const auditoria: Array<Record<string, unknown>> = [];
  const tx = {
    autorizacion: {
      delActor: () =>
        Promise.resolve({
          rol: "GERENTE",
          modulosActivados: ["catalogo"],
          modulosHabilitados: ["catalogo"],
          acciones: m.acciones ?? ["productos.editar", "productos.cambiar_precio"],
        }),
      sucursalesDelActor: () => Promise.resolve(m.alcance ?? "TODAS"),
    },
    empresas: { obtener: () => Promise.resolve({ estado: "ACTIVE", tenantId: "t" }) },
    tenants: { obtener: () => Promise.resolve({ estado: "ACTIVE" }) },
    sucursales: {
      obtener: () =>
        Promise.resolve(m.localActivo === null ? null : { activa: m.localActivo ?? true }),
    },
    conjuntos: {
      bloquear: (_e: string, id: string) =>
        Promise.resolve(m.combo === false ? null : { id, nombre: "Menú", activo: true }),
    },
    seccionesDeCarta: {
      todas: () =>
        Promise.resolve(
          m.secciones ?? [
            { id: BEBIDAS, activa: true },
            { id: PLATOS, activa: true },
          ],
        ),
    },
    conjuntosEnLaCarta: {
      bloquear: () => Promise.resolve(m.actual === undefined ? null : m.actual),
      fijar: (_e: string, cambio: Record<string, unknown>) => {
        escrituras.push("fila");
        fijadas.push(cambio);
        return Promise.resolve({
          sucursalId: cambio["sucursalId"],
          productoId: cambio["productoId"],
          seccionId: cambio["seccionId"],
          sale: cambio["sale"],
          version: 1,
        });
      },
    },
    auditoria: {
      registrar: (a: Record<string, unknown>) => {
        escrituras.push(`auditoria:${String(a["accion"])}`);
        auditoria.push(a);
        return Promise.resolve();
      },
    },
  } as unknown as TxDeCatalogo;
  const dependencias = {
    reglas: REGLAS_DE_EMPRESA,
    transacciones: {
      ejecutar: (_o: unknown, trabajo: (t: TxDeCatalogo) => Promise<unknown>) => trabajo(tx),
    },
  } as unknown as DependenciasDeCatalogo;
  const resultado = await armarCambiarSaleEnLaCarta(dependencias)(m.contexto ?? CONTEXTO, entrada);
  return { resultado, escrituras, fijadas, auditoria };
}

describe("«Sale en la carta»: lo que cambia y lo que no", () => {
  it("prender una promoción que nunca estuvo: crea la fila prendida en esa sección y audita con el local", async () => {
    const x = await correr({});
    expect(x.resultado).toEqual({ ok: true, valor: { yaEstaba: false } });
    expect(x.fijadas).toEqual([
      {
        sucursalId: LOCAL,
        productoId: COMBO,
        seccionId: BEBIDAS,
        sale: true,
        actualizadoPor: PERSONA,
        actualizadoEn: CONTEXTO.ahora,
      },
    ]);
    expect(x.escrituras).toEqual(["fila", "auditoria:PROMOCION_SALE_EN_LA_CARTA"]);
    expect(x.auditoria[0]).toMatchObject({
      empresaId: EMPRESA,
      actorPersonaId: PERSONA,
      entidad: "producto",
      entidadId: COMBO,
      antes: { sale: false, seccionId: null, sucursalId: LOCAL },
      despues: { sale: true, seccionId: BEBIDAS, sucursalId: LOCAL },
    });
  });

  it("prender lo ya prendido en la misma sección (repetición, doble clic): no escribe ni audita", async () => {
    const x = await correr({ actual: fila() });
    expect(x.resultado).toEqual({ ok: true, valor: { yaEstaba: true } });
    expect(x.escrituras).toEqual([]);
  });

  it("prender lo apagado vuelve a prenderlo y audita el antes", async () => {
    const x = await correr({ actual: fila({ sale: false }) });
    expect(x.resultado).toEqual({ ok: true, valor: { yaEstaba: false } });
    expect(x.escrituras).toEqual(["fila", "auditoria:PROMOCION_SALE_EN_LA_CARTA"]);
    expect(x.auditoria[0]?.["antes"]).toEqual({
      sale: false,
      seccionId: BEBIDAS,
      sucursalId: LOCAL,
    });
  });

  it("cambiar la sección con la promoción prendida la mueve y lo audita (antes y después)", async () => {
    const x = await correr({ actual: fila() }, { ...BASE, seccionId: PLATOS });
    expect(x.resultado).toEqual({ ok: true, valor: { yaEstaba: false } });
    expect(x.fijadas[0]).toMatchObject({ seccionId: PLATOS, sale: true });
    expect(x.auditoria[0]).toMatchObject({
      accion: "PROMOCION_SALE_EN_LA_CARTA",
      antes: { sale: true, seccionId: BEBIDAS },
      despues: { sale: true, seccionId: PLATOS },
    });
  });

  it("apagar lo prendido deja la fila apagada con su sección de siempre y audita", async () => {
    const x = await correr({ actual: fila() }, { ...BASE, sale: false, seccionId: PLATOS });
    expect(x.resultado).toEqual({ ok: true, valor: { yaEstaba: false } });
    expect(x.fijadas[0]).toMatchObject({ sale: false, seccionId: BEBIDAS });
    expect(x.escrituras).toEqual(["fila", "auditoria:PROMOCION_FUERA_DE_LA_CARTA"]);
    expect(x.auditoria[0]).toMatchObject({
      antes: { sale: true, seccionId: BEBIDAS, sucursalId: LOCAL },
      despues: { sale: false, seccionId: BEBIDAS, sucursalId: LOCAL },
    });
  });

  it("apagar lo que nunca se prendió, o ya está apagado, no escribe ni audita", async () => {
    for (const actual of [undefined, fila({ sale: false })]) {
      const x = await correr(actual === undefined ? {} : { actual }, { ...BASE, sale: false });
      expect(x.resultado).toEqual({ ok: true, valor: { yaEstaba: true } });
      expect(x.escrituras).toEqual([]);
    }
  });
});

describe("«Sale en la carta»: lo que se rechaza no escribe nada", () => {
  it.each([
    ["sin productos.editar", { acciones: ["productos.cambiar_precio"] }],
    ["sin productos.cambiar_precio", { acciones: ["productos.editar"] }],
    ["sin ninguna de las dos", { acciones: [] }],
  ])("permiso doble: %s", async (_nombre, m) => {
    const x = await correr(m);
    expect(x.resultado.ok).toBe(false);
    expect(x.resultado).toMatchObject({ error: "SIN_PERMISO" });
    expect(x.escrituras).toEqual([]);
  });

  it("sin persona en el contexto no hay a quién atribuirlo", async () => {
    const x = await correr({
      contexto: { ...CONTEXTO, personaId: null },
    });
    expect(x.resultado).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(x.escrituras).toEqual([]);
  });

  it.each([
    ["la promoción", { ...BASE, productoId: "no-es-un-id" }],
    ["el local", { ...BASE, sucursalId: "no-es-un-id" }],
    ["la sección", { ...BASE, seccionId: "no-es-un-id" }],
  ])("un identificador mal escrito (%s)", async (_nombre, entrada) => {
    const x = await correr({}, entrada);
    expect(x.resultado).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
    expect(x.escrituras).toEqual([]);
  });

  it("un local fuera del alcance, inexistente o cerrado", async () => {
    expect((await correr({ alcance: [OTRO_LOCAL] })).resultado).toEqual({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
    expect((await correr({ localActivo: null })).resultado).toEqual({
      ok: false,
      error: "SUCURSAL_NO_ENCONTRADA",
    });
    const cerrado = await correr({ localActivo: false });
    expect(cerrado.resultado).toEqual({ ok: false, error: "SUCURSAL_INACTIVA" });
    expect(cerrado.escrituras).toEqual([]);
  });

  it("algo que no es una promoción de la empresa", async () => {
    const x = await correr({ combo: false });
    expect(x.resultado).toEqual({ ok: false, error: "PRODUCTO_NO_ENCONTRADO" });
    expect(x.escrituras).toEqual([]);
  });

  it("una sección que no existe o está desactivada, solo al prender", async () => {
    const inexistente = await correr({ secciones: [{ id: PLATOS, activa: true }] });
    expect(inexistente.resultado).toEqual({ ok: false, error: "SECCION_NO_ENCONTRADA" });
    const inactiva = await correr({ secciones: [{ id: BEBIDAS, activa: false }] });
    expect(inactiva.resultado).toEqual({ ok: false, error: "SECCION_NO_ENCONTRADA" });
    expect([...inexistente.escrituras, ...inactiva.escrituras]).toEqual([]);
    // Apagar no mira la sección: una sección que se desactivó después no impide sacar la promoción.
    const apagar = await correr({ actual: fila(), secciones: [] }, { ...BASE, sale: false });
    expect(apagar.resultado).toEqual({ ok: true, valor: { yaEstaba: false } });
  });

  it("sin la perilla `conjuntos` no se puede prender, aunque ya estuviera prendida con otra sección; apagar sí", async () => {
    perilla.abierta = false;
    try {
      const prender = await correr({}, BASE);
      expect(prender.resultado).toEqual({
        ok: false,
        error: { codigo: "FUNCION_NO_INCLUIDA", perilla: "conjuntos" },
      });
      expect(prender.escrituras).toEqual([]);
      const mover = await correr({ actual: fila() }, { ...BASE, seccionId: PLATOS });
      expect(mover.resultado.ok).toBe(false);
      expect(mover.escrituras).toEqual([]);
      const apagar = await correr({ actual: fila() }, { ...BASE, sale: false });
      expect(apagar.resultado).toEqual({ ok: true, valor: { yaEstaba: false } });
    } finally {
      perilla.abierta = true;
    }
  });
});
