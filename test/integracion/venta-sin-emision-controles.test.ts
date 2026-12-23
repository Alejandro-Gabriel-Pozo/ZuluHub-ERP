import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  anularCobroDePrueba,
  armarCasosDeVentaSinEmision,
  armarConsultasDeVentaSinEmision,
  crearCobrosDePrueba,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  sumarPersonaDeVentaSinEmision,
  type CobrosDePrueba,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * Los controles de «Comprobantes de venta cargados» (CVC-4a-2; DEC-CVC-008) con una base real y los roles reales: huecos de numeración, facturas sin cobro vinculado, diferencia contra la caja, vínculos con un cobro
 * anulado después y cobros para vincular. Solo informan: el alcance de sucursales y el aislamiento entre empresas, la paginación estable (sin repetir ni saltear) y los importes exactos como texto.
 * Previene: un control que muestra lo de otra sucursal o de otra empresa, una página que repite o saltea filas y una diferencia calculada con decimales flotantes.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const clave = (): string => randomUUID();
const HOY = hoyDeNegocio();

describe.skipIf(base === null)("venta sin emisión: controles", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let consultas: ReturnType<typeof armarConsultasDeVentaSinEmision>;
  let m: MundoDeVentaSinEmision;
  let otra: MundoDeVentaSinEmision;
  let otraSucursal: string;
  let puntoId: string;
  let puntoDeLaOtraSucursal: string;
  let conceptoId: string;
  let primerosCobros: CobrosDePrueba;
  let numeroSiguiente = 20000;
  let puntoSiguiente = 10;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8);
    casos = armarCasosDeVentaSinEmision(entorno);
    consultas = armarConsultasDeVentaSinEmision(entorno);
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
    puntoId = await nuevoPunto(m.sucursal);
    puntoDeLaOtraSucursal = await nuevoPunto(otraSucursal);
    conceptoId = valor(
      await casos.crearConceptoDeVentaCargada(m.ctx(), {
        clave: clave(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
    primerosCobros = await crearCobrosDePrueba(propia.base, dueno, m, ["1.00"]);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  function valor<T, E>(r: Resultado<T, E>): T {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  }
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
  async function nuevoPunto(sucursal: string, iniciales: { tipo: string; numero: number }[] = []) {
    return valor(
      await casos.altaDePuntoDeVentaExterno(m.ctx(), {
        clave: clave(),
        emisorId: m.emisor,
        sucursalId: sucursal,
        numero: puntoSiguiente++,
        numerosIniciales: iniciales,
      }),
    ).punto.id;
  }
  const cobros = async (...importes: string[]): Promise<readonly string[]> =>
    (
      await crearCobrosDePrueba(propia.base, dueno, m, importes, {
        escenario: primerosCobros.escenario,
        sesion: primerosCobros.sesion,
      })
    ).cobros;
  /** Una factura A REGISTRADA de $ 1.210,00 (neto $ 1.000,00 + IVA $ 210,00), «a cuenta» salvo que se pida otra cosa. */
  const factura = async (
    punto = puntoId,
    numero = numeroSiguiente++,
    parcial: Record<string, unknown> = {},
    mundo = m,
  ) =>
    valor(
      await casos.cargarComprobante(mundo.ctx(), {
        clave: clave(),
        puntoId: punto,
        tipo: "FACTURA_A",
        numero,
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: { tipo: "A_CUENTA" },
        ...parcial,
      }),
    ).comprobante;
  const vincular = (comprobanteId: string, cobroId: string, importe: string) =>
    casos.vincularCobrosAlComprobante(m.ctx(), {
      comprobanteId,
      cobros: [{ cobroId, importeCubierto: importe }],
    });
  const anular = (c: { id: string; version: number }) =>
    casos.anularComprobante(m.ctx(), {
      comprobanteId: c.id,
      versionEsperada: c.version,
      motivo: "Error de carga",
    });

  describe("huecos de numeración", () => {
    it("son los números sin registro vigente entre el inicial y el mayor cargado; anular uno lo vuelve hueco y lo pendiente cuenta como cargado", async () => {
      const punto = await nuevoPunto(m.sucursal, [{ tipo: "FACTURA_A", numero: 98 }]);
      const a = await factura(punto, 100);
      await factura(punto, 103);
      const tramos = async () =>
        valor(await consultas.huecosDeNumeracion(m.ctx())).tramos.filter(
          (t) => t.puntoId === punto,
        );
      expect((await tramos()).map((t) => [t.tipo, t.desde, t.hasta])).toEqual([
        ["FACTURA_A", 98, 99],
        ["FACTURA_A", 101, 102],
      ]);
      valor(await anular(a));
      expect((await tramos()).map((t) => [t.desde, t.hasta])).toEqual([[98, 102]]);
    });

    it("sin número inicial el rango empieza en el menor cargado: no hay hueco antes", async () => {
      const punto = await nuevoPunto(m.sucursal);
      await factura(punto, 500);
      await factura(punto, 502);
      const t = valor(await consultas.huecosDeNumeracion(m.ctx())).tramos.filter(
        (x) => x.puntoId === punto,
      );
      expect(t.map((x) => [x.desde, x.hasta])).toEqual([[501, 501]]);
    });

    it("solo se ven las sucursales del alcance y nunca las de otra empresa", async () => {
      const punto = await nuevoPunto(otraSucursal);
      await factura(punto, 700);
      await factura(punto, 703);
      const delPunto = (r: Awaited<ReturnType<typeof consultas.huecosDeNumeracion>>) =>
        valor(r).tramos.filter((t) => t.puntoId === punto);
      expect(delPunto(await consultas.huecosDeNumeracion(m.ctx()))).toHaveLength(1);
      const acotado = armarConsultasDeVentaSinEmision(
        crearEntornoDeVentaSinEmision(propia.base, 2, (tx) => ({
          ...tx,
          autorizacion: {
            ...tx.autorizacion,
            sucursalesDelActor: () => Promise.resolve([sucursalId(m.sucursal)]),
          },
        })),
      );
      expect(delPunto(await acotado.huecosDeNumeracion(m.ctx()))).toHaveLength(0);
      expect(valor(await consultas.huecosDeNumeracion(otra.ctx())).tramos).toEqual([]);
    });
  });

  describe("facturas sin cobro vinculado", () => {
    it("lista las facturas registradas sin vínculo vigente: vincular la saca, desvincular la devuelve; las anuladas y las notas no figuran", async () => {
      const punto = await nuevoPunto(m.sucursal);
      const [cobro] = await cobros("1210.00");
      const a = await factura(punto);
      const b = await factura(punto);
      const anulada = await factura(punto);
      valor(await anular(anulada));
      const ids = async () =>
        valor(await consultas.facturasSinCobroVinculado(m.ctx(), { limite: 100 }))
          .filas.filter((f) => f.puntoNumero === puntoNumero.get(punto))
          .map((f) => f.comprobanteId)
          .sort();
      const puntoNumero = new Map<string, number>();
      puntoNumero.set(
        punto,
        (
          await dueno.query<{ numero: number }>(
            "select numero from punto_de_venta_externo where id = $1",
            [punto],
          )
        ).rows[0]?.numero as number,
      );
      expect(await ids()).toEqual([a.id, b.id].sort());
      valor(await vincular(a.id, cobro as string, "1210.00"));
      expect(await ids()).toEqual([b.id]);
      valor(
        await casos.desvincularCobroDelComprobante(m.ctx(), {
          comprobanteId: a.id,
          cobroId: cobro as string,
          motivo: "No era esa factura",
        }),
      );
      expect(await ids()).toEqual([a.id, b.id].sort());
    });

    it("la paginación tiene orden estable: dos páginas seguidas no repiten ni saltean, y la última no tiene siguiente", async () => {
      const punto = await nuevoPunto(m.sucursal);
      const hechas = [];
      for (let i = 0; i < 5; i++) hechas.push(await factura(punto));
      const vistas: string[] = [];
      let cursor: { fecha: string; id: string } | undefined;
      for (let vuelta = 0; vuelta < 40; vuelta++) {
        const p = valor(
          await consultas.facturasSinCobroVinculado(m.ctx(), { limite: 2, despuesDe: cursor }),
        );
        expect(p.filas.length).toBeLessThanOrEqual(2);
        vistas.push(...p.filas.map((f) => f.comprobanteId));
        if (p.siguiente === null) break;
        cursor = p.siguiente;
      }
      expect(new Set(vistas).size).toBe(vistas.length);
      for (const h of hechas) expect(vistas).toContain(h.id);
    });

    it("valida la entrada: límite fuera de rango y cursor mal formado se rechazan sin leer", async () => {
      expect(error(await consultas.facturasSinCobroVinculado(m.ctx(), { limite: 0 }))).toBe(
        "LIMITE_INVALIDO",
      );
      expect(error(await consultas.facturasSinCobroVinculado(m.ctx(), { limite: 101 }))).toBe(
        "LIMITE_INVALIDO",
      );
      expect(
        error(
          await consultas.facturasSinCobroVinculado(m.ctx(), {
            despuesDe: { fecha: "ayer", id: randomUUID() },
          }),
        ),
      ).toBe("CURSOR_INVALIDO");
      expect(
        error(
          await consultas.facturasSinCobroVinculado(m.ctx(), {
            despuesDe: { fecha: HOY, id: "no-es-uuid" },
          }),
        ),
      ).toBe("CURSOR_INVALIDO");
    });

    it("no mezcla empresas ni sucursales fuera del alcance", async () => {
      const punto = await nuevoPunto(otraSucursal);
      const f = await factura(punto);
      const todas = valor(await consultas.facturasSinCobroVinculado(m.ctx(), { limite: 100 }));
      expect(todas.filas.some((x) => x.comprobanteId === f.id)).toBe(true);
      const acotado = armarConsultasDeVentaSinEmision(
        crearEntornoDeVentaSinEmision(propia.base, 2, (tx) => ({
          ...tx,
          autorizacion: {
            ...tx.autorizacion,
            sucursalesDelActor: () => Promise.resolve([sucursalId(m.sucursal)]),
          },
        })),
      );
      const delAlcance = valor(await acotado.facturasSinCobroVinculado(m.ctx(), { limite: 100 }));
      expect(delAlcance.filas.some((x) => x.comprobanteId === f.id)).toBe(false);
      const deOtra = valor(await consultas.facturasSinCobroVinculado(otra.ctx(), { limite: 100 }));
      expect(deOtra.filas.some((x) => x.comprobanteId === f.id)).toBe(false);
    });
  });

  describe("diferencia contra la caja", () => {
    it("muestra total, suma de lo vinculado y la diferencia exacta como texto; si cuadra, no figura", async () => {
      const [a, b] = await cobros("1000.00", "210.00");
      const c = await factura();
      valor(await vincular(c.id, a as string, "1000.00"));
      const de = async () =>
        valor(await consultas.diferenciasContraLaCaja(m.ctx(), { limite: 100 })).filas.find(
          (f) => f.comprobanteId === c.id,
        );
      expect(await de()).toMatchObject({
        total: "1210.00",
        sumaDeCobros: "1000.00",
        diferencia: "210.00",
        restoSinFacturar: "0.00",
      });
      valor(await vincular(c.id, b as string, "210.00"));
      expect(await de()).toBeUndefined();
    });

    it("de un cobro más grande que la factura se vincula hasta el total y el resto queda a la vista (0222); las facturas sin vínculos no entran", async () => {
      const [a] = await cobros("1500.00");
      const c = await factura();
      const sinVinculos = await factura();
      expect(await vincular(c.id, a as string, "1500.00")).toEqual({
        ok: false,
        error: "COBRO_EXCEDE_EL_TOTAL",
      });
      valor(await vincular(c.id, a as string, "1210.00"));
      const filas = valor(await consultas.diferenciasContraLaCaja(m.ctx(), { limite: 100 })).filas;
      expect(filas.find((f) => f.comprobanteId === c.id)).toMatchObject({
        sumaDeCobros: "1210.00",
        diferencia: "0.00",
        restoSinFacturar: "290.00",
      });
      expect(filas.some((f) => f.comprobanteId === sinVinculos.id)).toBe(false);
    });
  });

  describe("vínculos con un cobro anulado después", () => {
    it("un cobro anulado en caja deja su vínculo vigente a la vista (red de seguridad); desvincular lo saca", async () => {
      const [a] = await cobros("100.00");
      const c = await factura();
      valor(await vincular(c.id, a as string, "100.00"));
      const hay = async () =>
        valor(await consultas.vinculosConCobroAnulado(m.ctx(), { limite: 100 })).filas.some(
          (f) => f.comprobanteId === c.id,
        );
      expect(await hay()).toBe(false);
      await anularCobroDePrueba(dueno, m, primerosCobros, a as string, "100.00");
      expect(await hay()).toBe(true);
      valor(
        await casos.desvincularCobroDelComprobante(m.ctx(), {
          comprobanteId: c.id,
          cobroId: a as string,
          motivo: "El cobro se anuló",
        }),
      );
      expect(await hay()).toBe(false);
    });
  });

  describe("cobros para vincular", () => {
    it("lista los cobros de caja de la sucursal con su medio, importe y si ya están en una factura; los anulados no figuran; «solo libres» saca los vinculados", async () => {
      const [a, b, anulado] = await cobros("11.00", "22.00", "33.00");
      const c = await factura();
      valor(await vincular(c.id, a as string, "11.00"));
      await anularCobroDePrueba(dueno, m, primerosCobros, anulado as string, "33.00");
      const todos = valor(await consultas.cobrosParaVincular(m.ctx(), { limite: 100 })).filas;
      const propios = (ids: readonly (string | undefined)[]) =>
        todos.filter((f) => ids.includes(f.cobroId));
      expect(
        propios([a, b, anulado])
          .map((f) => f.cobroId)
          .sort(),
      ).toEqual([a, b].sort());
      const delA = todos.find((f) => f.cobroId === a);
      expect(delA).toMatchObject({ importe: "11.00", tipo: "TICKET" });
      expect(delA?.vinculadoA).toMatchObject({ comprobanteId: c.id, tipo: "FACTURA_A" });
      expect(todos.find((f) => f.cobroId === b)?.vinculadoA).toBeNull();
      const libres = valor(
        await consultas.cobrosParaVincular(m.ctx(), { soloLibres: true, limite: 100 }),
      ).filas;
      expect(libres.some((f) => f.cobroId === a)).toBe(false);
      expect(libres.some((f) => f.cobroId === b)).toBe(true);
    });

    it("filtra por tipo y por jornada, y rechaza filtros mal formados", async () => {
      const [a] = await cobros("44.00");
      // La jornada de la sesión de caja (su fecha de negocio) es la que filtra, no el día de hoy del reloj.
      const jornada = (
        await dueno.query<{ f: string }>(
          "select fecha_negocio::text as f from sesion_caja where id = $1",
          [primerosCobros.sesion],
        )
      ).rows[0]?.f as string;
      expect(
        valor(
          await consultas.cobrosParaVincular(m.ctx(), { tipo: "INGRESO_DE_DINERO", limite: 100 }),
        ).filas.some((f) => f.cobroId === a),
      ).toBe(false);
      expect(
        valor(
          await consultas.cobrosParaVincular(m.ctx(), { tipo: "TICKET", limite: 100 }),
        ).filas.some((f) => f.cobroId === a),
      ).toBe(true);
      expect(
        valor(
          await consultas.cobrosParaVincular(m.ctx(), {
            desde: jornada,
            hasta: jornada,
            limite: 100,
          }),
        ).filas.some((f) => f.cobroId === a),
      ).toBe(true);
      expect(
        valor(
          await consultas.cobrosParaVincular(m.ctx(), {
            desde: "2001-01-01",
            hasta: "2001-01-02",
            limite: 100,
          }),
        ).filas.some((f) => f.cobroId === a),
      ).toBe(false);
      expect(error(await consultas.cobrosParaVincular(m.ctx(), { desde: "mañana" }))).toBe(
        "FILTRO_INVALIDO",
      );
      expect(
        error(await consultas.cobrosParaVincular(m.ctx(), { desde: jornada, hasta: "2001-01-01" })),
      ).toBe("FILTRO_INVALIDO");
      expect(
        error(
          await consultas.cobrosParaVincular(m.ctx(), {
            tipo: "OTRA_COSA" as unknown as "TICKET",
          }),
        ),
      ).toBe("FILTRO_INVALIDO");
      expect(error(await consultas.cobrosParaVincular(m.ctx(), { sucursalId: "x" }))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
    });

    it("la paginación no repite ni saltea; otra empresa y otra sucursal fuera del alcance no ven estos cobros", async () => {
      const lista = await cobros("1.10", "1.20", "1.30", "1.40", "1.50");
      const vistos: string[] = [];
      let cursor: { registradoEn: Date; id: string } | undefined;
      for (let vuelta = 0; vuelta < 60; vuelta++) {
        const p = valor(
          await consultas.cobrosParaVincular(m.ctx(), { limite: 2, despuesDe: cursor }),
        );
        vistos.push(...p.filas.map((f) => f.cobroId));
        if (p.siguiente === null) break;
        cursor = p.siguiente;
      }
      expect(new Set(vistos).size).toBe(vistos.length);
      for (const id of lista) expect(vistos).toContain(id);
      const deOtra = valor(await consultas.cobrosParaVincular(otra.ctx(), { limite: 100 }));
      expect(deOtra.filas.some((f) => lista.includes(f.cobroId))).toBe(false);
      const acotado = armarConsultasDeVentaSinEmision(
        crearEntornoDeVentaSinEmision(propia.base, 2, (tx) => ({
          ...tx,
          autorizacion: {
            ...tx.autorizacion,
            sucursalesDelActor: () => Promise.resolve([sucursalId(otraSucursal)]),
          },
        })),
      );
      const aca = valor(await acotado.cobrosParaVincular(m.ctx(), { limite: 100 }));
      expect(aca.filas.some((f) => lista.includes(f.cobroId))).toBe(false);
    });
  });

  it("un operador mira dentro de su alcance; sin alcance ni permiso no se ve nada", async () => {
    const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
    expect(valor(await consultas.huecosDeNumeracion(operador())).tramos).toBeDefined();
    const sinAlcance = armarConsultasDeVentaSinEmision(
      crearEntornoDeVentaSinEmision(propia.base, 2, (tx) => ({
        ...tx,
        autorizacion: { ...tx.autorizacion, sucursalesDelActor: () => Promise.resolve([]) },
      })),
    );
    expect(
      valor(await sinAlcance.facturasSinCobroVinculado(m.ctx(), { limite: 100 })).filas,
    ).toEqual([]);
    expect(valor(await sinAlcance.cobrosParaVincular(m.ctx(), { limite: 100 })).filas).toEqual([]);
    void puntoDeLaOtraSucursal;
  });
});
