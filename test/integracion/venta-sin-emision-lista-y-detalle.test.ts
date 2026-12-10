import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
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
 * La LISTA y el DETALLE de los comprobantes cargados (CVC-3b-1) con una base real y los roles reales. Solo lectura. Cubre: la sucursal ACTIVA (nunca «todas», alcance vacío no ve nada), el aislamiento por empresa y
 * por sucursal (también por id directo), los permisos, los filtros y el orden, la paginación por clave sin saltear ni repetir cuando se carga otro comprobante en el medio, el dinero exacto (la nota de crédito con su
 * signo), los tres tipos nuevos sembrados directo en la base (solo el total), que nunca salen la clave de idempotencia ni la huella y que leer no escribe nada.
 * Previene: mostrar los comprobantes de otra sucursal o de otra empresa, una página que repite o salta filas, un IVA inventado para un tique y una lectura que filtra la clave de idempotencia.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const clave = (): string => randomUUID();
const HOY = hoyDeNegocio();
const HUELLA = "b".repeat(64);

/** Todas las claves de un valor anidado (para comprobar que no sale ninguna que no corresponde). */
function clavesDe(valor: unknown, acumulado: Set<string> = new Set()): Set<string> {
  if (Array.isArray(valor)) {
    for (const v of valor) clavesDe(v, acumulado);
  } else if (typeof valor === "object" && valor !== null && !(valor instanceof Date)) {
    for (const [k, v] of Object.entries(valor)) {
      acumulado.add(k);
      clavesDe(v, acumulado);
    }
  }
  return acumulado;
}

describe.skipIf(base === null)("venta sin emisión: lista y detalle", () => {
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
  let numero = 40000;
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
    norte = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    puntoCentro = await nuevoPunto(m, m.sucursal);
    puntoNorte = await nuevoPunto(m, norte);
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
  async function nuevoPunto(mundo: MundoDeVentaSinEmision, sucursal: string) {
    return valor(
      await casos.altaDePuntoDeVentaExterno(mundo.ctx(), {
        clave: clave(),
        emisorId: mundo.emisor,
        sucursalId: sucursal,
        numero: puntoSiguiente++,
        numerosIniciales: [],
      }),
    ).punto.id;
  }
  /** Un comprobante cargado con los casos de uso reales. Factura A de $ 1.210,00 por omisión. */
  const cargar = async (parcial: Record<string, unknown> = {}, mundo = m) =>
    valor(
      await casos.cargarComprobante(mundo.ctx(), {
        clave: clave(),
        puntoId: puntoCentro,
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
  const lista = (entrada: Record<string, unknown> = {}, mundo = m, c = consultas) =>
    c.listarComprobantesCargados(mundo.ctx(), { sucursalElegida: m.sucursal, ...entrada });
  const conteos = async () =>
    (
      await dueno.query<{ comprobantes: string; auditorias: string }>(
        `select (select count(*) from comprobante_de_venta_cargado where empresa_id = $1)::text as comprobantes,
                (select count(*) from auditoria_empresa where empresa_id = $1)::text as auditorias`,
        [m.empresa],
      )
    ).rows[0];

  describe("la sucursal activa", () => {
    it("con dos sucursales abiertas y sin elegir no hay lista (nunca «todas»); elegida, solo trae la suya", async () => {
      const enCentro = await cargar({ puntoId: puntoCentro });
      const enNorte = await cargar({ puntoId: puntoNorte });
      expect(error(await consultas.listarComprobantesCargados(m.ctx(), {}))).toBe(
        "SUCURSAL_NO_ELEGIDA",
      );
      const centro = valor(await lista({ sucursalElegida: m.sucursal, limite: 100 }));
      expect(centro.sucursal.id).toBe(m.sucursal);
      expect(centro.filas.map((f) => f.id)).toContain(enCentro.id);
      expect(centro.filas.map((f) => f.id)).not.toContain(enNorte.id);
      const delNorte = valor(await lista({ sucursalElegida: norte, limite: 100 }));
      expect(delNorte.filas.map((f) => f.id)).toContain(enNorte.id);
      expect(delNorte.filas.map((f) => f.id)).not.toContain(enCentro.id);
      expect(delNorte.sucursalesParaElegir.map((s) => s.id).sort()).toEqual(
        [m.sucursal, norte].sort(),
      );
    });

    it("una sucursal de otra empresa o inventada no se acepta, y no se reemplaza por otra", async () => {
      expect(error(await lista({ sucursalElegida: otra.sucursal }))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
      expect(error(await lista({ sucursalElegida: randomUUID() }))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
      expect(error(await lista({ sucursalElegida: "no-es-un-id" }))).toBe("IDENTIFICADOR_INVALIDO");
    });

    it("un operador con UNA sucursal asignada ve esa sin elegir; sin asignaciones no ve nada", async () => {
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      const propio = { ...m, ctx: operador };
      const r = valor(await consultas.listarComprobantesCargados(propio.ctx(), { limite: 100 }));
      expect(r.sucursal.id).toBe(m.sucursal);
      expect(r.sucursalesParaElegir.map((s) => s.id)).toEqual([m.sucursal]);
      // Una sucursal que no es de su alcance no se acepta aunque exista.
      expect(
        error(await consultas.listarComprobantesCargados(propio.ctx(), { sucursalElegida: norte })),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      // Sin asignaciones: el alcance queda vacío y no ve nada (ni elige ni se le reemplaza la sucursal).
      await dueno.query("update asignacion_sucursal set activa = false where persona_id = $1", [
        propio.ctx().personaId,
      ]);
      expect(error(await consultas.listarComprobantesCargados(propio.ctx(), {}))).toBe(
        "SUCURSAL_FUERA_DE_ALCANCE",
      );
      expect(
        error(
          await consultas.listarComprobantesCargados(propio.ctx(), { sucursalElegida: m.sucursal }),
        ),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
    });
  });

  describe("permisos y aislamiento", () => {
    it("el módulo en desarrollo o sin activar rechaza la lista y el detalle", async () => {
      const c = await cargar();
      // El módulo se abrió el 09/12/2026 (DEC-CVC-043): el caso «en desarrollo» se prueba con una COPIA del catálogo donde vuelve a estarlo.
      const catalogoCerrado = {
        ...CATALOGO_DE_MODULOS,
        venta_sin_emision: { ...CATALOGO_DE_MODULOS.venta_sin_emision, estado: "en_desarrollo" },
      } as unknown as typeof CATALOGO_DE_MODULOS;
      const enDesarrollo = armarConsultasDeVentaSinEmision(entorno, {
        catalogo: catalogoCerrado,
        permisos: PERMISOS_DE_EMPRESA,
      });
      expect(error(await lista({}, m, enDesarrollo))).toBe("MODULO_EN_DESARROLLO");
      expect(error(await enDesarrollo.detalleDelComprobanteCargado(m.ctx(), c.id))).toBe(
        "MODULO_EN_DESARROLLO",
      );
      const sinActivar = await crearMundoDeVentaSinEmision(entornoBase, dueno, { activados: [] });
      expect(error(await consultas.listarComprobantesCargados(sinActivar.ctx(), {}))).toBe(
        "MODULO_NO_ACTIVO",
      );
    });

    it("el detalle de un comprobante de OTRA empresa o de una sucursal fuera del alcance responde «no existe», igual que un id inventado", async () => {
      const ajeno = await (async () => {
        const punto = await nuevoPunto(otra, otra.sucursal);
        const concepto = valor(
          await casos.crearConceptoDeVentaCargada(otra.ctx(), {
            clave: clave(),
            nombre: "Ajeno",
            alicuotaPorDefecto: "21",
          }),
        ).concepto.id;
        return cargar(
          {
            puntoId: punto,
            lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1000.00" }],
          },
          otra,
        );
      })();
      expect(error(await consultas.detalleDelComprobanteCargado(m.ctx(), ajeno.id))).toBe(
        "COMPROBANTE_NO_ENCONTRADO",
      );
      expect(error(await consultas.detalleDelComprobanteCargado(m.ctx(), randomUUID()))).toBe(
        "COMPROBANTE_NO_ENCONTRADO",
      );
      expect(error(await consultas.detalleDelComprobanteCargado(m.ctx(), "x"))).toBe(
        "IDENTIFICADOR_INVALIDO",
      );
      // Una sucursal fuera del alcance de un operador (la de Norte) tampoco existe para él.
      const enNorte = await cargar({ puntoId: puntoNorte });
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      expect(error(await consultas.detalleDelComprobanteCargado(operador(), enNorte.id))).toBe(
        "COMPROBANTE_NO_ENCONTRADO",
      );
      expect(valor(await consultas.detalleDelComprobanteCargado(m.ctx(), enNorte.id)).id).toBe(
        enNorte.id,
      );
    });

    it("un cursor de otra sucursal o de otra empresa se rechaza: no devuelve filas de nadie", async () => {
      const enNorte = await cargar({ puntoId: puntoNorte });
      expect(error(await lista({ despuesDe: enNorte.id }))).toBe("CURSOR_INVALIDO");
      expect(error(await lista({ despuesDe: randomUUID() }))).toBe("CURSOR_INVALIDO");
    });
  });

  describe("filtros y orden", () => {
    it("ordena por fecha, tipo, letra, punto y número; filtra por estado, punto y fechas", async () => {
      const aparte = await crearMundoDeVentaSinEmision(entornoBase, dueno);
      const punto1 = await nuevoPunto(aparte, aparte.sucursal);
      const punto2 = await nuevoPunto(aparte, aparte.sucursal);
      const conceptoAparte = valor(
        await casos.crearConceptoDeVentaCargada(aparte.ctx(), {
          clave: clave(),
          nombre: "Servicio",
          alicuotaPorDefecto: "21",
        }),
      ).concepto.id;
      const cargarAparte = (parcial: Record<string, unknown>) =>
        cargar(
          {
            puntoId: punto1,
            lineas: [{ conceptoId: conceptoAparte, alicuota: "21", importe: "1000.00" }],
            ...parcial,
          },
          aparte,
        );
      const hoy = HOY;
      const fa1 = await cargarAparte({ fecha: hoy, numero: 2 });
      const fa0 = await cargarAparte({ fecha: hoy, numero: 1 });
      const fb = await cargarAparte({
        fecha: hoy,
        tipo: "FACTURA_B",
        numero: 1,
        receptorDocumento: null,
        total: "1000.00",
      });
      const enPunto2 = await cargarAparte({ fecha: hoy, puntoId: punto2, numero: 1 });
      const nc = await cargarAparte({
        fecha: hoy,
        tipo: "NOTA_CREDITO_A",
        numero: 1,
        facturaAsociadaId: fa0.id,
        lineas: [{ conceptoId: conceptoAparte, alicuota: "21", importe: "500.00" }],
        total: "605.00",
      });
      const nd = await cargarAparte({
        fecha: hoy,
        tipo: "NOTA_DEBITO_A",
        numero: 1,
        facturaAsociadaId: fa0.id,
        lineas: [{ conceptoId: conceptoAparte, alicuota: "21", importe: "100.00" }],
        total: "121.00",
      });
      const anterior = await cargarAparte({ fecha: "2026-01-15", numero: 9 });
      const consulta = (entrada: Record<string, unknown> = {}) =>
        consultas.listarComprobantesCargados(aparte.ctx(), { limite: 100, ...entrada });
      const ids = async (entrada: Record<string, unknown> = {}) =>
        valor(await consulta(entrada)).filas.map((f) => f.id);
      // Fecha, después clase (factura, nota de débito, nota de crédito), después letra (A antes que B), punto y número.
      expect(await ids()).toEqual([anterior.id, fa0.id, fa1.id, enPunto2.id, fb.id, nd.id, nc.id]);
      expect(await ids({ puntoDeVentaExternoId: punto2 })).toEqual([enPunto2.id]);
      expect(await ids({ desde: "2026-02-01" })).not.toContain(anterior.id);
      expect(await ids({ hasta: "2026-01-31" })).toEqual([anterior.id]);
      expect(await ids({ desde: hoy, hasta: hoy })).toHaveLength(6);
      // Anulado y cargado.
      valor(
        await casos.anularComprobante(aparte.ctx(), {
          comprobanteId: fa1.id,
          versionEsperada: fa1.version,
          motivo: "Error de carga",
        }),
      );
      const anulados = valor(await consulta({ estado: "ANULADO" })).filas;
      expect(anulados.map((f) => f.id)).toEqual([fa1.id]);
      expect(anulados[0]?.motivoDeAnulacion).toBe("Error de carga");
      expect(await ids({ estado: "CARGADO" })).not.toContain(fa1.id);
      expect(await ids({ estado: "CARGADO" })).toHaveLength(6);
      // La nota dice sobre qué factura está.
      const filaNc = valor(await consulta()).filas.find((f) => f.id === nc.id);
      expect(filaNc?.sobreLaFactura?.id).toBe(fa0.id);
      expect(filaNc?.sobreLaFactura?.numero).toBe(1);
      // Filtros inválidos se rechazan.
      expect(error(await consulta({ estado: "OTRO" }))).toBe("FILTRO_INVALIDO");
      expect(error(await consulta({ desde: "2026-13-40" }))).toBe("FILTRO_INVALIDO");
      expect(error(await consulta({ desde: "2026-03-01", hasta: "2026-02-01" }))).toBe(
        "FILTRO_INVALIDO",
      );
      expect(error(await consulta({ limite: 0 }))).toBe("LIMITE_INVALIDO");
      expect(error(await consulta({ limite: 101 }))).toBe("LIMITE_INVALIDO");
      expect(error(await consulta({ puntoDeVentaExternoId: "x" }))).toBe("IDENTIFICADOR_INVALIDO");
    });
  });

  describe("paginación", () => {
    it("sin saltear ni repetir filas aunque se cargue otro comprobante en el medio", async () => {
      const aparte = await crearMundoDeVentaSinEmision(entornoBase, dueno);
      const punto = await nuevoPunto(aparte, aparte.sucursal);
      const concepto = valor(
        await casos.crearConceptoDeVentaCargada(aparte.ctx(), {
          clave: clave(),
          nombre: "Paginado",
          alicuotaPorDefecto: "21",
        }),
      ).concepto.id;
      const cargarAparte = (parcial: Record<string, unknown>) =>
        cargar(
          {
            puntoId: punto,
            lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1000.00" }],
            ...parcial,
          },
          aparte,
        );
      const originales: string[] = [];
      for (let n = 1; n <= 7; n++) originales.push((await cargarAparte({ numero: n })).id);
      const pagina = (despuesDe?: string) =>
        consultas.listarComprobantesCargados(aparte.ctx(), { limite: 3, despuesDe });
      const primera = valor(await pagina());
      expect(primera.filas).toHaveLength(3);
      expect(primera.siguiente).toBe(primera.filas[2]?.id);
      // Se cargan dos comprobantes más mientras la persona mira: uno ANTES del último visto y uno DESPUÉS.
      const antes = await cargarAparte({ numero: 99, fecha: "2026-01-02" });
      const despues = await cargarAparte({ numero: 8 });
      const segunda = valor(await pagina(primera.siguiente as string));
      const tercera = valor(await pagina(segunda.siguiente as string));
      const vistos = [...primera.filas, ...segunda.filas, ...tercera.filas].map((f) => f.id);
      expect(new Set(vistos).size).toBe(vistos.length);
      for (const id of originales) expect(vistos).toContain(id);
      expect(vistos).toContain(despues.id);
      expect(vistos).not.toContain(antes.id);
      expect(tercera.siguiente).toBeNull();
      // Las páginas, concatenadas, siguen el orden de la lista completa.
      const completa = valor(
        await consultas.listarComprobantesCargados(aparte.ctx(), { limite: 100 }),
      ).filas.map((f) => f.id);
      expect(completa.filter((id) => vistos.includes(id))).toEqual(vistos);
    });
  });

  describe("orden descendente (el más nuevo primero)", () => {
    it("es el mismo orden total invertido y la paginación no salta ni repite aunque se cargue otro en el medio", async () => {
      const aparte = await crearMundoDeVentaSinEmision(entornoBase, dueno);
      const punto = await nuevoPunto(aparte, aparte.sucursal);
      const concepto = valor(
        await casos.crearConceptoDeVentaCargada(aparte.ctx(), {
          clave: clave(),
          nombre: "Descendente",
          alicuotaPorDefecto: "21",
        }),
      ).concepto.id;
      const cargarAparte = (parcial: Record<string, unknown>) =>
        cargar(
          {
            puntoId: punto,
            lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1000.00" }],
            ...parcial,
          },
          aparte,
        );
      const originales: string[] = [];
      for (let n = 1; n <= 7; n++) originales.push((await cargarAparte({ numero: n })).id);
      const consulta = (entrada: Record<string, unknown>) =>
        consultas.listarComprobantesCargados(aparte.ctx(), entrada);
      const ascendente = valor(await consulta({ limite: 100 })).filas.map((f) => f.id);
      const descendente = valor(await consulta({ limite: 100, orden: "DESCENDENTE" })).filas.map(
        (f) => f.id,
      );
      expect(descendente).toEqual([...ascendente].reverse());
      const primera = valor(await consulta({ limite: 3, orden: "DESCENDENTE" }));
      expect(primera.filas.map((f) => f.id)).toEqual(descendente.slice(0, 3));
      // Se cargan dos más mientras se mira: uno ANTES (más viejo) y uno DESPUÉS del último visto en este sentido.
      const masNuevo = await cargarAparte({ numero: 8 });
      const masViejo = await cargarAparte({ numero: 99, fecha: "2026-01-02" });
      const segunda = valor(
        await consulta({ limite: 3, orden: "DESCENDENTE", despuesDe: primera.siguiente }),
      );
      const tercera = valor(
        await consulta({ limite: 3, orden: "DESCENDENTE", despuesDe: segunda.siguiente }),
      );
      const vistos = [...primera.filas, ...segunda.filas, ...tercera.filas].map((f) => f.id);
      expect(new Set(vistos).size).toBe(vistos.length);
      for (const id of originales) expect(vistos).toContain(id);
      expect(vistos).toContain(masViejo.id);
      expect(vistos).not.toContain(masNuevo.id);
      expect(tercera.siguiente).toBeNull();
      expect(error(await consulta({ orden: "SUBIENDO" }))).toBe("FILTRO_INVALIDO");
    });
  });

  describe("volumen", () => {
    it("con 120 comprobantes la tanda por omisión es de 50: tres páginas, todas distintas y en el orden de la lista", async () => {
      const aparte = await crearMundoDeVentaSinEmision(entornoBase, dueno);
      const punto = await nuevoPunto(aparte, aparte.sucursal);
      const concepto = valor(
        await casos.crearConceptoDeVentaCargada(aparte.ctx(), {
          clave: clave(),
          nombre: "Volumen",
          alicuotaPorDefecto: "21",
        }),
      ).concepto.id;
      for (let n = 1; n <= 120; n++) {
        await cargar(
          {
            puntoId: punto,
            numero: n,
            lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1000.00" }],
          },
          aparte,
        );
      }
      const vistos: string[] = [];
      let despuesDe: string | undefined;
      const tamanos: number[] = [];
      do {
        const pagina = valor(
          await consultas.listarComprobantesCargados(aparte.ctx(), { despuesDe }),
        );
        tamanos.push(pagina.filas.length);
        vistos.push(...pagina.filas.map((f) => f.id));
        despuesDe = pagina.siguiente ?? undefined;
      } while (despuesDe !== undefined);
      expect(tamanos).toEqual([50, 50, 20]);
      expect(new Set(vistos).size).toBe(120);
      const numeros = (
        await dueno.query<{ id: string }>(
          "select id from comprobante_de_venta_cargado where empresa_id = $1 order by numero",
          [aparte.empresa],
        )
      ).rows.map((r) => r.id);
      expect(vistos).toEqual(numeros);
    });
  });

  describe("dinero y tipos", () => {
    it("los importes salen como texto decimal exacto y la nota de crédito, con signo menos", async () => {
      const aparte = await crearMundoDeVentaSinEmision(entornoBase, dueno);
      const punto = await nuevoPunto(aparte, aparte.sucursal);
      const concepto = valor(
        await casos.crearConceptoDeVentaCargada(aparte.ctx(), {
          clave: clave(),
          nombre: "Exacto",
          alicuotaPorDefecto: "21",
        }),
      ).concepto.id;
      const f = await cargar(
        {
          puntoId: punto,
          lineas: [{ conceptoId: concepto, alicuota: "21", importe: "0.10" }],
          total: "0.12",
        },
        aparte,
      );
      const nc = await cargar(
        {
          puntoId: punto,
          tipo: "NOTA_CREDITO_A",
          facturaAsociadaId: f.id,
          lineas: [{ conceptoId: concepto, alicuota: "21", importe: "0.10" }],
          total: "0.12",
        },
        aparte,
      );
      const filas = valor(
        await consultas.listarComprobantesCargados(aparte.ctx(), { limite: 100 }),
      ).filas;
      expect(filas.find((x) => x.id === f.id)?.importe).toBe("0.12");
      expect(filas.find((x) => x.id === nc.id)?.importe).toBe("-0.12");
      const detalle = valor(await consultas.detalleDelComprobanteCargado(aparte.ctx(), f.id));
      expect(detalle.importe).toBe("0.12");
      expect(detalle.netoGravado).toBe("0.10");
      expect(detalle.iva).toBe("0.02");
      expect(detalle.lineas.map((l) => [l.concepto, l.alicuota, l.neto, l.iva])).toEqual([
        ["Exacto", "21", "0.10", "0.02"],
      ]);
      expect(detalle.notas.map((n) => [n.id, n.importe])).toEqual([[nc.id, "-0.12"]]);
    });

    it("los tres tipos nuevos (tique factura A, tique y factura T), sembrados directo, se listan y se detallan con SOLO el total", async () => {
      const aparte = await crearMundoDeVentaSinEmision(entornoBase, dueno);
      const punto = await nuevoPunto(aparte, aparte.sucursal);
      const sembrar = async (clase: string, tipo: string, n: number) => {
        const id = randomUUID();
        // Las líneas y el importe por alícuota se verifican al cerrar la transacción: todo entra junto.
        await dueno.query("begin");
        await dueno.query(
          `insert into comprobante_de_venta_cargado (id, empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, fecha_negocio,
              neto_gravado, no_gravado, exento, iva, total, a_cuenta, estado, origen, clave_idempotencia, huella, registrado_por)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $8, 1000, 0, 0, 210, 1210, true, 'REGISTRADO', 'MANUAL', $9, $10, $11)`,
          [
            id,
            aparte.empresa,
            punto,
            aparte.sucursal,
            clase,
            tipo,
            n,
            HOY,
            clave(),
            HUELLA,
            aparte.persona,
          ],
        );
        await dueno.query(
          `insert into linea_de_venta_cargada (empresa_id, comprobante_id, numero, concepto_id, concepto_nombre, alicuota, neto, iva)
           select $1, $2, 1, id, nombre, '21', 1000, 210 from concepto_de_venta_cargada where empresa_id = $1 limit 1`,
          [aparte.empresa, id],
        );
        await dueno.query(
          `insert into importe_por_alicuota_de_venta_cargada (empresa_id, comprobante_id, alicuota, neto, iva) values ($1, $2, '21', 1000, 210)`,
          [aparte.empresa, id],
        );
        await dueno.query("commit");
        return id;
      };
      await casos.crearConceptoDeVentaCargada(aparte.ctx(), {
        clave: clave(),
        nombre: "Sembrado",
        alicuotaPorDefecto: "21",
      });
      const tiqueA = await sembrar("TIQUE", "TIQUE_FACTURA_A", 1);
      const tique = await sembrar("TIQUE", "TIQUE", 2);
      const facturaT = await sembrar("FACTURA", "FACTURA_T", 3);
      const r = valor(await consultas.listarComprobantesCargados(aparte.ctx(), { limite: 100 }));
      const porId = new Map(r.filas.map((f) => [f.id, f]));
      expect(porId.get(tiqueA)).toMatchObject({
        tipo: "TIQUE_FACTURA_A",
        letra: "A",
        importe: "1210.00",
        tratamiento: "SOLO_TOTAL",
      });
      expect(porId.get(tique)).toMatchObject({
        tipo: "TIQUE",
        letra: null,
        importe: "1210.00",
        tratamiento: "SOLO_TOTAL",
      });
      expect(porId.get(facturaT)).toMatchObject({
        tipo: "FACTURA_T",
        letra: "T",
        importe: "1210.00",
        tratamiento: "SOLO_TOTAL",
      });
      for (const id of [tiqueA, tique, facturaT]) {
        const d = valor(await consultas.detalleDelComprobanteCargado(aparte.ctx(), id));
        expect(d.importe).toBe("1210.00");
        expect(d.tratamiento).toBe("SOLO_TOTAL");
        expect([d.netoGravado, d.noGravado, d.exento, d.iva]).toEqual([null, null, null, null]);
        expect(d.lineas).toEqual([]);
      }
    });

    it("un tipo que no es de venta cargada cierra: ni la lista ni el detalle inventan un tratamiento", async () => {
      const c = await cargar();
      const roto = armarConsultasDeVentaSinEmision(
        crearEntornoDeVentaSinEmision(propia.base, 2, (tx) => ({
          ...tx,
          lecturasDeComprobantes: {
            lista: async (...args) =>
              (await tx.lecturasDeComprobantes.lista(...args))?.map((f) => ({
                ...f,
                tipo: "TIQUE_FACTURA_B",
              })) ?? null,
            detalle: async (...args) => {
              const d = await tx.lecturasDeComprobantes.detalle(...args);
              return d === null ? null : { ...d, tipo: "TIQUE_FACTURA_B" };
            },
          },
        })),
      );
      expect(error(await lista({}, m, roto))).toBe("COMPROBANTE_ILEGIBLE");
      expect(error(await roto.detalleDelComprobanteCargado(m.ctx(), c.id))).toBe(
        "COMPROBANTE_ILEGIBLE",
      );
    });
  });

  describe("el detalle", () => {
    it("trae conceptos, importes, CAE, medio de pago guardado, notas y la historia de una corrección", async () => {
      const f = await cargar({
        cae: "70123456789012",
        caeVencimiento: "2026-12-31",
        referencia: "Reserva 123",
        cobro: { tipo: "MEDIO", medioDePagoId: medioEfectivo },
      });
      const nota = await cargar({
        tipo: "NOTA_CREDITO_A",
        facturaAsociadaId: f.id,
        lineas: [{ conceptoId, alicuota: "21", importe: "100.00" }],
        total: "121.00",
      });
      const d = valor(await consultas.detalleDelComprobanteCargado(m.ctx(), f.id));
      expect(d).toMatchObject({
        id: f.id,
        tipo: "FACTURA_A",
        letra: "A",
        estado: "REGISTRADO",
        importe: "1210.00",
        netoGravado: "1000.00",
        iva: "210.00",
        cae: "70123456789012",
        referencia: "Reserva 123",
        registradoPor: m.persona,
        aCuenta: false,
      });
      expect(d.medioDePago).toMatchObject({ id: medioEfectivo, tipo: "EFECTIVO" });
      expect(d.notas.map((n) => [n.id, n.importe])).toEqual([[nota.id, "-121.00"]]);
      expect(d.reemplazaA).toBeNull();
      // Se anula la nota (la factura con notas vigentes no se corrige) y se corrige la factura.
      valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: nota.id,
          versionEsperada: nota.version,
          motivo: "La nota era de otra factura",
        }),
      );
      const nueva = valor(
        await casos.corregirComprobante(m.ctx(), {
          clave: clave(),
          comprobanteId: f.id,
          versionEsperada: f.version,
          motivo: "Se transcribió mal el importe",
          corregido: {
            puntoId: puntoCentro,
            tipo: "FACTURA_A",
            numero: numero++,
            fecha: HOY,
            receptorDocumento: cuitUnico(),
            lineas: [{ conceptoId, alicuota: "21", importe: "1100.00" }],
            total: "1331.00",
            cobro: { tipo: "A_CUENTA" },
          },
        }),
      ).comprobante;
      const anulada = valor(await consultas.detalleDelComprobanteCargado(m.ctx(), f.id));
      expect(anulada.estado).toBe("ANULADO");
      expect(anulada.motivoDeAnulacion).toBe("Se transcribió mal el importe");
      expect(anulada.anuladoPor).toBe(m.persona);
      expect(anulada.anuladoEn).toBeInstanceOf(Date);
      expect(anulada.reemplazadaPor?.id).toBe(nueva.id);
      const reemplazo = valor(await consultas.detalleDelComprobanteCargado(m.ctx(), nueva.id));
      expect(reemplazo.reemplazaA?.id).toBe(f.id);
      expect(reemplazo.reemplazaA?.numero).toBe(f.numero);
      // La corrección que cuenta la historia del nuevo: por qué, quién y cuándo se anuló el anterior.
      expect(reemplazo.reemplazaA?.motivoDeAnulacion).toBe("Se transcribió mal el importe");
      expect(reemplazo.reemplazaA?.anuladoPor).toBe(m.persona);
      expect(reemplazo.reemplazaA?.anuladoEn).toBeInstanceOf(Date);
    });
  });

  describe("nunca sale lo que no corresponde y leer no escribe", () => {
    it("ni la lista ni el detalle traen la clave de idempotencia ni la huella; leer no cambia nada", async () => {
      const c = await cargar();
      const guardado = (
        await dueno.query<{ clave_idempotencia: string; huella: string }>(
          "select clave_idempotencia, huella from comprobante_de_venta_cargado where id = $1",
          [c.id],
        )
      ).rows[0];
      const antes = await conteos();
      const l = valor(await lista({ limite: 100 }));
      const d = valor(await consultas.detalleDelComprobanteCargado(m.ctx(), c.id));
      expect(await conteos()).toEqual(antes);
      for (const salida of [l, d]) {
        const claves = clavesDe(salida);
        for (const prohibida of [
          "claveDeIdempotencia",
          "clave_idempotencia",
          "huella",
          "clave",
          "creadoPor",
        ]) {
          expect(claves.has(prohibida), prohibida).toBe(false);
        }
      }
      const valores = JSON.stringify([l, d]).split('"');
      expect(valores).not.toContain(guardado?.clave_idempotencia);
      expect(valores).not.toContain(guardado?.huella);
    });
  });
});
