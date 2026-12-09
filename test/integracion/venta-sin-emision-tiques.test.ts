import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  armarCasosDeVentaSinEmision,
  armarConsultasDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * El tique factura A (81), el tique (83) y la factura T (195) en el servidor de «Comprobantes de venta cargados» (CVC-0a; DEC-CVC-030) con una base real: el número inicial de un punto admite los tres tipos,
 * pero la carga a mano los rechaza con el error de siempre (no se carga ni un tique ni una T: entran por el importador) y no deja nada escrito.
 * Previene: un tique cargado a mano (los tiques son de controlador fiscal) y un tipo que no es de la lista.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });
const clave = (): string => randomUUID();
const HOY = hoyDeNegocio();

describe.skipIf(base === null)("venta sin emisión: tiques y factura T", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let consultas: ReturnType<typeof armarConsultasDeVentaSinEmision>;
  let m: MundoDeVentaSinEmision;
  let puntoId: string;
  let conceptoId: string;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 4);
    casos = armarCasosDeVentaSinEmision(entorno);
    consultas = armarConsultasDeVentaSinEmision(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    puntoId = valor(
      await casos.altaDePuntoDeVentaExterno(m.ctx(), {
        clave: clave(),
        emisorId: m.emisor,
        sucursalId: m.sucursal,
        numero: 3,
        numerosIniciales: [
          { tipo: "TIQUE_FACTURA_A", numero: 10 },
          { tipo: "TIQUE", numero: 20 },
          { tipo: "FACTURA_T", numero: 30 },
        ],
      }),
    ).punto.id;
    conceptoId = valor(
      await casos.crearConceptoDeVentaCargada(m.ctx(), {
        clave: clave(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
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

  it("el número inicial de un punto admite los tres tipos nuevos, uno por tipo, y se corrige mientras no haya comprobantes", async () => {
    const { rows } = await dueno.query<{ tipo: string; numero: number }>(
      "select tipo, numero from numero_inicial_de_punto_externo where punto_id = $1 order by tipo",
      [puntoId],
    );
    expect(rows).toEqual([
      { tipo: "FACTURA_T", numero: 30 },
      { tipo: "TIQUE", numero: 20 },
      { tipo: "TIQUE_FACTURA_A", numero: 10 },
    ]);
    expect(
      valor(
        await casos.corregirNumeroInicialDelPunto(m.ctx(), { puntoId, tipo: "TIQUE", numero: 25 }),
      ).inicial,
    ).toMatchObject({ tipo: "TIQUE", numero: 25 });
    expect(
      error(
        await casos.corregirNumeroInicialDelPunto(m.ctx(), {
          puntoId,
          tipo: "TIQUE_FACTURA_B",
          numero: 1,
        }),
      ),
    ).toBe("TIPO_INVALIDO");
  });

  it("repetir un tipo en el alta, o uno que no es de la lista, es TIPO_INVALIDO", async () => {
    const alta = (numerosIniciales: { tipo: string; numero: number }[]) =>
      casos.altaDePuntoDeVentaExterno(m.ctx(), {
        clave: clave(),
        emisorId: m.emisor,
        sucursalId: m.sucursal,
        numero: 90,
        numerosIniciales,
      });
    expect(
      error(
        await alta([
          { tipo: "TIQUE", numero: 1 },
          { tipo: "TIQUE", numero: 2 },
        ]),
      ),
    ).toBe("TIPO_INVALIDO");
    expect(error(await alta([{ tipo: "FACTURA_X", numero: 1 }]))).toBe("TIPO_INVALIDO");
  });

  it.each(["TIQUE_FACTURA_A", "TIQUE", "FACTURA_T"])(
    "cargar a mano un %s se rechaza con TIPO_INVALIDO y no deja nada escrito",
    async (tipo) => {
      const antes = Number(
        (await dueno.query<{ n: string }>("select count(*) as n from comprobante_de_venta_cargado"))
          .rows[0]?.n,
      );
      const r = await casos.cargarComprobante(m.ctx(), {
        clave: clave(),
        puntoId,
        tipo,
        numero: 40,
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: { tipo: "A_CUENTA" },
      });
      expect(error(r)).toBe("TIPO_INVALIDO");
      expect(
        Number(
          (
            await dueno.query<{ n: string }>(
              "select count(*) as n from comprobante_de_venta_cargado",
            )
          ).rows[0]?.n,
        ),
      ).toBe(antes);
    },
  );

  it("lo que viene del importador (un tique y una factura T) no rompe los controles: la T es una factura sin cobro vinculado; el tique, que no es una factura, no figura", async () => {
    // Estas filas las traerá el importador (CVC-7): el dueño de la base las escribe sin disparadores, con su cabecera mínima.
    await dueno.query("alter table comprobante_de_venta_cargado disable trigger user");
    const ids: Record<string, string> = {};
    try {
      for (const [clase, tipo, numero] of [
        ["FACTURA", "FACTURA_T", 61],
        ["TIQUE", "TIQUE", 62],
        ["TIQUE", "TIQUE_FACTURA_A", 63],
      ] as const) {
        const { rows } = await dueno.query<{ id: string }>(
          `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, fecha_negocio,
              neto_gravado, no_gravado, exento, iva, total, a_cuenta, estado, origen, clave_idempotencia, huella, registrado_por)
           values ($1, $2, $3, $4, $5, $6, $7, $7, 100, 0, 0, 21, 121, true, 'REGISTRADO', 'MANUAL', $8, $9, $10) returning id`,
          [
            m.empresa,
            puntoId,
            m.sucursal,
            clase,
            tipo,
            numero,
            HOY,
            randomUUID(),
            "a".repeat(64),
            m.persona,
          ],
        );
        ids[tipo] = rows[0]?.id as string;
      }
    } finally {
      await dueno.query("alter table comprobante_de_venta_cargado enable trigger user");
    }
    const sinCobro = valor(
      await consultas.facturasSinCobroVinculado(m.ctx(), { limite: 100 }),
    ).filas.map((f) => f.comprobanteId);
    expect(sinCobro).toContain(ids["FACTURA_T"]);
    expect(sinCobro).not.toContain(ids["TIQUE"]);
    expect(sinCobro).not.toContain(ids["TIQUE_FACTURA_A"]);
    const diferencias = valor(
      await consultas.diferenciasContraLaCaja(m.ctx(), { limite: 100 }),
    ).filas.map((f) => f.comprobanteId);
    expect(diferencias).not.toContain(ids["TIQUE"]);
  });
});
