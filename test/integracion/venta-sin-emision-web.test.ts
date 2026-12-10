import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  corregirElNumeroInicialDelPunto,
  crearElConceptoDeVentaCargada,
  darDeAltaElPuntoDeVentaExterno,
  desactivarElConceptoDeVentaCargada,
  desactivarElPuntoDeVentaExterno,
  leerLosConceptosDeVentaCargada,
  leerLosEmisoresParaElegir,
  leerLosPuntosDeVentaExternos,
  reactivarElPuntoDeVentaExterno,
  type DependenciasDeVentaSinEmisionWeb,
} from "../../src/composicion/venta-sin-emision-web";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import { nombreUnico } from "./unicos";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { crearPuntoDeVenta, type Mundo } from "./fiscal-apoyo";
import {
  armarCasosDeVentaSinEmision,
  armarConsultasDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  sumarPersonaDeVentaSinEmision,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * La frontera web de las pantallas de configuración de «Comprobantes de venta cargados» (CVC-3a-1) con una base real y los roles reales: de lo que manda el navegador a los casos de uso y las consultas, con
 * el código público que vuelve. Previene: que el navegador fije la empresa o quién actúa, un doble clic que duplica un punto o un concepto, un operador que escribe, una sucursal fuera del alcance y lo de una
 * empresa visible desde otra.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });
const GENERICO = { ok: false, error: { codigo: "VENTA_SIN_EMISION_ACCION_NO_PERMITIDA" } };
const clave = (): string => randomUUID();

describe.skipIf(base === null)("venta sin emisión: frontera web de la configuración", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let m: MundoDeVentaSinEmision;
  let otra: MundoDeVentaSinEmision;
  let otraSucursal: string;
  let d: DependenciasDeVentaSinEmisionWeb;
  const registrados: string[] = [];
  let numeroDePunto = 20;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8);
    const casos = armarCasosDeVentaSinEmision(entorno);
    const consultas = armarConsultasDeVentaSinEmision(entorno);
    d = {
      casosDeUso: () => casos,
      consultas: () => consultas,
      respuesta: { registrar: (x) => registrados.push(x) },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otra = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otraSucursal = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const alta = (parcial: Record<string, unknown> = {}) => ({
    clave: clave(),
    emisorId: m.emisor,
    sucursalId: m.sucursal,
    numero: numeroDePunto++,
    numerosIniciales: [{ tipo: "FACTURA_A", numero: 98 }],
    ...parcial,
  });
  function dato<T>(r: { ok: boolean; dato?: T; error?: unknown }): T {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.dato as T;
  }

  describe("puntos de venta externos", () => {
    it("el alta crea el punto con su número inicial; repetir el mismo pedido (doble clic) devuelve el mismo punto y no duplica", async () => {
      const pedido = alta();
      const uno = dato(await darDeAltaElPuntoDeVentaExterno(d, m.ctx(), pedido));
      const dos = dato(await darDeAltaElPuntoDeVentaExterno(d, m.ctx(), pedido));
      expect(dos.id).toBe(uno.id);
      expect(uno).toMatchObject({
        numero: pedido.numero,
        sucursalId: m.sucursal,
        activo: true,
        numerosIniciales: [{ tipo: "FACTURA_A", numero: 98 }],
      });
      const lista = dato(await leerLosPuntosDeVentaExternos(d, m.ctx()));
      expect(lista.filter((p) => p.id === uno.id)).toHaveLength(1);
    });

    it("dos altas a la vez con la misma clave dejan un solo punto", async () => {
      const pedido = alta();
      const [x, y] = await Promise.all([
        darDeAltaElPuntoDeVentaExterno(d, m.ctx(), pedido),
        darDeAltaElPuntoDeVentaExterno(d, m.ctx(), pedido),
      ]);
      expect(x.ok && y.ok).toBe(true);
      expect(dato(x).id).toBe(dato(y).id);
    });

    it("el navegador no puede fijar la empresa ni quién crea: una clave de más es el genérico y no escribe", async () => {
      const antes = dato(await leerLosPuntosDeVentaExternos(d, m.ctx())).length;
      const r = await darDeAltaElPuntoDeVentaExterno(d, m.ctx(), alta({ empresaId: otra.empresa }));
      expect(r).toMatchObject(GENERICO);
      expect(dato(await leerLosPuntosDeVentaExternos(d, m.ctx())).length).toBe(antes);
    });

    it("un número que ya es el de un punto del sistema activo sale con su texto propio (F8) y no crea nada", async () => {
      const ocupado = numeroDePunto++;
      await crearPuntoDeVenta(
        dueno,
        { empresa: m.empresa, sucursal: m.sucursal, emisor: m.emisor } as unknown as Mundo,
        { numero: ocupado, activo: true },
      );
      const antes = dato(await leerLosPuntosDeVentaExternos(d, m.ctx())).length;
      expect(
        await darDeAltaElPuntoDeVentaExterno(d, m.ctx(), alta({ numero: ocupado })),
      ).toMatchObject({
        ok: false,
        error: {
          codigo: "VENTA_SIN_EMISION_PUNTO_DEL_SISTEMA",
          clave: "ventas_cargadas.error.punto_del_sistema",
        },
      });
      expect(dato(await leerLosPuntosDeVentaExternos(d, m.ctx())).length).toBe(antes);
    });

    it("desactivar y reactivar son idempotentes por estado y llevan la versión: una versión vieja con el punto activo sale con el aviso de Fiscal (CVC-3d-1: «Los datos cambiaron mientras los mirabas…»)", async () => {
      const punto = dato(await darDeAltaElPuntoDeVentaExterno(d, m.ctx(), alta()));
      const baja = dato(
        await desactivarElPuntoDeVentaExterno(d, m.ctx(), {
          puntoId: punto.id,
          versionEsperada: punto.version,
        }),
      );
      expect(baja.activo).toBe(false);
      const otraVez = dato(
        await desactivarElPuntoDeVentaExterno(d, m.ctx(), {
          puntoId: punto.id,
          versionEsperada: punto.version,
        }),
      );
      expect(otraVez.activo).toBe(false);
      const alta2 = dato(
        await reactivarElPuntoDeVentaExterno(d, m.ctx(), {
          puntoId: punto.id,
          versionEsperada: baja.version,
        }),
      );
      expect(alta2.activo).toBe(true);
      expect(
        await desactivarElPuntoDeVentaExterno(d, m.ctx(), {
          puntoId: punto.id,
          versionEsperada: 1,
        }),
      ).toMatchObject({ ok: false, error: { codigo: "FISCAL_VERSION_DESACTUALIZADA" } });
    });

    it("corregir el número inicial antes de usarlo; la lista de desactivados solo si se pide", async () => {
      const punto = dato(await darDeAltaElPuntoDeVentaExterno(d, m.ctx(), alta()));
      const corregido = dato(
        await corregirElNumeroInicialDelPunto(d, m.ctx(), {
          puntoId: punto.id,
          tipo: "FACTURA_A",
          numero: 120,
        }),
      );
      expect(corregido).toEqual({ tipo: "FACTURA_A", numero: 120 });
      await desactivarElPuntoDeVentaExterno(d, m.ctx(), {
        puntoId: punto.id,
        versionEsperada: punto.version,
      });
      expect(
        dato(await leerLosPuntosDeVentaExternos(d, m.ctx())).some((p) => p.id === punto.id),
      ).toBe(false);
      expect(
        dato(await leerLosPuntosDeVentaExternos(d, m.ctx(), { incluirDesactivados: true })).some(
          (p) => p.id === punto.id && !p.activo,
        ),
      ).toBe(true);
      expect(
        await leerLosPuntosDeVentaExternos(d, m.ctx(), { incluirDesactivados: "si" }),
      ).toMatchObject(GENERICO);
    });

    it("el operador mira pero no escribe; los emisores los ve solo quien administra los puntos", async () => {
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      expect((await leerLosPuntosDeVentaExternos(d, operador())).ok).toBe(true);
      expect(await darDeAltaElPuntoDeVentaExterno(d, operador(), alta())).toMatchObject({
        ok: false,
      });
      const emisores = dato(await leerLosEmisoresParaElegir(d, m.ctx()));
      expect(emisores.map((e) => e.id)).toContain(m.emisor);
      expect((await leerLosEmisoresParaElegir(d, operador())).ok).toBe(false);
    });

    it("una sucursal fuera del alcance no se puede elegir ni se ve; lo de otra empresa no se ve", async () => {
      const acotado = armarConsultasYCasosAcotados([m.sucursal]);
      const dentro = dato(
        await darDeAltaElPuntoDeVentaExterno(acotado, m.ctx(), alta({ sucursalId: m.sucursal })),
      );
      const fuera = dato(
        await darDeAltaElPuntoDeVentaExterno(d, m.ctx(), alta({ sucursalId: otraSucursal })),
      );
      expect(
        await darDeAltaElPuntoDeVentaExterno(acotado, m.ctx(), alta({ sucursalId: otraSucursal })),
      ).toMatchObject({ ok: false });
      const vistos = dato(await leerLosPuntosDeVentaExternos(acotado, m.ctx())).map((p) => p.id);
      expect(vistos).toContain(dentro.id);
      expect(vistos).not.toContain(fuera.id);
      const deOtra = dato(await leerLosPuntosDeVentaExternos(d, otra.ctx())).map((p) => p.id);
      expect(deOtra).not.toContain(dentro.id);
      expect(deOtra).not.toContain(fuera.id);
    });
  });

  describe("conceptos", () => {
    it("crear un concepto; repetir el pedido no duplica; el mismo nombre con otra clave sale con su texto propio", async () => {
      const pedido = {
        clave: clave(),
        nombre: nombreUnico("Alojamiento"),
        alicuotaPorDefecto: "21",
      };
      const uno = dato(await crearElConceptoDeVentaCargada(d, m.ctx(), pedido));
      const dos = dato(await crearElConceptoDeVentaCargada(d, m.ctx(), pedido));
      expect(dos.id).toBe(uno.id);
      expect(uno).toMatchObject({ nombre: pedido.nombre, alicuotaPorDefecto: "21", activo: true });
      expect(
        await crearElConceptoDeVentaCargada(d, m.ctx(), { ...pedido, clave: clave() }),
      ).toMatchObject({
        ok: false,
        error: {
          codigo: "VENTA_SIN_EMISION_CONCEPTO_YA_EXISTE",
          clave: "ventas_cargadas.error.concepto_ya_existe",
        },
      });
    });

    it("desactivar es idempotente; el desactivado sale de la lista salvo que se pida; el operador mira y no escribe", async () => {
      const c = dato(
        await crearElConceptoDeVentaCargada(d, m.ctx(), {
          clave: clave(),
          nombre: nombreUnico("Lavandería"),
          alicuotaPorDefecto: "21",
        }),
      );
      const baja = dato(
        await desactivarElConceptoDeVentaCargada(d, m.ctx(), {
          conceptoId: c.id,
          versionEsperada: c.version,
        }),
      );
      expect(baja.activo).toBe(false);
      expect(
        dato(
          await desactivarElConceptoDeVentaCargada(d, m.ctx(), {
            conceptoId: c.id,
            versionEsperada: c.version,
          }),
        ).activo,
      ).toBe(false);
      expect(
        dato(await leerLosConceptosDeVentaCargada(d, m.ctx())).some((x) => x.id === c.id),
      ).toBe(false);
      expect(
        dato(await leerLosConceptosDeVentaCargada(d, m.ctx(), { incluirDesactivados: true })).some(
          (x) => x.id === c.id,
        ),
      ).toBe(true);
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      expect((await leerLosConceptosDeVentaCargada(d, operador())).ok).toBe(true);
      expect(
        (
          await crearElConceptoDeVentaCargada(d, operador(), {
            clave: clave(),
            nombre: "Otro",
            alicuotaPorDefecto: "21",
          })
        ).ok,
      ).toBe(false);
      const deOtra = dato(
        await leerLosConceptosDeVentaCargada(otraDeps(), otra.ctx(), { incluirDesactivados: true }),
      );
      expect(deOtra.some((x) => x.id === c.id)).toBe(false);
    });
  });

  /** Las mismas dependencias, pero quien actúa solo alcanza esas sucursales. */
  function armarConsultasYCasosAcotados(
    sucursales: readonly string[],
  ): DependenciasDeVentaSinEmisionWeb {
    const acotado = crearEntornoDeVentaSinEmision(propia.base, 2, (tx) => ({
      ...tx,
      autorizacion: {
        ...tx.autorizacion,
        sucursalesDelActor: () => Promise.resolve(sucursales.map((s) => sucursalId(s))),
      },
    }));
    return {
      casosDeUso: () => armarCasosDeVentaSinEmision(acotado),
      consultas: () => armarConsultasDeVentaSinEmision(acotado),
      respuesta: d.respuesta,
    };
  }
  function otraDeps(): DependenciasDeVentaSinEmisionWeb {
    return d;
  }
});
