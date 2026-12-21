import { describe, expect, it } from "vitest";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import type { AlcanceDeSucursales } from "../../src/capacidades/permisos/alcance";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { DependenciasDeVentaSinEmision } from "../../src/modulos/venta_sin_emision/casos-de-uso/contrato";
import { crearConsultasDeVentaSinEmision } from "../../src/modulos/venta_sin_emision/consultas/controles";
import { sucursalId } from "../../src/primitivas/identificadores/marca";

/**
 * Contrato del alcance de sucursales en las consultas de «Comprobantes de venta cargados» (auditoría de invariantes del 18/12/2026, P9; sin refactor; segundo módulo de los filtros de
 * alcance). Hay DOS copias de «qué sucursales le paso al repositorio» (`entrar` de `controles.ts` y la de `listas.ts`), las dos `alcance === "TODAS" ? null : alcance.map(String)`.
 * Esta prueba fija, para las cinco consultas de control y la lista de puntos de venta externos, que `TODAS` pasa `null` (todas), una lista pasa esas sucursales, y una lista VACÍA
 * pasa una lista vacía y NO `null` (un operador sin sucursales no ve nada, jamás todo); y que la lista de puntos de venta, que filtra en el código, deja ver solo los del alcance.
 * Previene: que una copia trate la lista vacía como «todas» (el operador sin sucursales vería los controles y los puntos de toda la empresa). No unifica nada.
 */
const A = sucursalId("00000000-0000-4000-8000-0000000000a1");
const B = sucursalId("00000000-0000-4000-8000-0000000000a2");
const CONTEXTO = {
  empresaId: "00000000-0000-4000-8000-0000000000e1",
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
  alcance: AlcanceDeSucursales,
  puntos: readonly { id: string; sucursalId: string }[] = [],
) {
  const llamadas: Llamada[] = [];
  const tx = {
    autorizacion: {
      delActor: () =>
        Promise.resolve({
          rol: "GERENTE",
          modulosActivados: ["venta_sin_emision"],
          modulosHabilitados: ["venta_sin_emision"],
        }),
      sucursalesDelActor: () => Promise.resolve(alcance),
    },
    empresas: { obtener: () => Promise.resolve({ tenantId: "t1", estado: "ACTIVE" }) },
    tenants: { obtener: () => Promise.resolve({ estado: "ACTIVE" }) },
    lecturasDeControles: repositorio("lecturasDeControles", llamadas),
    puntosExternos: repositorio("puntosExternos", llamadas, puntos),
  };
  const dependencias = {
    reglas: REGLAS_DE_EMPRESA,
    transacciones: {
      ejecutar: (_opciones: unknown, trabajo: (t: unknown) => unknown) => trabajo(tx),
    },
  } as unknown as DependenciasDeVentaSinEmision;
  return { consultas: crearConsultasDeVentaSinEmision(dependencias), llamadas };
}

type Control = Readonly<{
  nombre: string;
  metodo: string;
  correr: (c: ReturnType<typeof crearConsultasDeVentaSinEmision>) => Promise<unknown>;
}>;

const CONTROLES: readonly Control[] = [
  {
    nombre: "huecosDeNumeracion",
    metodo: "huecosDeNumeracion",
    correr: (c) => c.huecosDeNumeracion(CONTEXTO),
  },
  {
    nombre: "facturasSinCobroVinculado",
    metodo: "facturasSinCobroVinculado",
    correr: (c) => c.facturasSinCobroVinculado(CONTEXTO),
  },
  {
    nombre: "diferenciasContraLaCaja",
    metodo: "diferenciasContraLaCaja",
    correr: (c) => c.diferenciasContraLaCaja(CONTEXTO),
  },
  {
    nombre: "vinculosConCobroAnulado",
    metodo: "vinculosConCobroAnulado",
    correr: (c) => c.vinculosConCobroAnulado(CONTEXTO),
  },
  {
    nombre: "cobrosParaVincular",
    metodo: "cobrosParaVincular",
    correr: (c) => c.cobrosParaVincular(CONTEXTO),
  },
];

describe.each(CONTROLES)("$nombre: las sucursales que se le pasan al repositorio", (c) => {
  const pasadas = (llamadas: readonly Llamada[]) =>
    llamadas
      .filter((l) => l.repo === "lecturasDeControles" && l.metodo === c.metodo)
      .map((l) => l.args[1]);

  it("alcance TODAS → null (todas)", async () => {
    const { consultas, llamadas } = armar("TODAS");
    await c.correr(consultas);
    expect(pasadas(llamadas)).toEqual([null]);
  });

  it("alcance con dos sucursales → exactamente esas dos", async () => {
    const { consultas, llamadas } = armar([A, B]);
    await c.correr(consultas);
    expect(pasadas(llamadas)).toEqual([[A, B]]);
  });

  it("alcance VACÍO → lista vacía, nunca null (no ve nada, jamás todo)", async () => {
    const { consultas, llamadas } = armar([]);
    await c.correr(consultas);
    const recibidas = pasadas(llamadas);
    expect(recibidas).toEqual([[]]);
    expect(recibidas[0]).not.toBeNull();
  });
});

describe("listarPuntosDeVentaExternos: solo los puntos de las sucursales del alcance", () => {
  const PUNTOS = [
    { id: "p1", sucursalId: A },
    { id: "p2", sucursalId: B },
  ];
  const ids = (r: unknown) =>
    (r as { valor: { punto: { id: string } }[] }).valor.map((x) => x.punto.id);

  it("TODAS los ve todos", async () => {
    const { consultas } = armar("TODAS", PUNTOS);
    expect(ids(await consultas.listarPuntosDeVentaExternos(CONTEXTO))).toEqual(["p1", "p2"]);
  });

  it("con una sucursal ve solo los de esa", async () => {
    const { consultas } = armar([B], PUNTOS);
    expect(ids(await consultas.listarPuntosDeVentaExternos(CONTEXTO))).toEqual(["p2"]);
  });

  it("con el alcance vacío no ve ninguno (nunca todos)", async () => {
    const { consultas } = armar([], PUNTOS);
    expect(ids(await consultas.listarPuntosDeVentaExternos(CONTEXTO))).toEqual([]);
  });
});
