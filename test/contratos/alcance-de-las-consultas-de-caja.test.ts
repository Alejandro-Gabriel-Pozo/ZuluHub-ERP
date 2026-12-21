import { describe, expect, it } from "vitest";
import type { AlcanceDeSucursales } from "../../src/capacidades/permisos/alcance";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { DependenciasDeConsultasDeCaja } from "../../src/modulos/caja/consultas/contrato";
import { sucursalElegida } from "../../src/modulos/caja/consultas/comun";
import { armarListarCajas } from "../../src/modulos/caja/consultas/listar-cajas";
import { armarListarCuentasDeCobro } from "../../src/modulos/caja/consultas/listar-cuentas-de-cobro";
import { armarListarSesiones } from "../../src/modulos/caja/consultas/listar-sesiones";
import { sucursalId } from "../../src/primitivas/identificadores/marca";

/**
 * Contrato del alcance de sucursales en las consultas de Caja (auditoría de invariantes del 18/12/2026, P9; sin refactor; tercer módulo de los filtros de alcance). Caja mira
 * UNA sucursal elegida (`sucursalElegida`: nunca «todas» si no se eligió; un uuid canónico; dentro del alcance) y, solo en la lista de cuentas de cobro, admite no elegir y
 * entonces pasa al repositorio `alcance === "TODAS" ? null : alcance`. Esta prueba fija: la sucursal elegida tiene que ser un uuid canónico (minúsculas) y del alcance; sin
 * elegir, `TODAS` pasa `null`, una lista pasa esa lista y un alcance VACÍO pasa una lista vacía y NUNCA `null` (una persona sin sucursales no ve ninguna cuenta); y una sucursal
 * fuera del alcance se rechaza sin leer ningún dato.
 * Previene: que una copia trate el alcance vacío como «todas» o acepte una sucursal ajena, sin que ninguna otra prueba lo vea. No unifica nada.
 */
const A = sucursalId("00000000-0000-4000-8000-0000000000a1");
const B = sucursalId("00000000-0000-4000-8000-0000000000a2");
const CONTEXTO = {
  empresaId: "00000000-0000-4000-8000-0000000000e1",
  personaId: "00000000-0000-4000-8000-0000000000b1",
  ahora: new Date("2026-12-18T15:00:00Z"),
} as unknown as ContextoOperativo;

type Llamada = { repo: string; metodo: string; args: readonly unknown[] };

function repositorio(nombre: string, llamadas: Llamada[]) {
  return new Proxy(
    {},
    {
      get:
        (_: object, metodo: string) =>
        (...args: unknown[]) => {
          llamadas.push({ repo: nombre, metodo, args });
          return Promise.resolve([]);
        },
    },
  );
}

function armar(alcance: AlcanceDeSucursales) {
  const llamadas: Llamada[] = [];
  const tx = {
    autorizacion: {
      delActor: () =>
        Promise.resolve({
          rol: "GERENTE",
          modulosActivados: ["caja"],
          modulosHabilitados: ["caja"],
        }),
      sucursalesDelActor: () => Promise.resolve(alcance),
    },
    cuentasDeCobro: repositorio("cuentasDeCobro", llamadas),
    cajas: repositorio("cajas", llamadas),
    sesiones: repositorio("sesiones", llamadas),
  };
  const dependencias = {
    reglas: REGLAS_DE_EMPRESA,
    transacciones: {
      ejecutar: (_opciones: unknown, trabajo: (t: unknown) => unknown) => trabajo(tx),
    },
  } as unknown as DependenciasDeConsultasDeCaja;
  return { dependencias, llamadas };
}

describe("sucursalElegida: la sucursal que se mira", () => {
  it("un uuid canónico dentro del alcance pasa (con TODAS o con una lista que la tiene)", () => {
    expect(sucursalElegida("TODAS", B)).toEqual({ ok: true, valor: B });
    expect(sucursalElegida([A, B], B)).toEqual({ ok: true, valor: B });
  });

  it.each([
    ["una lista que no la tiene", [A]],
    ["una lista vacía", []],
  ] as const)("con %s → SUCURSAL_FUERA_DE_ALCANCE", (_caso, alcance) => {
    expect(sucursalElegida(alcance, B)).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
  });

  it.each([
    ["vacío (no eligió ninguna: nunca se asume «todas»)", ""],
    ["no es un uuid", "no-es-un-uuid"],
    ["un uuid en mayúsculas (no es canónico)", B.toUpperCase()],
    ["un uuid con espacios", ` ${B} `],
  ])("%s → SUCURSAL_NO_ENCONTRADA", (_caso, texto) => {
    expect(sucursalElegida("TODAS", texto)).toEqual({ ok: false, error: "SUCURSAL_NO_ENCONTRADA" });
  });
});

describe("listarCuentasDeCobro: las sucursales que se le pasan al repositorio", () => {
  const correr = (alcance: AlcanceDeSucursales, sucursal?: string) => {
    const { dependencias, llamadas } = armar(alcance);
    const resultado = armarListarCuentasDeCobro(dependencias)(
      CONTEXTO,
      sucursal === undefined ? {} : { sucursalId: sucursal },
    );
    return { resultado, llamadas };
  };
  const pasadas = (llamadas: readonly Llamada[]) =>
    llamadas
      .filter((l) => l.repo === "cuentasDeCobro" && l.metodo === "listar")
      .map((l) => (l.args[1] as { sucursales: unknown }).sucursales);

  it("alcance TODAS y sin elegir → null (todas)", async () => {
    const { resultado, llamadas } = correr("TODAS");
    await resultado;
    expect(pasadas(llamadas)).toEqual([null]);
  });

  it("alcance con dos sucursales y sin elegir → exactamente esas dos", async () => {
    const { resultado, llamadas } = correr([A, B]);
    await resultado;
    expect(pasadas(llamadas)).toEqual([[A, B]]);
  });

  it("alcance VACÍO y sin elegir → lista vacía, nunca null (no ve ninguna)", async () => {
    const { resultado, llamadas } = correr([]);
    await resultado;
    const recibidas = pasadas(llamadas);
    expect(recibidas).toEqual([[]]);
    expect(recibidas[0]).not.toBeNull();
  });

  it("una sucursal elegida y dentro del alcance → solo esa", async () => {
    const { resultado, llamadas } = correr([A, B], B);
    await resultado;
    expect(pasadas(llamadas)).toEqual([[B]]);
  });

  it("una sucursal elegida fuera del alcance → SUCURSAL_FUERA_DE_ALCANCE y no se lee nada", async () => {
    const { resultado, llamadas } = correr([A], B);
    expect(await resultado).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    expect(llamadas).toEqual([]);
  });
});

describe("las consultas de UNA sucursal (cajas, sesiones): nunca «todas»", () => {
  const consultas = [
    {
      nombre: "listarCajas",
      repo: "cajas",
      correr: (d: DependenciasDeConsultasDeCaja, sucursalId: string) =>
        armarListarCajas(d)(CONTEXTO, { sucursalId }),
    },
    {
      nombre: "listarSesiones",
      repo: "sesiones",
      correr: (d: DependenciasDeConsultasDeCaja, sucursalId: string) =>
        armarListarSesiones(d)(CONTEXTO, { sucursalId, desde: "2026-12-01", hasta: "2026-12-18" }),
    },
  ] as const;

  describe.each(consultas)("$nombre", (c) => {
    it("sin elegir sucursal (aun con TODAS) → SUCURSAL_NO_ENCONTRADA y no se lee nada", async () => {
      const { dependencias, llamadas } = armar("TODAS");
      expect(await c.correr(dependencias, "")).toEqual({
        ok: false,
        error: "SUCURSAL_NO_ENCONTRADA",
      });
      expect(llamadas).toEqual([]);
    });

    it("una sucursal fuera del alcance (o con alcance vacío) → SUCURSAL_FUERA_DE_ALCANCE y no se lee nada", async () => {
      for (const alcance of [[A], []] as const) {
        const { dependencias, llamadas } = armar(alcance);
        expect(await c.correr(dependencias, B)).toEqual({
          ok: false,
          error: "SUCURSAL_FUERA_DE_ALCANCE",
        });
        expect(llamadas).toEqual([]);
      }
    });

    it("una sucursal del alcance → se lee solo esa", async () => {
      const { dependencias, llamadas } = armar([A, B]);
      await c.correr(dependencias, B);
      expect(llamadas.filter((l) => l.repo === c.repo).length).toBeGreaterThan(0);
      expect(
        JSON.stringify(llamadas.filter((l) => l.repo === c.repo).map((l) => l.args)),
      ).toContain(B);
      expect(JSON.stringify(llamadas.map((l) => l.args))).not.toContain(A);
    });
  });
});
