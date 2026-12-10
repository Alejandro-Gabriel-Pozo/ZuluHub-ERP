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
  crearCobrosDePrueba,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  sumarPersonaDeVentaSinEmision,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * Las LECTURAS del formulario de carga manual (CVC-3c-1) con una base real y los roles reales. Solo leen. Cubre: los puntos ACTIVOS de la sucursal y de la empresa de la persona (nunca los de otra sucursal ni los de otra
 * empresa), las letras que el emisor puede emitir (y «ninguna» si su condición no se puede verificar), el siguiente número por tipo (mayor vigente + 1; el anulado lo libera; sin cargados, el inicial del punto; sin
 * nada, vacío), conceptos y medios activos, el operador solo en su sucursal, las facturas candidatas con su saldo acreditable, el tope de consumidor final y que leer no escribe nada.
 * Previene: ofrecer una letra que el emisor no puede emitir, sugerir el número de otro punto o de un anulado, mostrar un punto o una factura de otra sucursal o empresa, y que un `%` de la búsqueda valga como comodín.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const clave = (): string => randomUUID();
const HOY = hoyDeNegocio();

describe.skipIf(base === null)("venta sin emisión: lecturas del formulario de carga", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let consultas: ReturnType<typeof armarConsultasDeVentaSinEmision>;
  let m: MundoDeVentaSinEmision;
  let otra: MundoDeVentaSinEmision;
  let norte: string;
  let puntoCentro: string;
  let puntoNorte: string;
  let conceptoId: string;
  let medioEfectivo: string;
  let numero = 70000;
  let puntoSiguiente = 100;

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
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    puntoCentro = (await nuevoPunto(m, m.sucursal)).id;
    puntoNorte = (await nuevoPunto(m, norte)).id;
    conceptoId = valor(
      await casos.crearConceptoDeVentaCargada(m.ctx(), {
        clave: clave(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
    medioEfectivo = (await crearCobrosDePrueba(propia.base, dueno, m, ["1.00"])).escenario.medios
      .EFECTIVO;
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
  async function nuevoPunto(
    mundo: MundoDeVentaSinEmision,
    sucursal: string,
    numerosIniciales: readonly { tipo: string; numero: number }[] = [],
  ) {
    return valor(
      await casos.altaDePuntoDeVentaExterno(mundo.ctx(), {
        clave: clave(),
        emisorId: mundo.emisor,
        sucursalId: sucursal,
        numero: puntoSiguiente++,
        numerosIniciales,
      }),
    ).punto;
  }
  const cargar = async (parcial: Record<string, unknown> = {}, mundo = m, punto = puntoCentro) =>
    valor(
      await casos.cargarComprobante(mundo.ctx(), {
        clave: clave(),
        puntoId: punto,
        tipo: "FACTURA_A",
        numero: numero++,
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: { tipo: "A_CUENTA" },
        ...parcial,
      }),
    ).comprobante;
  const datos = (entrada: Record<string, unknown> = {}, mundo = m) =>
    consultas.datosParaCargarUnComprobante(mundo.ctx(), {
      sucursalElegida: m.sucursal,
      ...entrada,
    });
  const siguiente = async (punto: string, tipo: string, entrada = {}): Promise<number | null> => {
    const p = valor(await datos(entrada)).puntos.find((x) => x.id === punto);
    return p?.siguientes.find((s) => s.tipo === tipo)?.numero ?? null;
  };
  const conteos = async () =>
    (
      await dueno.query<{ comprobantes: string; auditorias: string }>(
        `select (select count(*) from comprobante_de_venta_cargado where empresa_id = $1)::text as comprobantes,
                (select count(*) from auditoria_empresa where empresa_id = $1)::text as auditorias`,
        [m.empresa],
      )
    ).rows[0];

  describe("datos para cargar", () => {
    it("ofrece solo los puntos activos de la sucursal elegida y de la empresa de la persona", async () => {
      const punto = await nuevoPunto(m, m.sucursal);
      const ajeno = await nuevoPunto(otra, otra.sucursal);
      const ids = valor(await datos()).puntos.map((p) => p.id);
      expect(ids).toContain(puntoCentro);
      expect(ids).toContain(punto.id);
      expect(ids).not.toContain(puntoNorte);
      expect(ids).not.toContain(ajeno.id);
      valor(
        await casos.desactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: punto.id,
          versionEsperada: punto.version,
        }),
      );
      expect(valor(await datos()).puntos.map((p) => p.id)).not.toContain(punto.id);
      const enNorte = valor(await datos({ sucursalElegida: norte })).puntos.map((p) => p.id);
      expect(enNorte).toContain(puntoNorte);
      expect(enNorte).not.toContain(puntoCentro);
    });

    it("sin sucursal elegida con dos abiertas no hay datos; una fuera de alcance tampoco", async () => {
      expect(error(await consultas.datosParaCargarUnComprobante(m.ctx(), {}))).toBe(
        "SUCURSAL_NO_ELEGIDA",
      );
      expect(
        error(
          await consultas.datosParaCargarUnComprobante(m.ctx(), { sucursalElegida: randomUUID() }),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    });

    it("el siguiente número es el mayor vigente más uno; el anulado lo libera; sin cargados sale el inicial; sin nada, vacío", async () => {
      const punto = await nuevoPunto(m, m.sucursal, [{ tipo: "FACTURA_B", numero: 501 }]);
      expect(await siguiente(punto.id, "FACTURA_A")).toBeNull();
      expect(await siguiente(punto.id, "FACTURA_B")).toBe(501);
      await cargar({ numero: 10 }, m, punto.id);
      const diez = await cargar({ numero: 11 }, m, punto.id);
      expect(await siguiente(punto.id, "FACTURA_A")).toBe(12);
      valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: diez.id,
          versionEsperada: diez.version,
          motivo: "Error de carga",
        }),
      );
      expect(await siguiente(punto.id, "FACTURA_A")).toBe(11);
      // El número de otro punto o de otro tipo no cuenta.
      expect(await siguiente(punto.id, "FACTURA_B")).toBe(501);
      expect(await siguiente(puntoCentro, "FACTURA_B")).not.toBe(11);
    });

    it("las letras salen de la condición del emisor en la fecha; sin datos fiscales confirmados, ninguna y no verificable", async () => {
      expect(
        valor(await datos()).puntos.find((p) => p.id === puntoCentro)?.letrasPermitidas,
      ).toEqual(["A", "B"]);
      const mono = await crearMundoDeVentaSinEmision(entornoBase, dueno, {
        condicionDelEmisor: "MONOTRIBUTO",
      });
      const sin = await crearMundoDeVentaSinEmision(entornoBase, dueno, {
        condicionDelEmisor: null,
      });
      for (const [mundo, letras, verificables] of [
        [mono, ["C"], true],
        [sin, [], false],
      ] as const) {
        await nuevoPunto(mundo, mundo.sucursal);
        const d = valor(
          await consultas.datosParaCargarUnComprobante(mundo.ctx(), {
            sucursalElegida: mundo.sucursal,
          }),
        );
        expect(d.puntos[0]?.letrasPermitidas).toEqual(letras);
        expect(d.puntos[0]?.letrasVerificables).toBe(verificables);
      }
    });

    it("una fecha inválida o futura se rechaza", async () => {
      expect(error(await datos({ fecha: "2026-02-30" }))).toBe("FECHA_INVALIDA");
      expect(error(await datos({ fecha: "2999-01-01" }))).toBe("FECHA_FUERA_DE_RANGO");
      expect(valor(await datos({ fecha: "2026-01-15" })).fecha).toBe("2026-01-15");
    });

    it("conceptos y medios: solo los activos de la empresa", async () => {
      const concepto = valor(
        await casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre: "Para desactivar",
          alicuotaPorDefecto: "10.5",
        }),
      ).concepto;
      expect(valor(await datos()).conceptos.map((c) => c.id)).toContain(concepto.id);
      valor(
        await casos.desactivarConceptoDeVentaCargada(m.ctx(), {
          conceptoId: concepto.id,
          versionEsperada: concepto.version,
        }),
      );
      const d = valor(await datos());
      expect(d.conceptos.map((c) => c.id)).not.toContain(concepto.id);
      expect(d.conceptos.map((c) => c.id)).toContain(conceptoId);
      expect(d.medios.map((x) => x.id)).toContain(medioEfectivo);
      const deOtra = valor(
        await consultas.datosParaCargarUnComprobante(otra.ctx(), {
          sucursalElegida: otra.sucursal,
        }),
      );
      expect(deOtra.conceptos.map((c) => c.id)).not.toContain(conceptoId);
      expect(deOtra.medios.map((x) => x.id)).not.toContain(medioEfectivo);
    });

    it("el operador carga solo en su sucursal; el módulo sin activar rechaza", async () => {
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      const propios = valor(
        await consultas.datosParaCargarUnComprobante(operador(), { sucursalElegida: m.sucursal }),
      );
      expect(propios.puntos.length).toBeGreaterThan(0);
      expect(
        error(await consultas.datosParaCargarUnComprobante(operador(), { sucursalElegida: norte })),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      const sinActivar = await crearMundoDeVentaSinEmision(entornoBase, dueno, { activados: [] });
      expect(error(await consultas.datosParaCargarUnComprobante(sinActivar.ctx(), {}))).toBe(
        "MODULO_NO_ACTIVO",
      );
    });

    it("leer no escribe: ni comprobantes ni auditoría", async () => {
      const antes = await conteos();
      await datos();
      await consultas.facturasParaUnaNota(m.ctx(), { sucursalElegida: m.sucursal });
      await consultas.topeDelComprobante(m.ctx(), { fecha: HOY, total: "10.00" });
      expect(await conteos()).toEqual(antes);
    });
  });

  describe("facturas para una nota", () => {
    it("trae las facturas vigentes de la sucursal con su saldo; la nota de crédito lo baja y la anulada lo devuelve", async () => {
      const punto = (await nuevoPunto(m, m.sucursal)).id;
      const f = await cargar({ numero: 9001, receptorNombre: "Ana Pérez" }, m, punto);
      const nota = await cargar(
        {
          tipo: "NOTA_CREDITO_A",
          numero: 1,
          facturaAsociadaId: f.id,
          lineas: [{ conceptoId, alicuota: "21", importe: "500.00" }],
          total: "605.00",
        },
        m,
        punto,
      );
      const buscar = async (entrada: Record<string, unknown>) =>
        valor(
          await consultas.facturasParaUnaNota(m.ctx(), { sucursalElegida: m.sucursal, ...entrada }),
        );
      const encontrada = (await buscar({ numero: 9001 })).find((x) => x.id === f.id);
      expect(encontrada?.total).toBe("1210.00");
      expect(encontrada?.saldo).toBe("605.00");
      valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: nota.id,
          versionEsperada: nota.version,
          motivo: "Error de carga",
        }),
      );
      expect((await buscar({ numero: 9001 })).find((x) => x.id === f.id)?.saldo).toBe("1210.00");
      // Las notas no son facturas candidatas, y por nombre también se encuentra.
      expect((await buscar({ numero: 1 })).map((x) => x.id)).not.toContain(nota.id);
      expect((await buscar({ texto: "pérez" })).map((x) => x.id)).toContain(f.id);
    });

    it("aísla por sucursal y por empresa; una factura anulada no se ofrece", async () => {
      const enNorte = await cargar({ numero: 9100 }, m, puntoNorte);
      const ajena = await (async () => {
        const punto = (await nuevoPunto(otra, otra.sucursal)).id;
        const concepto = valor(
          await casos.crearConceptoDeVentaCargada(otra.ctx(), {
            clave: clave(),
            nombre: "Ajeno",
            alicuotaPorDefecto: "21",
          }),
        ).concepto.id;
        return cargar(
          { numero: 9100, lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1000.00" }] },
          otra,
          punto,
        );
      })();
      const anulada = await cargar({ numero: 9101 });
      valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: anulada.id,
          versionEsperada: anulada.version,
          motivo: "Error de carga",
        }),
      );
      const ids = valor(
        await consultas.facturasParaUnaNota(m.ctx(), { sucursalElegida: m.sucursal }),
      ).map((x) => x.id);
      expect(ids).not.toContain(enNorte.id);
      expect(ids).not.toContain(ajena.id);
      expect(ids).not.toContain(anulada.id);
      const deNorte = valor(
        await consultas.facturasParaUnaNota(m.ctx(), { sucursalElegida: norte }),
      ).map((x) => x.id);
      expect(deNorte).toContain(enNorte.id);
    });

    it("valida el filtro: número y texto juntos, número fuera de rango o texto largo se rechazan; el % no es comodín; el tope es 20", async () => {
      const buscar = (entrada: Record<string, unknown>) =>
        consultas.facturasParaUnaNota(m.ctx(), { sucursalElegida: m.sucursal, ...entrada });
      expect(error(await buscar({ numero: 1, texto: "a" }))).toBe("FILTRO_INVALIDO");
      expect(error(await buscar({ numero: 0 }))).toBe("FILTRO_INVALIDO");
      expect(error(await buscar({ numero: 2147483648 }))).toBe("FILTRO_INVALIDO");
      expect(error(await buscar({ texto: "x".repeat(81) }))).toBe("FILTRO_INVALIDO");
      expect(error(await buscar({ texto: "   " }))).toBe("FILTRO_INVALIDO");
      expect(valor(await buscar({ texto: "%" }))).toEqual([]);
      expect(valor(await buscar({})).length).toBeLessThanOrEqual(20);
    });
  });

  describe("tope de consumidor final", () => {
    it("desde $ 10.000.000,00 inclusive hay que identificar; un centavo menos pasa; una entrada mala se rechaza", async () => {
      const tope = async (total: string, fecha = HOY) =>
        valor(await consultas.topeDelComprobante(m.ctx(), { fecha, total })).estado;
      expect(await tope("10000000.00")).toBe("HAY_QUE_IDENTIFICAR");
      expect(await tope("9999999.99")).toBe("PERMITIDO");
      expect(error(await consultas.topeDelComprobante(m.ctx(), { fecha: HOY, total: "1e3" }))).toBe(
        "IMPORTE_INVALIDO",
      );
      expect(
        error(await consultas.topeDelComprobante(m.ctx(), { fecha: "x", total: "1.00" })),
      ).toBe("FECHA_INVALIDA");
    });
  });
});
