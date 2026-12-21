import { describe, expect, it } from "vitest";
import type { AlcanceDeSucursales } from "../../src/capacidades/permisos/alcance";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { exigirComprobanteEnAlcance } from "../../src/modulos/fiscal/consultas/comprobante-en-alcance";
import type { DependenciasDeConsultasDeFacturacion } from "../../src/modulos/fiscal/consultas/contrato";
import { armarListarComprobantesDeUnCliente } from "../../src/modulos/fiscal/consultas/listar-comprobantes-de-un-cliente";
import { sucursalDelPedido } from "../../src/modulos/fiscal/consultas/sucursal-del-pedido";
import { sucursalId } from "../../src/primitivas/identificadores/marca";

/**
 * Contrato del alcance de sucursales en las consultas de Fiscal (auditoría de invariantes del 18/12/2026, P9; sin refactor; último módulo de los filtros de alcance). Fiscal ya
 * resuelve el alcance con las piezas compartidas (`exigirSucursal`, `sucursalesEnAlcance`, `resolverSucursal`) y las envuelve en tres lugares: `exigirComprobanteEnAlcance` (un
 * comprobante), `sucursalDelPedido` (la sucursal en la que trabaja una pantalla) y la lista de comprobantes de un cliente (todas las sucursales que la persona ve). Esta prueba
 * fija lo que tienen que decir igual que las demás: un alcance VACÍO no ve nada (jamás todo); un comprobante ajeno, inexistente o sin sucursal da EL MISMO error (sin pistas de que
 * existe); las sucursales cerradas del alcance se ven (historial); y la lista de un cliente solo lee las sucursales visibles y no lee nada si no hay ninguna.
 * Previene: que una copia trate el alcance vacío como «todas» o delate un comprobante de otra sucursal por un error distinto. No unifica nada.
 */
const A = sucursalId("00000000-0000-4000-8000-0000000000a1");
const B = sucursalId("00000000-0000-4000-8000-0000000000a2");
const C = sucursalId("00000000-0000-4000-8000-0000000000a3");
const EMPRESA = "00000000-0000-4000-8000-0000000000e1";
const CONTEXTO = {
  empresaId: EMPRESA,
  personaId: "00000000-0000-4000-8000-0000000000b1",
  ahora: new Date("2026-12-18T15:00:00Z"),
} as unknown as ContextoOperativo;
const SUCURSALES = [
  { id: A, nombre: "Centro", activa: true },
  { id: B, nombre: "Norte", activa: false },
  { id: C, nombre: "Sur", activa: true },
];

describe("exigirComprobanteEnAlcance: un comprobante de una sucursal que la persona puede ver", () => {
  const COMPROBANTE = "00000000-0000-4000-8000-0000000000c1" as never;
  const correr = async (alcance: AlcanceDeSucursales, sucursal: string | null) => {
    const lecturas: string[] = [];
    const tx = {
      lecturas: {
        sucursalDelComprobante: () => {
          lecturas.push("sucursal");
          return Promise.resolve(sucursal);
        },
      },
      autorizacion: {
        sucursalesDelActor: () => {
          lecturas.push("alcance");
          return Promise.resolve(alcance);
        },
      },
    };
    return {
      resultado: await exigirComprobanteEnAlcance(tx as never, CONTEXTO, COMPROBANTE),
      lecturas,
    };
  };

  it("de una sucursal del alcance, o con TODAS, devuelve esa sucursal", async () => {
    expect((await correr([A, B], B)).resultado).toEqual({ ok: true, valor: B });
    expect((await correr("TODAS", C)).resultado).toEqual({ ok: true, valor: C });
  });

  it("ajeno, con el alcance vacío, inexistente o sin sucursal guardada: EL MISMO error y el mismo trabajo (sin pistas)", async () => {
    const casos = await Promise.all([
      correr([A], B),
      correr([], A),
      correr("TODAS", null),
      correr([A], null),
    ]);
    for (const c of casos) {
      expect(c.resultado).toEqual({ ok: false, error: "COMPROBANTE_NO_ENCONTRADO" });
      expect(c.lecturas).toEqual(["sucursal", "alcance"]);
    }
  });
});

describe("sucursalDelPedido: la sucursal en la que trabaja la pantalla", () => {
  const correr = (alcance: AlcanceDeSucursales, elegida: typeof A | null) => {
    const tx = {
      autorizacion: { sucursalesDelActor: () => Promise.resolve(alcance) },
      sucursales: { listar: () => Promise.resolve(SUCURSALES) },
    };
    return sucursalDelPedido(tx as never, CONTEXTO, elegida);
  };

  it("una elegida del alcance se ve, aunque esté cerrada (historial)", async () => {
    expect(await correr("TODAS", B)).toEqual({
      ok: true,
      valor: { id: B, nombre: "Norte", activa: false },
    });
    expect(await correr([A, B], B)).toMatchObject({ ok: true });
  });

  it("una elegida fuera del alcance → SUCURSAL_FUERA_DE_ALCANCE", async () => {
    expect(await correr([A], C)).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
  });

  it("el alcance vacío no ve nada: ni elegida ni sin elegir (nunca «todas»)", async () => {
    expect(await correr([], A)).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    expect(await correr([], null)).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
  });

  it("sin elegir, con una sola abierta en el alcance se usa esa; con dos abiertas no se asume ninguna", async () => {
    expect(await correr([A, B], null)).toMatchObject({ ok: true, valor: { id: A } });
    expect(await correr("TODAS", null)).toEqual({ ok: false, error: "SUCURSAL_NO_ELEGIDA" });
  });
});

describe("listarComprobantesDeUnCliente: solo lee las sucursales que la persona ve", () => {
  const CLIENTE = "00000000-0000-4000-8000-0000000000CA";
  function armar(alcance: AlcanceDeSucursales) {
    const leidas: { sucursalIds: readonly string[]; parteId: string }[] = [];
    const tx = {
      autorizacion: {
        delActor: () =>
          Promise.resolve({
            rol: "GERENTE",
            modulosActivados: ["facturacion"],
            modulosHabilitados: ["facturacion"],
          }),
        sucursalesDelActor: () => Promise.resolve(alcance),
      },
      sucursales: { listar: () => Promise.resolve(SUCURSALES) },
      lecturas: {
        listarDeUnCliente: (
          _empresa: string,
          filtro: { sucursalIds: readonly string[]; parteId: string },
        ) => {
          leidas.push(filtro);
          return Promise.resolve({ filas: [], hayMas: false });
        },
        notasQueCitanA: () => Promise.resolve(new Map()),
      },
    };
    const listar = armarListarComprobantesDeUnCliente({
      reglas: REGLAS_DE_EMPRESA,
      transacciones: {
        ejecutar: (_opciones: unknown, trabajo: (t: unknown) => unknown) => trabajo(tx),
      },
    } as unknown as DependenciasDeConsultasDeFacturacion);
    return { listar, leidas };
  }

  it("TODAS → todas las sucursales de la empresa (abiertas y cerradas)", async () => {
    const { listar, leidas } = armar("TODAS");
    await listar(CONTEXTO, { clienteId: CLIENTE });
    expect(leidas.map((l) => l.sucursalIds)).toEqual([[A, B, C]]);
  });

  it("una lista → solo esas, también las cerradas (historial); el cliente va en minúsculas", async () => {
    const { listar, leidas } = armar([A, B]);
    await listar(CONTEXTO, { clienteId: CLIENTE });
    expect(leidas.map((l) => l.sucursalIds)).toEqual([[A, B]]);
    expect(leidas[0]?.parteId).toBe(CLIENTE.toLowerCase());
  });

  it("alcance VACÍO → SUCURSAL_FUERA_DE_ALCANCE y no se lee ningún comprobante", async () => {
    const { listar, leidas } = armar([]);
    expect(await listar(CONTEXTO, { clienteId: CLIENTE })).toEqual({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
    expect(leidas).toEqual([]);
  });

  it("un cliente que no es un uuid → CLIENTE_INVALIDO y no se lee nada", async () => {
    const { listar, leidas } = armar("TODAS");
    expect(await listar(CONTEXTO, { clienteId: "x" })).toEqual({
      ok: false,
      error: "CLIENTE_INVALIDO",
    });
    expect(leidas).toEqual([]);
  });
});
