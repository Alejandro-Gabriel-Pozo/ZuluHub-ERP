import { describe, expect, it } from "vitest";
import type { AlcanceDeSucursales } from "../../src/capacidades/permisos/alcance";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { DependenciasDeConsultasDeComandas } from "../../src/modulos/comandas/consultas/contrato";
import { crearConsultasDeComandas } from "../../src/modulos/comandas/consultas/consultas";
import type { DependenciasDeConsultasDeSalon } from "../../src/modulos/salon/consultas/contrato";
import { crearConsultasDeSalon } from "../../src/modulos/salon/consultas/consultas";
import { sucursalId } from "../../src/primitivas/identificadores/marca";

/**
 * Contrato del alcance de sucursales en las consultas de Comandas y de Salón (auditoría de invariantes del 18/12/2026, P9; sin refactor; cuarto módulo de los filtros de alcance). Las
 * consultas que miran UNA sucursal piden su id, comprueban que tenga forma de id y que esté en el alcance de quien mira (`exigirSucursal`), y recién entonces leen; la de los trabajos
 * de impresión de un documento filtra en el código lo que ve. Esta prueba fija: un id que no es un uuid → `IDENTIFICADOR_INVALIDO` sin leer nada; una sucursal fuera del alcance (o con
 * el alcance vacío) → `SUCURSAL_FUERA_DE_ALCANCE` sin leer nada; una del alcance → se lee solo esa; y los trabajos de impresión de un documento solo muestran los de las sucursales del
 * alcance (alcance vacío: ninguno, jamás todos).
 * Previene: que una copia lea una sucursal ajena o trate el alcance vacío como «todas». No unifica nada.
 */
const A = sucursalId("00000000-0000-4000-8000-0000000000a1");
const B = sucursalId("00000000-0000-4000-8000-0000000000a2");
const EMPRESA = "00000000-0000-4000-8000-0000000000e1";
const CONTEXTO = {
  empresaId: EMPRESA,
  personaId: "00000000-0000-4000-8000-0000000000b1",
  ahora: new Date("2026-12-18T15:00:00Z"),
} as unknown as ContextoOperativo;

type Llamada = { repo: string; metodo: string; args: readonly unknown[] };

function repositorio(nombre: string, llamadas: Llamada[], devuelve: unknown = []) {
  return new Proxy(
    {},
    {
      get:
        (_: object, metodo: string) =>
        (...args: unknown[]) => {
          llamadas.push({ repo: nombre, metodo, args });
          return Promise.resolve(devuelve);
        },
    },
  );
}

function armar(
  modulo: "comandas" | "salon",
  alcance: AlcanceDeSucursales,
  trabajos: readonly { sucursalId: string }[] = [],
  /** El envío y la cuenta que devuelven las consultas por entidad. */
  entidad: { id: string; sucursalId: string } | null = null,
) {
  const llamadas: Llamada[] = [];
  const tx = {
    autorizacion: {
      delActor: () =>
        Promise.resolve({
          rol: "GERENTE",
          modulosActivados: [modulo],
          modulosHabilitados: [modulo],
        }),
      sucursalesDelActor: () => Promise.resolve(alcance),
    },
    empresas: { obtener: () => Promise.resolve({ tenantId: "t1", estado: "ACTIVE" }) },
    tenants: { obtener: () => Promise.resolve({ estado: "ACTIVE" }) },
    derechos: {
      deLaEmpresa: () =>
        Promise.resolve({
          empresaId: EMPRESA,
          perillas: new Map([["salon", { tipo: "INTERRUPTOR", encendida: true }]]),
        }),
    },
    mesas: repositorio("mesas", llamadas),
    figuras: repositorio("figuras", llamadas),
    envios: {
      envioPorId: (...args: unknown[]) => {
        llamadas.push({ repo: "envios", metodo: "envioPorId", args });
        return Promise.resolve(entidad);
      },
      renglonesDeEnvio: (...args: unknown[]) => {
        llamadas.push({ repo: "envios", metodo: "renglonesDeEnvio", args });
        return Promise.resolve([]);
      },
      enviosDeCuenta: (...args: unknown[]) => {
        llamadas.push({ repo: "envios", metodo: "enviosDeCuenta", args });
        return Promise.resolve([]);
      },
    },
    cuentas: {
      obtener: (...args: unknown[]) => {
        llamadas.push({ repo: "cuentas", metodo: "obtener", args });
        return Promise.resolve(entidad);
      },
    },
    impresion: {
      trabajosDeDocumento: (...args: unknown[]) => {
        llamadas.push({ repo: "impresion", metodo: "trabajosDeDocumento", args });
        return Promise.resolve(trabajos);
      },
      trabajosPendientesDeLaSucursal: (...args: unknown[]) => {
        llamadas.push({ repo: "impresion", metodo: "trabajosPendientesDeLaSucursal", args });
        return Promise.resolve([]);
      },
    },
  };
  const transacciones = {
    ejecutar: (_opciones: unknown, trabajo: (t: unknown) => unknown) => trabajo(tx),
  };
  return {
    comandas: crearConsultasDeComandas({
      reglas: REGLAS_DE_EMPRESA,
      transacciones,
    } as unknown as DependenciasDeConsultasDeComandas),
    salon: crearConsultasDeSalon({
      reglas: REGLAS_DE_EMPRESA,
      transacciones,
    } as unknown as DependenciasDeConsultasDeSalon),
    llamadas,
  };
}

type Consulta = Readonly<{
  nombre: string;
  modulo: "comandas" | "salon";
  repo: string;
  /** ¿Alcanza con los repositorios simulados para recorrer el camino completo? (el mapa y los trabajos pendientes leen más cosas: de ellos solo se prueba que se cierra antes de leer). */
  caminoCompleto: boolean;
  correr: (c: ReturnType<typeof armar>, sucursal: string) => Promise<unknown>;
}>;

const CONSULTAS: readonly Consulta[] = [
  {
    nombre: "salon.listarMesas",
    modulo: "salon",
    repo: "mesas",
    caminoCompleto: true,
    correr: (c, s) => c.salon.listarMesas(CONTEXTO, { sucursalId: s }),
  },
  {
    nombre: "salon.figurasDelPlano",
    modulo: "salon",
    repo: "figuras",
    caminoCompleto: true,
    correr: (c, s) => c.salon.figurasDelPlano(CONTEXTO, { sucursalId: s }),
  },
  {
    nombre: "salon.mapaDeMesas",
    modulo: "salon",
    repo: "mesas",
    caminoCompleto: false,
    correr: (c, s) => c.salon.mapaDeMesas(CONTEXTO, { sucursalId: s }),
  },
  {
    nombre: "comandas.trabajosPendientesDeLaSucursal",
    modulo: "comandas",
    repo: "impresion",
    caminoCompleto: false,
    correr: (c, s) => c.comandas.trabajosPendientesDeLaSucursal(CONTEXTO, { sucursalId: s }),
  },
];

describe.each(CONSULTAS)("$nombre: la sucursal que se mira", (q) => {
  it("un id que no es un uuid → IDENTIFICADOR_INVALIDO y no se lee ningún dato", async () => {
    const c = armar(q.modulo, "TODAS");
    expect(await q.correr(c, "no-es-un-uuid")).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(c.llamadas).toEqual([]);
  });

  it.each([
    ["una lista que no la tiene", [A]],
    ["una lista vacía", []],
  ] as const)(
    "fuera del alcance (%s) → SUCURSAL_FUERA_DE_ALCANCE y no se lee ningún dato",
    async (_caso, alcance) => {
      const c = armar(q.modulo, alcance);
      expect(await q.correr(c, B)).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
      expect(c.llamadas).toEqual([]);
    },
  );
});

describe.each(CONSULTAS.filter((q) => q.caminoCompleto))("$nombre: dentro del alcance", (q) => {
  it("con una lista que la tiene, o con TODAS → se lee solo esa sucursal", async () => {
    for (const alcance of [[A, B], "TODAS"] as const) {
      const c = armar(q.modulo, alcance);
      await q.correr(c, B);
      const leidas = c.llamadas.filter((l) => l.repo === q.repo);
      expect(leidas.length).toBeGreaterThan(0);
      expect(JSON.stringify(leidas.map((l) => l.args))).toContain(B);
      expect(JSON.stringify(c.llamadas.map((l) => l.args))).not.toContain(A);
    }
  });
});

describe("comandas.trabajosDeImpresion: solo los trabajos de las sucursales del alcance", () => {
  const DOCUMENTO = "00000000-0000-4000-8000-0000000000d1";
  const TRABAJOS = [
    { id: "t1", sucursalId: A },
    { id: "t2", sucursalId: B },
  ] as const;
  const ids = (r: unknown) => (r as { valor: { id: string }[] }).valor.map((t) => t.id);
  const ver = async (alcance: AlcanceDeSucursales) =>
    armar("comandas", alcance, TRABAJOS).comandas.trabajosDeImpresion(CONTEXTO, {
      documentoId: DOCUMENTO,
    });

  it("TODAS los ve todos", async () => {
    expect(ids(await ver("TODAS"))).toEqual(["t1", "t2"]);
  });

  it("con una sucursal ve solo los de esa", async () => {
    expect(ids(await ver([B]))).toEqual(["t2"]);
  });

  it("con el alcance vacío no ve ninguno (nunca todos)", async () => {
    expect(ids(await ver([]))).toEqual([]);
  });

  it("un id de documento que no es un uuid → IDENTIFICADOR_INVALIDO sin leer", async () => {
    const c = armar("comandas", "TODAS", TRABAJOS);
    expect(await c.comandas.trabajosDeImpresion(CONTEXTO, { documentoId: "x" })).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(c.llamadas).toEqual([]);
  });
});

describe("comandas: las consultas por entidad toman la sucursal de la entidad", () => {
  const ENTIDAD = "00000000-0000-4000-8000-0000000000c1";
  const deLaSucursalB = (alcance: AlcanceDeSucursales) => {
    const c = armar("comandas", alcance, [], { id: ENTIDAD, sucursalId: B });
    return c;
  };
  const CONSULTAS_POR_ENTIDAD = [
    {
      nombre: "fichaDeEnvio",
      sigue: "renglonesDeEnvio",
      correr: (c: ReturnType<typeof armar>) =>
        c.comandas.fichaDeEnvio(CONTEXTO, { envioId: ENTIDAD }),
    },
    {
      nombre: "enviosDeCuenta",
      sigue: "enviosDeCuenta",
      correr: (c: ReturnType<typeof armar>) =>
        c.comandas.enviosDeCuenta(CONTEXTO, { cuentaId: ENTIDAD }),
    },
  ] as const;

  describe.each(CONSULTAS_POR_ENTIDAD)("$nombre", (q) => {
    it.each([
      ["una lista que no la tiene", [A]],
      ["una lista vacía", []],
    ] as const)(
      "la entidad de una sucursal fuera del alcance (%s) no se muestra",
      async (_caso, alcance) => {
        const c = deLaSucursalB(alcance);
        expect(await q.correr(c)).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
        expect(c.llamadas.map((l) => l.metodo)).not.toContain(q.sigue);
      },
    );

    it("dentro del alcance se muestra, y se busca con la empresa del contexto", async () => {
      for (const alcance of [[B], "TODAS"] as const) {
        const c = deLaSucursalB(alcance);
        expect(await q.correr(c)).toMatchObject({ ok: true });
        expect(c.llamadas.map((l) => l.metodo)).toContain(q.sigue);
        expect(c.llamadas.every((l) => l.args[0] === EMPRESA)).toBe(true);
      }
    });
  });
});
