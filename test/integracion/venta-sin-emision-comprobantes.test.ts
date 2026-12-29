import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { ERRORES_DE_VENTA_SIN_EMISION_POR_RESTRICCION } from "../../src/modulos/venta_sin_emision/publico";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico, nombreUnico } from "./unicos";
import {
  armarCasosDeVentaSinEmision,
  confirmarDatosFiscales,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  sumarPersonaDeVentaSinEmision,
  type MundoDeVentaSinEmision,
  type TxDeVentaSinEmisionDePrueba,
} from "./venta-sin-emision-casos-apoyo";

/**
 * Cargar, completar, anular y corregir comprobantes de venta hechos afuera (CVC-2c) con una base real y los roles reales: el guard primero, la validación y el desglose recalculado
 * en centavos, la letra contra la condición del emisor, el tope de consumidor final, las notas contra su factura, la idempotencia (clave y contenido, y por estado), la auditoría y
 * las líneas en la misma transacción, el aislamiento entre empresas, el mapa de restricciones y la concurrencia con DOS actores a la vez.
 * Previene: un comprobante duplicado por un doble clic, un total que no cierra con las líneas, una letra que el emisor no puede emitir, dos notas que juntas superan la factura, una
 * corrección que deja el viejo anulado sin el nuevo y datos de una empresa que se ven o se tocan desde otra.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

type Fila = Record<string, unknown>;
const clave = (): string => randomUUID();
const HOY = hoyDeNegocio();

describe.skipIf(base === null)("venta sin emisión: comprobantes cargados", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let m: MundoDeVentaSinEmision;
  let otra: MundoDeVentaSinEmision;
  let puntoId: string;
  let otroPuntoId: string;
  let puntoDeOtra: string;
  let conceptoId: string;
  let conceptoDeOtra: string;
  let medioId: string;
  let medioDeOtra: string;
  let numeroSiguiente = 1000;
  /** Qué hace el entorno de prueba: nada (normal), fallar la auditoría o decir que no hay tope vigente. */
  const fallos = { auditoria: false, sinTope: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8, (tx): TxDeVentaSinEmisionDePrueba => ({
      ...tx,
      auditoria: {
        registrar: (e) => {
          if (fallos.auditoria) return Promise.reject(new Error("falla de la auditoría"));
          return tx.auditoria.registrar(e);
        },
      },
      controlDelTope: {
        evaluar: (fecha, total) =>
          fallos.sinTope ? Promise.resolve("SIN_TOPE") : tx.controlDelTope.evaluar(fecha, total),
      },
    }));
    casos = armarCasosDeVentaSinEmision(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    otra = await crearMundoDeVentaSinEmision(entornoBase, dueno);
    puntoId = await nuevoPunto(m, 3);
    otroPuntoId = await nuevoPunto(m, 4);
    puntoDeOtra = await nuevoPunto(otra, 3);
    conceptoId = await nuevoConcepto(m, "Alojamiento");
    conceptoDeOtra = await nuevoConcepto(otra, "Alojamiento");
    medioId = await nuevoMedio(m);
    medioDeOtra = await nuevoMedio(otra);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const filas = async <T extends Fila = Fila>(texto: string, parametros: unknown[] = []) =>
    (await dueno.query<T>(texto, parametros)).rows;
  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await filas<{ n: string }>(texto, parametros))[0]?.n);
  const auditorias = (mundo: MundoDeVentaSinEmision, accion: string, entidadId?: string) =>
    contar(
      `select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2
         and ($3::text is null or entidad_id = $3)`,
      [mundo.empresa, accion, entidadId ?? null],
    );
  const valor = <T, E>(r: Resultado<T, E>): T => {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
  const siguiente = (): number => numeroSiguiente++;

  async function nuevoPunto(mundo: MundoDeVentaSinEmision, numero: number): Promise<string> {
    const r = await casos.altaDePuntoDeVentaExterno(mundo.ctx(), {
      clave: clave(),
      emisorId: mundo.emisor,
      sucursalId: mundo.sucursal,
      numero,
      numerosIniciales: [],
    });
    return valor(r).punto.id;
  }
  async function nuevoConcepto(mundo: MundoDeVentaSinEmision, nombre: string): Promise<string> {
    const r = await casos.crearConceptoDeVentaCargada(mundo.ctx(), {
      clave: clave(),
      nombre,
      alicuotaPorDefecto: "21",
    });
    return valor(r).concepto.id;
  }
  async function nuevoMedio(mundo: MundoDeVentaSinEmision): Promise<string> {
    const { rows } = await dueno.query<{ id: string }>(
      "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') returning id",
      [mundo.empresa],
    );
    return rows[0]?.id as string;
  }

  /** Lo que dice el papel de una factura A de $ 1.210,00 (neto $ 1.000,00 + IVA $ 210,00) con un número nuevo; `parcial` pisa lo que se quiera. */
  const factura = (parcial: Record<string, unknown> = {}) => ({
    puntoId,
    tipo: "FACTURA_A",
    numero: siguiente(),
    fecha: HOY,
    receptorDocumento: cuitUnico(),
    receptorNombre: "Servicios del Norte SA",
    lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
    total: "1210.00",
    cobro: { tipo: "MEDIO" as const, medioDePagoId: medioId },
    ...parcial,
  });
  const cargar = (
    parcial: Record<string, unknown> = {},
    mundo: MundoDeVentaSinEmision = m,
    claveDelIntento: string = clave(),
  ) =>
    casos.cargarComprobante(mundo.ctx(), {
      clave: claveDelIntento,
      ...factura(parcial),
    });
  const estadoEnBase = async (id: string) =>
    (
      await filas<{ estado: string; reemplaza_a: string | null; version: number }>(
        "select estado, reemplaza_a, version from comprobante_de_venta_cargado where id = $1",
        [id],
      )
    )[0];

  /** Un comprobante PENDIENTE_DE_COMPLETAR (hoy lo crea el importador de ARCA, CVC-7): lo arma el dueño de la base con solo el total. */
  async function nuevoPendiente(total = "1210.00", tipo = "FACTURA_A"): Promise<string> {
    const { rows } = await dueno.query<{ id: string }>(
      `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, total, estado,
          clave_idempotencia, huella, registrado_por)
       values ($1, $2, $3, 'FACTURA', $4, $5, $6, $7, 'PENDIENTE_DE_COMPLETAR', $8, $9, $10) returning id`,
      [
        m.empresa,
        puntoId,
        m.sucursal,
        tipo,
        siguiente(),
        HOY,
        total,
        clave(),
        "a".repeat(64),
        m.persona,
      ],
    );
    return rows[0]?.id as string;
  }

  describe("cargar", () => {
    it("carga una factura A: recalcula el desglose, guarda las líneas y el importe por alícuota y deja una auditoría; quién y cuándo los pone el sistema", async () => {
      const r = valor(
        await cargar({
          lineas: [
            { conceptoId, alicuota: "21", importe: "800.00" },
            { conceptoId, alicuota: "10.5", importe: "200.00" },
            { conceptoId, alicuota: "EXENTO", importe: "50.00" },
          ],
          total: "1239.00",
        }),
      );
      expect(r.yaExistia).toBe(false);
      const c = r.comprobante;
      expect(c).toMatchObject({
        estado: "REGISTRADO",
        clase: "FACTURA",
        tipo: "FACTURA_A",
        netoGravado: "1000.00",
        noGravado: "0.00",
        exento: "50.00",
        iva: "189.00",
        total: "1239.00",
        aCuenta: false,
        medioDePagoId: medioId,
        registradoPor: m.persona,
        origen: "MANUAL",
      });
      expect(c.fechaDeNegocio).toBe(HOY);
      expect(
        r.lineas.map((l) => `${l.numero}:${l.alicuota}:${l.neto}:${l.iva}:${l.conceptoNombre}`),
      ).toEqual([
        "1:21:800.00:168.00:Alojamiento",
        "2:10.5:200.00:21.00:Alojamiento",
        "3:EXENTO:50.00:0.00:Alojamiento",
      ]);
      expect(r.importes.map((i) => `${i.alicuota}:${i.neto}:${i.iva}`).sort()).toEqual(
        ["10.5:200.00:21.00", "21:800.00:168.00", "EXENTO:50.00:0.00"].sort(),
      );
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_CREADO", c.id)).toBe(1);
      expect(
        await contar("select count(*) as n from linea_de_venta_cargada where comprobante_id = $1", [
          c.id,
        ]),
      ).toBe(3);
    });

    it("cargar un comprobante dos veces con la misma clave deja uno solo con sus líneas y una auditoría y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const intento = clave();
      const pedido = factura();
      const primero = valor(await cargar(pedido, m, intento));
      const segundo = valor(await cargar(pedido, m, intento));
      expect(segundo.yaExistia).toBe(true);
      expect(segundo.comprobante.id).toBe(primero.comprobante.id);
      expect(segundo.lineas).toEqual(primero.lineas);
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1 and clave_idempotencia = $2",
          [m.empresa, intento],
        ),
      ).toBe(1);
      expect(
        await contar("select count(*) as n from linea_de_venta_cargada where comprobante_id = $1", [
          primero.comprobante.id,
        ]),
      ).toBe(1);
      expect(
        await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_CREADO", primero.comprobante.id),
      ).toBe(1);
      expect(error(await cargar({ ...pedido, numero: siguiente() }, m, intento))).toBe(
        "CLAVE_REUTILIZADA",
      );
      expect(
        error(
          await cargar(
            {
              ...pedido,
              lineas: [{ conceptoId, alicuota: "21", importe: "2000.00" }],
              total: "2420.00",
            },
            m,
            intento,
          ),
        ),
      ).toBe("CLAVE_REUTILIZADA");
    });

    it("la factura T se carga a mano: el total trae descontado el IVA devuelto y el reintegro se guarda; no puede pasar el IVA ni cerrar de más", async () => {
      const t = {
        tipo: "FACTURA_T",
        receptorDocumento: "PASAPORTE X123",
        lineas: [{ conceptoId, alicuota: "21", importe: "1210.00" }],
      };
      const intento = clave();
      const pedido = factura({ ...t, total: "1000.00" });
      const primero = valor(await cargar(pedido, m, intento)).comprobante;
      expect(primero).toMatchObject({
        tipo: "FACTURA_T",
        clase: "FACTURA",
        netoGravado: "1000.00",
        iva: "210.00",
        total: "1000.00",
      });
      expect(
        await filas("select reintegro::text as r from comprobante_de_venta_cargado where id = $1", [
          primero.id,
        ]),
      ).toEqual([{ r: "210.00" }]);
      expect(valor(await cargar(pedido, m, intento)).yaExistia).toBe(true);
      expect(error(await cargar({ ...pedido, total: "1100.00" }, m, intento))).toBe(
        "CLAVE_REUTILIZADA",
      );
      expect(error(await cargar({ ...t, total: "999.99" }))).toBe("TOTAL_NO_CUADRA");
      expect(error(await cargar({ ...t, total: "1210.01" }))).toBe("TOTAL_NO_CUADRA");
      // Solo la T puede decir menos que sus líneas.
      expect(error(await cargar({ total: "1000.00" }))).toBe("TOTAL_NO_CUADRA");
    });

    it("el número no se renumera: otro comprobante vigente con el mismo punto, tipo y número es NUMERO_YA_CARGADO; anular el primero libera el número", async () => {
      const numero = siguiente();
      const primero = valor(await cargar({ numero })).comprobante;
      const antes = await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_CREADO");
      expect(error(await cargar({ numero }))).toBe("NUMERO_YA_CARGADO");
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_CREADO")).toBe(antes);
      // El mismo número en otro punto o en otro tipo es otro comprobante.
      valor(await cargar({ numero, puntoId: otroPuntoId }));
      valor(
        await cargar({
          numero,
          tipo: "FACTURA_B",
          lineas: [{ conceptoId, alicuota: "21", importe: "1210.00" }],
        }),
      );
      valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: primero.id,
          versionEsperada: primero.version,
          motivo: "Se cargó mal",
        }),
      );
      expect(valor(await cargar({ numero })).comprobante.numero).toBe(numero);
    });

    it("valida lo que dice el papel antes de tocar la base: tipo, número, fecha, líneas, total, alícuota, notas, receptor, cobro, CAE y período", async () => {
      const cargas = async (parcial: Record<string, unknown>) => error(await cargar(parcial));
      expect(await cargas({ tipo: "RECIBO" })).toBe("TIPO_INVALIDO");
      expect(await cargas({ numero: 0 })).toBe("NUMERO_DE_COMPROBANTE_INVALIDO");
      expect(await cargas({ numero: 100_000_000 })).toBe("NUMERO_DE_COMPROBANTE_INVALIDO");
      expect(await cargas({ numero: 1.5 })).toBe("NUMERO_DE_COMPROBANTE_INVALIDO");
      expect(await cargas({ fecha: "2026-02-30" })).toBe("FECHA_INVALIDA");
      expect(await cargas({ fecha: "ayer" })).toBe("FECHA_INVALIDA");
      expect(await cargas({ fecha: "2999-01-01" })).toBe("FECHA_FUERA_DE_RANGO");
      expect(await cargas({ lineas: [], total: "0.00" })).toBe("SIN_LINEAS");
      expect(await cargas({ lineas: [{ conceptoId, alicuota: "21", importe: "0" }] })).toBe(
        "IMPORTE_INVALIDO",
      );
      expect(await cargas({ lineas: [{ conceptoId, alicuota: "22", importe: "1000.00" }] })).toBe(
        "ALICUOTA_INVALIDA",
      );
      expect(await cargas({ total: "1210.01" })).toBe("TOTAL_NO_CUADRA");
      expect(await cargas({ total: "mil" })).toBe("IMPORTE_INVALIDO");
      expect(await cargas({ puntoId: "no-es-un-id" })).toBe("IDENTIFICADOR_INVALIDO");
      expect(await cargas({ tipo: "NOTA_CREDITO_A" })).toBe("FACTURA_ASOCIADA_REQUERIDA");
      expect(await cargas({ facturaAsociadaId: randomUUID() })).toBe(
        "FACTURA_ASOCIADA_NO_ADMITIDA",
      );
      expect(await cargas({ receptorDocumento: null })).toBe("RECEPTOR_SIN_CUIT");
      expect(await cargas({ receptorDocumento: "20123456781" })).toBe("RECEPTOR_SIN_CUIT");
      expect(await cargas({ receptorNombre: "1234" })).toBe("RECEPTOR_INVALIDO");
      expect(await cargas({ cobro: { tipo: "MEDIO", medioDePagoId: "x" } })).toBe("COBRO_INVALIDO");
      expect(await cargas({ cobro: { tipo: "OTRO" } })).toBe("COBRO_INVALIDO");
      expect(await cargas({ cae: "123" })).toBe("CAE_INVALIDO");
      expect(await cargas({ caeVencimiento: HOY })).toBe("CAE_INVALIDO");
      expect(
        await cargas({ fechaDeServicioDesde: "2026-02-10", fechaDeServicioHasta: "2026-02-01" }),
      ).toBe("PERIODO_DE_SERVICIO_INVALIDO");
      expect(await cargas({ referencia: "\\u0000" })).toBe("REFERENCIA_INVALIDA");
      expect(error(await casos.cargarComprobante(m.ctx(), { clave: "corta", ...factura() }))).toBe(
        "CLAVE_INVALIDA",
      );
    });

    it("con letra B el importe es el total del papel y el sistema deriva neto e IVA (neto + IVA = total); la A exige el CUIT del receptor", async () => {
      const b = (importe: string, parcial: Record<string, unknown> = {}) =>
        cargar({
          tipo: "FACTURA_B",
          receptorDocumento: null,
          lineas: [{ conceptoId, alicuota: "21", importe }],
          total: importe,
          ...parcial,
        });
      // Los dos ejemplos del brief: $ 10.000.000,00 (identificado, porque llega al tope) y $ 9.999.999,99.
      const tope = valor(await b("10000000.00", { receptorDocumento: "DNI 20123456" })).comprobante;
      expect(tope).toMatchObject({
        netoGravado: "8264462.81",
        iva: "1735537.19",
        total: "10000000.00",
      });
      const debajo = valor(await b("9999999.99")).comprobante;
      expect(debajo).toMatchObject({
        netoGravado: "8264462.80",
        iva: "1735537.19",
        total: "9999999.99",
      });
      const sencilla = valor(await b("1210.00")).comprobante;
      expect(sencilla).toMatchObject({ netoGravado: "1000.00", iva: "210.00", total: "1210.00" });
      const lineas = valor(await b("1210.00")).lineas;
      expect(lineas.map((l) => `${l.neto}/${l.iva}`)).toEqual(["1000.00/210.00"]);
    });

    it("con letra C no se discrimina IVA: el IVA es cero y el importe es el neto", async () => {
      const mono = await crearMundoDeVentaSinEmision(entornoBase, dueno, {
        condicionDelEmisor: "MONOTRIBUTO",
      });
      const punto = await nuevoPunto(mono, 9);
      const concepto = await nuevoConcepto(mono, "Servicios");
      const medio = await nuevoMedio(mono);
      const c = valor(
        await casos.cargarComprobante(mono.ctx(), {
          clave: clave(),
          puntoId: punto,
          tipo: "FACTURA_C",
          numero: siguiente(),
          fecha: HOY,
          lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1210.00" }],
          total: "1210.00",
          cobro: { tipo: "MEDIO", medioDePagoId: medio },
        }),
      ).comprobante;
      expect(c).toMatchObject({ netoGravado: "1210.00", iva: "0.00", total: "1210.00" });
    });

    it("el IVA se calcula por alícuota y se reparte entre las líneas sin perder centavos: varias líneas de la misma alícuota y de alícuotas distintas, y la base confirma que cuadra", async () => {
      // A: tres líneas de 0,10 al 5 % → IVA de la alícuota 0,02 (no 0,03), repartido 0,01 / 0,01 / 0,00; más una línea al 21 %.
      const a = valor(
        await cargar({
          lineas: [
            { conceptoId, alicuota: "5", importe: "0.10" },
            { conceptoId, alicuota: "21", importe: "100.00" },
            { conceptoId, alicuota: "5", importe: "0.10" },
            { conceptoId, alicuota: "5", importe: "0.10" },
          ],
          total: "121.32",
        }),
      );
      expect(a.comprobante).toMatchObject({ netoGravado: "100.30", iva: "21.02", total: "121.32" });
      expect(a.lineas.map((l) => l.iva)).toEqual(["0.01", "21.00", "0.01", "0.00"]);
      expect(a.importes.map((i) => `${i.alicuota}:${i.neto}:${i.iva}`).sort()).toEqual([
        "21:100.00:21.00",
        "5:0.30:0.02",
      ]);
      // B: tres líneas de 0,05 al 10,5 % → neto 0,14 e IVA 0,01 en total (no 0,15 de neto); cada línea suma su importe.
      const b = valor(
        await cargar({
          tipo: "FACTURA_B",
          receptorDocumento: null,
          lineas: [
            { conceptoId, alicuota: "10.5", importe: "0.05" },
            { conceptoId, alicuota: "10.5", importe: "0.05" },
            { conceptoId, alicuota: "10.5", importe: "0.05" },
            { conceptoId, alicuota: "21", importe: "121.00" },
          ],
          total: "121.15",
        }),
      );
      expect(b.comprobante).toMatchObject({ netoGravado: "100.14", iva: "21.01", total: "121.15" });
      expect(b.lineas.map((l) => l.neto)).toEqual(["0.05", "0.05", "0.04", "100.00"]);
      expect(b.lineas.map((l) => l.iva)).toEqual(["0.00", "0.00", "0.01", "21.00"]);
    });

    it("la A exige el CUIT del receptor y la B puede llevar otro documento", async () => {
      const sinCuitLetraB = valor(
        await cargar({
          tipo: "FACTURA_B",
          receptorDocumento: "DNI 20123456",
          lineas: [{ conceptoId, alicuota: "21", importe: "500.00" }],
          total: "500.00",
        }),
      ).comprobante;
      expect(sinCuitLetraB.receptorDocumento).toBe("DNI 20123456");
      const cuit = cuitUnico();
      const conGuiones = `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}`;
      expect(
        valor(await cargar({ receptorDocumento: conGuiones })).comprobante.receptorDocumento,
      ).toBe(cuit);
    });

    it("la fecha de negocio es la de Argentina en que se cargó y la fecha del comprobante la dice el papel (sin tope hacia atrás)", async () => {
      const vieja = valor(await cargar({ fecha: "2024-03-15" })).comprobante;
      expect(vieja.fechaDelComprobante).toBe("2024-03-15");
      expect(vieja.fechaDeNegocio).toBe(HOY);
    });

    it("el cliente registrado y los datos opcionales (CAE, servicio, vencimiento, referencia) se guardan tal como dice el papel", async () => {
      const { rows } = await dueno.query<{ id: string }>(
        `insert into parte (empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
         values ($1, gen_random_uuid(), 'JURIDICA', $2, 'CUIT', $3, $4) returning id`,
        [m.empresa, nombreUnico("Cliente"), cuitUnico(), m.persona],
      );
      const clienteId = rows[0]?.id as string;
      const c = valor(
        await cargar({
          clienteId,
          cae: "70123456789012",
          caeVencimiento: "2027-01-10",
          fechaDeServicioDesde: "2026-02-01",
          fechaDeServicioHasta: "2026-02-05",
          fechaDeVencimientoDePago: "2026-03-01",
          referencia: "Reserva 4455",
        }),
      ).comprobante;
      expect(c).toMatchObject({
        clienteId,
        cae: "70123456789012",
        caeVencimiento: "2027-01-10",
        fechaDeServicioDesde: "2026-02-01",
        fechaDeServicioHasta: "2026-02-05",
        fechaDeVencimientoDePago: "2026-03-01",
        referencia: "Reserva 4455",
      });
      expect(error(await cargar({ clienteId: randomUUID() }))).toBe("CLIENTE_NO_ENCONTRADO");
    });

    it("a cuenta («Pendiente de cobro») no lleva medio; un medio de otra empresa o inexistente es MEDIO_DE_PAGO_NO_VALIDO", async () => {
      const aCuenta = valor(await cargar({ cobro: { tipo: "A_CUENTA" } })).comprobante;
      expect(aCuenta).toMatchObject({ aCuenta: true, medioDePagoId: null, estado: "REGISTRADO" });
      expect(error(await cargar({ cobro: { tipo: "MEDIO", medioDePagoId: medioDeOtra } }))).toBe(
        "MEDIO_DE_PAGO_NO_VALIDO",
      );
      expect(error(await cargar({ cobro: { tipo: "MEDIO", medioDePagoId: randomUUID() } }))).toBe(
        "MEDIO_DE_PAGO_NO_VALIDO",
      );
    });

    it("no crea ni mueve ningún cobro ni movimiento de caja", async () => {
      const antes = await contar(
        "select count(*) as n from movimiento_caja where empresa_id = $1",
        [m.empresa],
      );
      valor(await cargar());
      expect(
        await contar("select count(*) as n from movimiento_caja where empresa_id = $1", [
          m.empresa,
        ]),
      ).toBe(antes);
    });

    it("un concepto de otra empresa es CONCEPTO_NO_ENCONTRADO; uno desactivado, CONCEPTO_INACTIVO; un punto ajeno o desactivado, PUNTO_NO_ENCONTRADO y PUNTO_INACTIVO", async () => {
      expect(
        error(
          await cargar({
            lineas: [{ conceptoId: conceptoDeOtra, alicuota: "21", importe: "1000.00" }],
          }),
        ),
      ).toBe("CONCEPTO_NO_ENCONTRADO");
      const inactivo = valor(
        await casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre: nombreUnico("Viejo"),
          alicuotaPorDefecto: "21",
        }),
      ).concepto;
      valor(
        await casos.desactivarConceptoDeVentaCargada(m.ctx(), {
          conceptoId: inactivo.id,
          versionEsperada: inactivo.version,
        }),
      );
      expect(
        error(
          await cargar({
            lineas: [{ conceptoId: inactivo.id, alicuota: "21", importe: "1000.00" }],
          }),
        ),
      ).toBe("CONCEPTO_INACTIVO");
      expect(error(await cargar({ puntoId: puntoDeOtra }))).toBe("PUNTO_NO_ENCONTRADO");
      const punto = valor(
        await casos.altaDePuntoDeVentaExterno(m.ctx(), {
          clave: clave(),
          emisorId: m.emisor,
          sucursalId: m.sucursal,
          numero: 55,
          numerosIniciales: [],
        }),
      ).punto;
      valor(
        await casos.desactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: punto.id,
          versionEsperada: punto.version,
        }),
      );
      expect(error(await cargar({ puntoId: punto.id }))).toBe("PUNTO_INACTIVO");
    });

    it("sin permiso (operador) o sin el módulo activado se rechaza antes de tocar la base; el operador sí puede cargar", async () => {
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      const antes = await contar(
        "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1",
        [m.empresa],
      );
      const r = await casos.cargarComprobante(operador(), {
        clave: clave(),
        ...factura(),
      });
      expect(r.ok).toBe(true);
      const sinModulo = await crearMundoDeVentaSinEmision(entornoBase, dueno, {
        plan: ["caja"],
        activados: ["caja"],
      });
      expect(error(await cargar({}, sinModulo))).not.toBeNull();
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1",
          [sinModulo.empresa],
        ),
      ).toBe(0);
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1",
          [m.empresa],
        ),
      ).toBe(antes + 1);
    });

    it("una sucursal fuera del alcance de quien actúa es SUCURSAL_FUERA_DE_ALCANCE y no escribe", async () => {
      const otraSucursal = (
        await dueno.query<{ id: string }>(
          "insert into sucursal (empresa_id, nombre) values ($1, 'Norte') returning id",
          [m.empresa],
        )
      ).rows[0]?.id as string;
      const acotado = armarCasosDeVentaSinEmision(
        crearEntornoDeVentaSinEmision(propia.base, 2, (tx) => ({
          ...tx,
          autorizacion: {
            ...tx.autorizacion,
            sucursalesDelActor: () => Promise.resolve([sucursalId(otraSucursal)]),
          },
        })),
      );
      const antes = await contar(
        "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1",
        [m.empresa],
      );
      expect(
        error(await acotado.cargarComprobante(m.ctx(), { clave: clave(), ...factura() })),
      ).toBe("SUCURSAL_FUERA_DE_ALCANCE");
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1",
          [m.empresa],
        ),
      ).toBe(antes);
    });

    it("si la auditoría falla, ni la cabecera ni las líneas ni los importes quedan: o entra todo o no entra nada", async () => {
      const intento = clave();
      const pedido = factura();
      fallos.auditoria = true;
      try {
        await expect(cargar(pedido, m, intento)).rejects.toThrow();
      } finally {
        fallos.auditoria = false;
      }
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1 and clave_idempotencia = $2",
          [m.empresa, intento],
        ),
      ).toBe(0);
      expect(
        await contar(
          "select count(*) as n from linea_de_venta_cargada where empresa_id = $1 and comprobante_id not in (select id from comprobante_de_venta_cargado)",
          [m.empresa],
        ),
      ).toBe(0);
      expect(valor(await cargar(pedido, m, intento)).yaExistia).toBe(false);
    });
  });

  describe("letra del emisor y tope de consumidor final", () => {
    it("un emisor responsable inscripto puede emitir A y B pero no C; uno monotributista solo C", async () => {
      expect(
        error(
          await cargar({
            tipo: "FACTURA_C",
            receptorDocumento: null,
            lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
            total: "1000.00",
          }),
        ),
      ).toBe("LETRA_NO_PERMITIDA");
      const mono = await crearMundoDeVentaSinEmision(entornoBase, dueno, {
        condicionDelEmisor: "MONOTRIBUTO",
      });
      const punto = await nuevoPunto(mono, 7);
      const concepto = await nuevoConcepto(mono, "Servicios");
      const medio = await nuevoMedio(mono);
      const pedidoMono = (tipo: string, neto: string) => ({
        clave: clave(),
        puntoId: punto,
        tipo,
        numero: siguiente(),
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId: concepto, alicuota: "0", importe: neto }],
        total: neto,
        cobro: { tipo: "MEDIO" as const, medioDePagoId: medio },
      });
      expect(
        valor(await casos.cargarComprobante(mono.ctx(), pedidoMono("FACTURA_C", "500.00")))
          .comprobante.tipo,
      ).toBe("FACTURA_C");
      expect(
        error(await casos.cargarComprobante(mono.ctx(), pedidoMono("FACTURA_A", "500.00"))),
      ).toBe("LETRA_NO_PERMITIDA");
      expect(
        error(await casos.cargarComprobante(mono.ctx(), pedidoMono("FACTURA_B", "500.00"))),
      ).toBe("LETRA_NO_PERMITIDA");
    });

    it("sin datos fiscales confirmados a la fecha del comprobante (o ninguno) la letra no se puede verificar y se rechaza; una versión nueva solo rige desde su vigencia", async () => {
      const sin = await crearMundoDeVentaSinEmision(entornoBase, dueno, {
        condicionDelEmisor: null,
      });
      const punto = await nuevoPunto(sin, 5);
      const concepto = await nuevoConcepto(sin, "Servicios");
      const medio = await nuevoMedio(sin);
      const pedido = (fecha: string) => ({
        clave: clave(),
        puntoId: punto,
        tipo: "FACTURA_A",
        numero: siguiente(),
        fecha,
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId: concepto, alicuota: "21", importe: "100.00" }],
        total: "121.00",
        cobro: { tipo: "MEDIO" as const, medioDePagoId: medio },
      });
      expect(error(await casos.cargarComprobante(sin.ctx(), pedido(HOY)))).toBe(
        "LETRA_NO_VERIFICABLE",
      );
      // Monotributo desde 2026-01-01 y responsable inscripto desde 2026-03-01: cada fecha ve la condición que regía ese día.
      const emisor = sin.emisor;
      await confirmarDatosFiscales(
        dueno,
        sin.empresa,
        emisor,
        sin.persona,
        1,
        "MONOTRIBUTO",
        "2026-01-01T03:00:00Z",
      );
      await confirmarDatosFiscales(
        dueno,
        sin.empresa,
        emisor,
        sin.persona,
        2,
        "RESPONSABLE_INSCRIPTO",
        "2026-03-01T03:00:00Z",
      );
      expect(error(await casos.cargarComprobante(sin.ctx(), pedido("2026-02-28")))).toBe(
        "LETRA_NO_PERMITIDA",
      );
      expect(
        valor(await casos.cargarComprobante(sin.ctx(), pedido("2026-03-01"))).comprobante.tipo,
      ).toBe("FACTURA_A");
      expect(error(await casos.cargarComprobante(sin.ctx(), pedido("2025-12-31")))).toBe(
        "LETRA_NO_VERIFICABLE",
      );
    });

    it("una factura sin identificar desde $ 10.000.000,00 inclusive se rechaza; un centavo menos pasa; con cliente o documento nunca se mide", async () => {
      const b = (neto: string, parcial: Record<string, unknown> = {}) =>
        cargar({
          tipo: "FACTURA_B",
          receptorDocumento: null,
          receptorNombre: null,
          lineas: [{ conceptoId, alicuota: "21", importe: neto }],
          total: neto,
          ...parcial,
        });
      expect(error(await b("10000000.00"))).toBe("CONSUMIDOR_FINAL_SOBRE_EL_TOPE");
      expect(error(await b("10000000.01"))).toBe("CONSUMIDOR_FINAL_SOBRE_EL_TOPE");
      expect(valor(await b("9999999.99")).comprobante.total).toBe("9999999.99");
      expect(
        valor(await b("10000000.00", { receptorDocumento: "DNI 20123456" })).comprobante.total,
      ).toBe("10000000.00");
      const { rows } = await dueno.query<{ id: string }>(
        `insert into parte (empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
         values ($1, gen_random_uuid(), 'HUMANA', $2, 'DNI', '20123456', $3) returning id`,
        [m.empresa, nombreUnico("Persona"), m.persona],
      );
      expect(valor(await b("20000000.00", { clienteId: rows[0]?.id })).comprobante.total).toBe(
        "20000000.00",
      );
    });

    it("sin versión del tope vigente a la fecha del comprobante falla cerrado: TOPE_NO_DISPONIBLE", async () => {
      fallos.sinTope = true;
      try {
        expect(
          error(
            await cargar({
              tipo: "FACTURA_B",
              receptorDocumento: null,
              lineas: [{ conceptoId, alicuota: "21", importe: "100.00" }],
              total: "100.00",
            }),
          ),
        ).toBe("TOPE_NO_DISPONIBLE");
        // Con el receptor identificado no se consulta el tope.
        expect(valor(await cargar({})).comprobante.estado).toBe("REGISTRADO");
      } finally {
        fallos.sinTope = false;
      }
    });

    it("la nota de crédito y la de débito no se miden contra el tope (heredan el receptor de su factura)", async () => {
      const f = valor(
        await cargar({
          tipo: "FACTURA_B",
          receptorDocumento: "DNI 20123456",
          lineas: [{ conceptoId, alicuota: "21", importe: "12000000.00" }],
          total: "12000000.00",
        }),
      ).comprobante;
      const nc = await cargar({
        tipo: "NOTA_CREDITO_B",
        receptorDocumento: null,
        facturaAsociadaId: f.id,
        lineas: [{ conceptoId, alicuota: "21", importe: "11000000.00" }],
        total: "11000000.00",
      });
      expect(nc.ok).toBe(true);
      expect(
        await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_CREADO", valor(nc).comprobante.id),
      ).toBe(1);
    });
  });

  describe("notas", () => {
    it("la nota de crédito va contra su factura: misma letra y punto, fecha no anterior, y no acredita más que el saldo", async () => {
      const f = valor(await cargar({ fecha: "2026-02-10" })).comprobante;
      const nota = (parcial: Record<string, unknown>) =>
        cargar({
          tipo: "NOTA_CREDITO_A",
          facturaAsociadaId: f.id,
          fecha: "2026-02-11",
          lineas: [{ conceptoId, alicuota: "21", importe: "500.00" }],
          total: "605.00",
          ...parcial,
        });
      expect(error(await nota({ fecha: "2026-02-09" }))).toBe("NOTA_NO_CORRESPONDE_A_SU_FACTURA");
      expect(error(await nota({ puntoId: otroPuntoId }))).toBe("NOTA_NO_CORRESPONDE_A_SU_FACTURA");
      expect(
        error(
          await nota({
            tipo: "NOTA_CREDITO_B",
            lineas: [{ conceptoId, alicuota: "21", importe: "605.00" }],
          }),
        ),
      ).toBe("NOTA_NO_CORRESPONDE_A_SU_FACTURA");
      expect(error(await nota({ facturaAsociadaId: randomUUID() }))).toBe(
        "NOTA_NO_CORRESPONDE_A_SU_FACTURA",
      );
      expect(valor(await nota({})).comprobante.clase).toBe("NOTA_DE_CREDITO");
      expect(
        error(
          await nota({
            lineas: [{ conceptoId, alicuota: "21", importe: "600.00" }],
            total: "726.00",
          }),
        ),
      ).toBe("NOTA_DE_CREDITO_SUPERA_EL_SALDO");
      // Justo el saldo que queda (1.210,00 − 605,00 = 605,00) sí entra.
      expect(valor(await nota({})).comprobante.total).toBe("605.00");
      expect(
        error(
          await nota({ lineas: [{ conceptoId, alicuota: "21", importe: "0.01" }], total: "0.01" }),
        ),
      ).toBe("NOTA_DE_CREDITO_SUPERA_EL_SALDO");
    });

    it("la nota de débito sobre una factura se admite (con o sin factura asociada) y no consume saldo", async () => {
      const f = valor(await cargar({})).comprobante;
      const nd = valor(
        await cargar({ tipo: "NOTA_DEBITO_A", facturaAsociadaId: f.id }),
      ).comprobante;
      expect(nd).toMatchObject({ clase: "NOTA_DE_DEBITO", facturaAsociadaId: f.id });
      expect(
        valor(await cargar({ tipo: "NOTA_DEBITO_A" })).comprobante.facturaAsociadaId,
      ).toBeNull();
      expect(
        valor(await cargar({ tipo: "NOTA_CREDITO_A", facturaAsociadaId: f.id })).comprobante.total,
      ).toBe("1210.00");
    });

    it("dos notas de crédito a la vez que juntas superan la factura: una entra y la otra es NOTA_DE_CREDITO_SUPERA_EL_SALDO", async () => {
      const f = valor(await cargar({})).comprobante;
      const nota = () =>
        cargar({
          tipo: "NOTA_CREDITO_A",
          facturaAsociadaId: f.id,
          lineas: [{ conceptoId, alicuota: "21", importe: "700.00" }],
          total: "847.00",
        });
      const [a, b] = await Promise.all([nota(), nota()]);
      expect([a, b].filter((r) => r.ok)).toHaveLength(1);
      expect([a, b].map(error).filter((e) => e !== null)).toEqual([
        "NOTA_DE_CREDITO_SUPERA_EL_SALDO",
      ]);
    });
  });

  describe("anular", () => {
    it("anular un comprobante dos veces: la segunda devuelve yaEstaba y no escribe ni audita; la base fija quién y cuándo", async () => {
      const c = valor(await cargar({})).comprobante;
      const primero = valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: c.id,
          versionEsperada: c.version,
          motivo: "Duplicada",
        }),
      );
      expect(primero.yaEstaba).toBe(false);
      expect(primero.comprobante).toMatchObject({
        estado: "ANULADO",
        anuladoPor: m.persona,
        motivoDeAnulacion: "Duplicada",
      });
      expect(primero.comprobante.anuladoEn).not.toBeNull();
      const segundo = valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: c.id,
          versionEsperada: c.version,
          motivo: "Duplicada",
        }),
      );
      expect(segundo.yaEstaba).toBe(true);
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_ANULADO", c.id)).toBe(1);
      // Nada se borra: la fila y sus líneas siguen.
      expect(
        await contar("select count(*) as n from linea_de_venta_cargada where comprobante_id = $1", [
          c.id,
        ]),
      ).toBe(1);
    });

    it("exige motivo; una versión vieja es VERSION_DESACTUALIZADA; uno de otra empresa es COMPROBANTE_NO_ENCONTRADO", async () => {
      const c = valor(await cargar({})).comprobante;
      expect(
        error(
          await casos.anularComprobante(m.ctx(), {
            comprobanteId: c.id,
            versionEsperada: c.version,
            motivo: "",
          }),
        ),
      ).toBe("MOTIVO_INVALIDO");
      expect(
        error(
          await casos.anularComprobante(m.ctx(), {
            comprobanteId: c.id,
            versionEsperada: c.version,
            motivo: "x\\ny",
          }),
        ),
      ).toBe("MOTIVO_INVALIDO");
      expect(
        error(
          await casos.anularComprobante(m.ctx(), {
            comprobanteId: c.id,
            versionEsperada: c.version + 4,
            motivo: "Error",
          }),
        ),
      ).toBe("VERSION_DESACTUALIZADA");
      expect(
        error(
          await casos.anularComprobante(otra.ctx(), {
            comprobanteId: c.id,
            versionEsperada: c.version,
            motivo: "Error",
          }),
        ),
      ).toBe("COMPROBANTE_NO_ENCONTRADO");
      expect((await estadoEnBase(c.id))?.estado).toBe("REGISTRADO");
    });

    it("una factura con notas vigentes no se anula (primero las notas); anuladas las notas, sí", async () => {
      const f = valor(await cargar({})).comprobante;
      const nc = valor(
        await cargar({
          tipo: "NOTA_CREDITO_A",
          facturaAsociadaId: f.id,
          lineas: [{ conceptoId, alicuota: "21", importe: "100.00" }],
          total: "121.00",
        }),
      ).comprobante;
      expect(
        error(
          await casos.anularComprobante(m.ctx(), {
            comprobanteId: f.id,
            versionEsperada: f.version,
            motivo: "Error",
          }),
        ),
      ).toBe("FACTURA_CON_NOTAS_VIGENTES");
      valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: nc.id,
          versionEsperada: nc.version,
          motivo: "Error",
        }),
      );
      expect(
        valor(
          await casos.anularComprobante(m.ctx(), {
            comprobanteId: f.id,
            versionEsperada: f.version,
            motivo: "Error",
          }),
        ).comprobante.estado,
      ).toBe("ANULADO");
    });

    it("el operador no puede anular (solo gerente y administrador) y no cambia nada", async () => {
      const c = valor(await cargar({})).comprobante;
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      expect(
        error(
          await casos.anularComprobante(operador(), {
            comprobanteId: c.id,
            versionEsperada: c.version,
            motivo: "Error",
          }),
        ),
      ).toBe("SIN_PERMISO");
      expect((await estadoEnBase(c.id))?.estado).toBe("REGISTRADO");
    });

    it("también se anula un pendiente (0156): queda con quién, cuándo y motivo, conserva el total, anular dos veces es yaEstaba y completar un anulado se rechaza", async () => {
      const id = await nuevoPendiente();
      const primero = valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: id,
          versionEsperada: 1,
          motivo: "No es nuestro",
        }),
      );
      expect(primero.yaEstaba).toBe(false);
      expect(primero.comprobante).toMatchObject({
        estado: "ANULADO",
        netoGravado: null,
        total: "1210.00",
        anuladoPor: m.persona,
        motivoDeAnulacion: "No es nuestro",
      });
      expect(primero.comprobante.anuladoEn).not.toBeNull();
      const segundo = valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: id,
          versionEsperada: 1,
          motivo: "No es nuestro",
        }),
      );
      expect(segundo.yaEstaba).toBe(true);
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_ANULADO", id)).toBe(1);
      expect(
        error(
          await casos.completarComprobante(m.ctx(), {
            comprobanteId: id,
            versionEsperada: 2,
            lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
            cobro: { tipo: "A_CUENTA" },
          }),
        ),
      ).toBe("COMPROBANTE_ANULADO");
    });

    it("anular a la vez desde dos pestañas deja una sola anulación y una auditoría", async () => {
      const c = valor(await cargar({})).comprobante;
      const pedido = { comprobanteId: c.id, versionEsperada: c.version, motivo: "Duplicada" };
      const [a, b] = await Promise.all([
        casos.anularComprobante(m.ctx(), pedido),
        casos.anularComprobante(m.ctx(), pedido),
      ]);
      expect([a, b].every((r) => r.ok)).toBe(true);
      expect([a, b].filter((r) => r.ok && r.valor.yaEstaba)).toHaveLength(1);
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_ANULADO", c.id)).toBe(1);
    });

    it("anular una factura a la vez que entra una nota nunca deja una factura anulada con una nota vigente", async () => {
      for (let ronda = 0; ronda < 5; ronda++) {
        const f = valor(await cargar({})).comprobante;
        const [anulacion, nota] = await Promise.all([
          casos.anularComprobante(m.ctx(), {
            comprobanteId: f.id,
            versionEsperada: f.version,
            motivo: "Error",
          }),
          cargar({
            tipo: "NOTA_CREDITO_A",
            facturaAsociadaId: f.id,
            lineas: [{ conceptoId, alicuota: "21", importe: "100.00" }],
            total: "121.00",
          }),
        ]);
        const vigentes = await contar(
          "select count(*) as n from comprobante_de_venta_cargado where factura_asociada_id = $1 and estado <> 'ANULADO'",
          [f.id],
        );
        const estado = (await estadoEnBase(f.id))?.estado;
        expect(
          estado === "ANULADO" && vigentes > 0,
          `ronda ${String(ronda)}: ${JSON.stringify([anulacion.ok, nota.ok])}`,
        ).toBe(false);
        expect([anulacion.ok, nota.ok].filter(Boolean).length).toBeGreaterThanOrEqual(1);
      }
    });
  });

  describe("corregir", () => {
    const corregir = (
      anterior: { id: string; version: number },
      corregido: Record<string, unknown>,
      mundo: MundoDeVentaSinEmision = m,
      claveDelIntento: string = clave(),
    ) =>
      casos.corregirComprobante(mundo.ctx(), {
        clave: claveDelIntento,
        comprobanteId: anterior.id,
        versionEsperada: anterior.version,
        motivo: "Se transcribió mal el importe",
        corregido: factura(corregido),
      });

    it("anula el erróneo y crea el correcto con reemplaza_a en una sola transacción; el número anulado queda libre (puede ser el mismo)", async () => {
      const numero = siguiente();
      const mal = valor(await cargar({ numero })).comprobante;
      const r = valor(
        await corregir(mal, {
          numero,
          lineas: [{ conceptoId, alicuota: "21", importe: "1100.00" }],
          total: "1331.00",
        }),
      );
      expect(r.yaExistia).toBe(false);
      expect(r.comprobante).toMatchObject({
        estado: "REGISTRADO",
        numero,
        reemplazaA: mal.id,
        total: "1331.00",
      });
      const anterior = await estadoEnBase(mal.id);
      expect(anterior?.estado).toBe("ANULADO");
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_ANULADO", mal.id)).toBe(1);
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_CREADO", r.comprobante.id)).toBe(1);
      const [anulado] = await filas<{ motivo_de_anulacion: string }>(
        "select motivo_de_anulacion from comprobante_de_venta_cargado where id = $1",
        [mal.id],
      );
      expect(anulado?.motivo_de_anulacion).toBe("Se transcribió mal el importe");
    });

    it("corregir dos veces con la misma clave deja una sola corrección y devuelve yaExistia; con otro contenido, CLAVE_REUTILIZADA", async () => {
      const mal = valor(await cargar({})).comprobante;
      const intento = clave();
      const correccion = {
        numero: siguiente(),
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId, alicuota: "21", importe: "1100.00" }],
        total: "1331.00",
      };
      const primero = valor(await corregir(mal, correccion, m, intento));
      const segundo = valor(await corregir(mal, correccion, m, intento));
      expect(segundo.yaExistia).toBe(true);
      expect(segundo.comprobante.id).toBe(primero.comprobante.id);
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where reemplaza_a = $1",
          [mal.id],
        ),
      ).toBe(1);
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_ANULADO", mal.id)).toBe(1);
      expect(error(await corregir(mal, { ...correccion, numero: siguiente() }, m, intento))).toBe(
        "CLAVE_REUTILIZADA",
      );
    });

    it("solo se corrige un comprobante vigente: uno ya anulado es COMPROBANTE_ANULADO; una versión vieja, VERSION_DESACTUALIZADA; uno ajeno, COMPROBANTE_NO_ENCONTRADO", async () => {
      const c = valor(await cargar({})).comprobante;
      expect(error(await corregir({ id: c.id, version: c.version + 2 }, {}))).toBe(
        "VERSION_DESACTUALIZADA",
      );
      expect(error(await corregir(c, {}, otra))).toBe("COMPROBANTE_NO_ENCONTRADO");
      valor(await corregir(c, {}));
      expect(error(await corregir(c, {}))).toBe("COMPROBANTE_ANULADO");
    });

    it("si el comprobante nuevo no entra (número ya cargado), el anterior NO queda anulado: o quedan los dos cambios o ninguno", async () => {
      const ocupado = siguiente();
      valor(await cargar({ numero: ocupado }));
      const c = valor(await cargar({})).comprobante;
      const antes = await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_ANULADO");
      expect(error(await corregir(c, { numero: ocupado }))).toBe("NUMERO_YA_CARGADO");
      expect((await estadoEnBase(c.id))?.estado).toBe("REGISTRADO");
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_ANULADO")).toBe(antes);
      expect(
        error(
          await corregir(c, {
            tipo: "FACTURA_C",
            lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
            total: "1000.00",
            receptorDocumento: null,
          }),
        ),
      ).toBe("LETRA_NO_PERMITIDA");
      expect((await estadoEnBase(c.id))?.estado).toBe("REGISTRADO");
    });

    it("si la auditoría falla, no queda anulado el anterior ni creado el nuevo", async () => {
      const c = valor(await cargar({})).comprobante;
      fallos.auditoria = true;
      try {
        await expect(corregir(c, { numero: siguiente() })).rejects.toThrow();
      } finally {
        fallos.auditoria = false;
      }
      expect((await estadoEnBase(c.id))?.estado).toBe("REGISTRADO");
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where reemplaza_a = $1",
          [c.id],
        ),
      ).toBe(0);
    });

    it("una factura con notas vigentes no se corrige hasta anular las notas; una nota de crédito corregida conserva su factura y libera su saldo", async () => {
      const f = valor(await cargar({})).comprobante;
      const nc = valor(
        await cargar({
          tipo: "NOTA_CREDITO_A",
          facturaAsociadaId: f.id,
          lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
          total: "1210.00",
        }),
      ).comprobante;
      expect(error(await corregir(f, {}))).toBe("FACTURA_CON_NOTAS_VIGENTES");
      expect((await estadoEnBase(f.id))?.estado).toBe("REGISTRADO");
      // La nota se corrige por otra del mismo importe: el saldo de la factura vuelve a estar disponible mientras se anula la vieja.
      const nueva = valor(
        await corregir(nc, {
          tipo: "NOTA_CREDITO_A",
          facturaAsociadaId: f.id,
          lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
          total: "1210.00",
        }),
      ).comprobante;
      expect(nueva).toMatchObject({ reemplazaA: nc.id, facturaAsociadaId: f.id });
    });

    it("dos correcciones a la vez del mismo comprobante (claves distintas): una gana y la otra ve el comprobante ya anulado", async () => {
      const c = valor(await cargar({})).comprobante;
      const [a, b] = await Promise.all([
        corregir(c, { numero: siguiente() }),
        corregir(c, { numero: siguiente() }),
      ]);
      expect([a, b].filter((r) => r.ok)).toHaveLength(1);
      expect([a, b].map(error).filter((e) => e !== null)).toEqual(["COMPROBANTE_ANULADO"]);
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where reemplaza_a = $1",
          [c.id],
        ),
      ).toBe(1);
    });

    it("el mismo pedido de corrección a la vez con la misma clave deja una sola corrección y un yaExistia", async () => {
      const c = valor(await cargar({})).comprobante;
      const intento = clave();
      const correccion = { numero: siguiente(), receptorDocumento: cuitUnico() };
      const [a, b] = await Promise.all([
        corregir(c, correccion, m, intento),
        corregir(c, correccion, m, intento),
      ]);
      expect([a, b].every((r) => r.ok)).toBe(true);
      expect([a, b].filter((r) => r.ok && r.valor.yaExistia)).toHaveLength(1);
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where reemplaza_a = $1",
          [c.id],
        ),
      ).toBe(1);
    });

    it("el operador no puede corregir (solo gerente y administrador) y no se escribe nada", async () => {
      const c = valor(await cargar({})).comprobante;
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      const r = await casos.corregirComprobante(operador(), {
        clave: clave(),
        comprobanteId: c.id,
        versionEsperada: c.version,
        motivo: "Error",
        corregido: factura({}),
      });
      expect(error(r)).toBe("SIN_PERMISO");
      expect((await estadoEnBase(c.id))?.estado).toBe("REGISTRADO");
    });
  });

  describe("completar", () => {
    const completar = (
      id: string,
      version = 1,
      parcial: Record<string, unknown> = {},
      mundo: MundoDeVentaSinEmision = m,
    ) =>
      casos.completarComprobante(mundo.ctx(), {
        comprobanteId: id,
        versionEsperada: version,
        lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
        cobro: { tipo: "MEDIO", medioDePagoId: medioId },
        ...parcial,
      });

    it("completar un pendiente dos veces: la segunda devuelve yaEstaba y no escribe ni audita", async () => {
      const id = await nuevoPendiente();
      const primero = valor(await completar(id));
      expect(primero.yaEstaba).toBe(false);
      expect(primero.comprobante).toMatchObject({
        estado: "REGISTRADO",
        netoGravado: "1000.00",
        iva: "210.00",
        total: "1210.00",
        medioDePagoId: medioId,
        completadoPor: m.persona,
      });
      expect(primero.comprobante.completadoEn).not.toBeNull();
      expect(primero.lineas).toHaveLength(1);
      expect(primero.importes).toHaveLength(1);
      const segundo = valor(await completar(id));
      expect(segundo.yaEstaba).toBe(true);
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_COMPLETADO", id)).toBe(1);
      expect(
        await contar("select count(*) as n from linea_de_venta_cargada where comprobante_id = $1", [
          id,
        ]),
      ).toBe(1);
      // Con otro contenido, ya no es una repetición.
      expect(error(await completar(id, 1, { cobro: { tipo: "A_CUENTA" } }))).toBe(
        "COMPROBANTE_YA_COMPLETADO",
      );
    });

    it("las líneas tienen que sumar el total del pendiente: TOTAL_NO_CUADRA y no cambia nada", async () => {
      const id = await nuevoPendiente("1210.00");
      expect(
        error(
          await completar(id, 1, { lineas: [{ conceptoId, alicuota: "21", importe: "900.00" }] }),
        ),
      ).toBe("TOTAL_NO_CUADRA");
      expect(error(await completar(id, 1, { lineas: [] }))).toBe("SIN_LINEAS");
      expect((await estadoEnBase(id))?.estado).toBe("PENDIENTE_DE_COMPLETAR");
    });

    it("a cuenta (Pendiente de cobro) o con un medio; un medio ajeno es MEDIO_DE_PAGO_NO_VALIDO y el pendiente sigue pendiente", async () => {
      const id = await nuevoPendiente();
      expect(
        error(await completar(id, 1, { cobro: { tipo: "MEDIO", medioDePagoId: medioDeOtra } })),
      ).toBe("MEDIO_DE_PAGO_NO_VALIDO");
      expect((await estadoEnBase(id))?.estado).toBe("PENDIENTE_DE_COMPLETAR");
      const c = valor(await completar(id, 1, { cobro: { tipo: "A_CUENTA" } })).comprobante;
      expect(c).toMatchObject({ aCuenta: true, medioDePagoId: null });
    });

    it("uno registrado a mano nunca fue pendiente: COMPROBANTE_NO_PENDIENTE; uno anulado, COMPROBANTE_ANULADO; versión vieja, VERSION_DESACTUALIZADA", async () => {
      const c = valor(await cargar({})).comprobante;
      expect(error(await completar(c.id, c.version))).toBe("COMPROBANTE_NO_PENDIENTE");
      const pendiente = await nuevoPendiente();
      expect(error(await completar(pendiente, 9))).toBe("VERSION_DESACTUALIZADA");
      valor(
        await casos.anularComprobante(m.ctx(), {
          comprobanteId: c.id,
          versionEsperada: c.version,
          motivo: "No es nuestro",
        }),
      );
      expect(error(await completar(c.id, c.version + 1))).toBe("COMPROBANTE_ANULADO");
    });

    it("uno de otra empresa es COMPROBANTE_NO_ENCONTRADO y un concepto ajeno o desactivado se rechaza", async () => {
      const id = await nuevoPendiente();
      expect(error(await completar(id, 1, {}, otra))).toBe("COMPROBANTE_NO_ENCONTRADO");
      expect(
        error(
          await completar(id, 1, {
            lineas: [{ conceptoId: conceptoDeOtra, alicuota: "21", importe: "1000.00" }],
          }),
        ),
      ).toBe("CONCEPTO_NO_ENCONTRADO");
      expect((await estadoEnBase(id))?.estado).toBe("PENDIENTE_DE_COMPLETAR");
    });

    it("completar dos veces a la vez deja el pendiente completado una vez, con sus líneas una vez, y una auditoría", async () => {
      const id = await nuevoPendiente();
      const [a, b] = await Promise.all([completar(id), completar(id)]);
      expect([a, b].every((r) => r.ok)).toBe(true);
      expect([a, b].filter((r) => r.ok && r.valor.yaEstaba)).toHaveLength(1);
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_COMPLETADO", id)).toBe(1);
      expect(
        await contar("select count(*) as n from linea_de_venta_cargada where comprobante_id = $1", [
          id,
        ]),
      ).toBe(1);
    });

    it("completar a la vez con contenidos distintos deja uno completado y el otro recibe COMPROBANTE_YA_COMPLETADO", async () => {
      const id = await nuevoPendiente();
      const [a, b] = await Promise.all([
        completar(id),
        completar(id, 1, { cobro: { tipo: "A_CUENTA" } }),
      ]);
      expect([a, b].filter((r) => r.ok)).toHaveLength(1);
      expect([a, b].map(error).filter((e) => e !== null)).toEqual(["COMPROBANTE_YA_COMPLETADO"]);
    });

    it("si la auditoría falla, el pendiente sigue pendiente y no quedan líneas", async () => {
      const id = await nuevoPendiente();
      fallos.auditoria = true;
      try {
        await expect(completar(id)).rejects.toThrow();
      } finally {
        fallos.auditoria = false;
      }
      expect((await estadoEnBase(id))?.estado).toBe("PENDIENTE_DE_COMPLETAR");
      expect(
        await contar("select count(*) as n from linea_de_venta_cargada where comprobante_id = $1", [
          id,
        ]),
      ).toBe(0);
    });

    it("el operador sí puede completar (gerente, administrador y operador)", async () => {
      const id = await nuevoPendiente();
      const operador = await sumarPersonaDeVentaSinEmision(dueno, m, "OPERADOR");
      const r = await casos.completarComprobante(operador(), {
        comprobanteId: id,
        versionEsperada: 1,
        lineas: [{ conceptoId, alicuota: "21", importe: "1000.00" }],
        cobro: { tipo: "A_CUENTA" },
      });
      expect(r.ok).toBe(true);
    });
  });

  describe("concurrencia al cargar", () => {
    it("dos cargas del mismo número a la vez (claves distintas) dejan un comprobante vigente: una entra y la otra es NUMERO_YA_CARGADO", async () => {
      const numero = siguiente();
      const [a, b] = await Promise.all([cargar({ numero }), cargar({ numero })]);
      expect([a, b].filter((r) => r.ok)).toHaveLength(1);
      expect([a, b].map(error).filter((e) => e !== null)).toEqual(["NUMERO_YA_CARGADO"]);
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where empresa_id = $1 and numero = $2 and estado <> 'ANULADO'",
          [m.empresa, numero],
        ),
      ).toBe(1);
    });

    it("la misma carga dos veces a la vez (doble clic) deja una sola fila con sus líneas y una auditoría, y un yaExistia", async () => {
      const intento = clave();
      const pedido = factura();
      const [a, b] = await Promise.all([cargar(pedido, m, intento), cargar(pedido, m, intento)]);
      expect([a, b].every((r) => r.ok)).toBe(true);
      expect([a, b].filter((r) => r.ok && r.valor.yaExistia)).toHaveLength(1);
      const id = valor(a).comprobante.id;
      expect(
        await contar(
          "select count(*) as n from comprobante_de_venta_cargado where clave_idempotencia = $1",
          [intento],
        ),
      ).toBe(1);
      expect(
        await contar("select count(*) as n from linea_de_venta_cargada where comprobante_id = $1", [
          id,
        ]),
      ).toBe(1);
      expect(await auditorias(m, "COMPROBANTE_DE_VENTA_CARGADO_CREADO", id)).toBe(1);
    });

    it("cargar y desactivar el punto a la vez nunca deja un comprobante nuevo en un punto desactivado después de confirmar", async () => {
      const punto = valor(
        await casos.altaDePuntoDeVentaExterno(m.ctx(), {
          clave: clave(),
          emisorId: m.emisor,
          sucursalId: m.sucursal,
          numero: 61,
          numerosIniciales: [],
        }),
      ).punto;
      const [carga, baja] = await Promise.all([
        cargar({ puntoId: punto.id }),
        casos.desactivarPuntoDeVentaExterno(m.ctx(), {
          puntoId: punto.id,
          versionEsperada: punto.version,
        }),
      ]);
      expect(baja.ok).toBe(true);
      expect(carga.ok || error(carga) === "PUNTO_INACTIVO").toBe(true);
    });

    it("cargar con un concepto a la vez que se desactiva: o se carga con el concepto activo o se rechaza, sin estados a medias", async () => {
      const concepto = valor(
        await casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre: nombreUnico("Temporal"),
          alicuotaPorDefecto: "21",
        }),
      ).concepto;
      const [carga, baja] = await Promise.all([
        cargar({ lineas: [{ conceptoId: concepto.id, alicuota: "21", importe: "1000.00" }] }),
        casos.desactivarConceptoDeVentaCargada(m.ctx(), {
          conceptoId: concepto.id,
          versionEsperada: concepto.version,
        }),
      ]);
      expect(baja.ok).toBe(true);
      expect(carga.ok || error(carga) === "CONCEPTO_INACTIVO").toBe(true);
    });
  });

  describe("aislamiento entre empresas", () => {
    it("el mismo número en el mismo punto de otra empresa es otro comprobante; lo de una empresa no cambia desde la otra", async () => {
      const numero = siguiente();
      const mio = valor(await cargar({ numero })).comprobante;
      const suyo = valor(
        await casos.cargarComprobante(otra.ctx(), {
          clave: clave(),
          puntoId: puntoDeOtra,
          tipo: "FACTURA_A",
          numero,
          fecha: HOY,
          receptorDocumento: cuitUnico(),
          lineas: [{ conceptoId: conceptoDeOtra, alicuota: "21", importe: "1000.00" }],
          total: "1210.00",
          cobro: { tipo: "MEDIO", medioDePagoId: medioDeOtra },
        }),
      ).comprobante;
      expect(suyo.id).not.toBe(mio.id);
      expect(
        error(
          await casos.anularComprobante(otra.ctx(), {
            comprobanteId: mio.id,
            versionEsperada: mio.version,
            motivo: "Error",
          }),
        ),
      ).toBe("COMPROBANTE_NO_ENCONTRADO");
      expect((await estadoEnBase(mio.id))?.estado).toBe("REGISTRADO");
      expect(
        error(
          await casos.cargarComprobante(otra.ctx(), {
            clave: clave(),
            puntoId,
            tipo: "FACTURA_A",
            numero: siguiente(),
            fecha: HOY,
            receptorDocumento: cuitUnico(),
            lineas: [{ conceptoId: conceptoDeOtra, alicuota: "21", importe: "1000.00" }],
            total: "1210.00",
            cobro: { tipo: "A_CUENTA" },
          }),
        ),
      ).toBe("PUNTO_NO_ENCONTRADO");
    });

    it("una factura de otra empresa no sirve de factura asociada de una nota", async () => {
      const ajena = valor(await cargar({})).comprobante;
      const r = await casos.cargarComprobante(otra.ctx(), {
        clave: clave(),
        puntoId: puntoDeOtra,
        tipo: "NOTA_CREDITO_A",
        numero: siguiente(),
        fecha: HOY,
        receptorDocumento: cuitUnico(),
        facturaAsociadaId: ajena.id,
        lineas: [{ conceptoId: conceptoDeOtra, alicuota: "21", importe: "100.00" }],
        total: "121.00",
        cobro: { tipo: "A_CUENTA" },
      });
      expect(error(r)).toBe("NOTA_NO_CORRESPONDE_A_SU_FACTURA");
    });
  });

  describe("el mapa de restricciones", () => {
    it("tiene exactamente las restricciones de las siete tablas de CVC-2b, 2c y 4a y las que lanzan sus disparadores: no falta ni sobra ninguna", async () => {
      // Sin los NOT NULL (`contype = 'n'`): Postgres 18 los guarda como restricciones con nombre propio y la aplicación no las traduce.
      const deLasTablas = await filas<{ nombre: string }>(
        `select conname as nombre from pg_constraint
          where conrelid in ('public.punto_de_venta_externo'::regclass, 'public.numero_inicial_de_punto_externo'::regclass, 'public.concepto_de_venta_cargada'::regclass,
                             'public.comprobante_de_venta_cargado'::regclass, 'public.linea_de_venta_cargada'::regclass, 'public.importe_por_alicuota_de_venta_cargada'::regclass,
                             'public.vinculo_de_cobro_de_venta_cargada'::regclass)
            and contype <> 'n'`,
      );
      const indices = await filas<{ nombre: string }>(
        "select indexname as nombre from pg_indexes where schemaname = 'public' and indexname in ('pve_numero_activo_uk', 'cvc_c_duplicado_uk', 'cvc_c_reemplaza_uk', 'vcvc_cobro_vigente_uk', 'ticket_de_comprobante_vigente_uk')",
      );
      const delDisparador = [
        "punto_de_venta_externo_inmutable",
        "punto_de_venta_externo_rastro",
        "numero_inicial_de_punto_externo_inmutable",
        "numero_inicial_de_punto_externo_congelado",
        "comprobante_de_venta_cargado_anulado_inmutable",
        "comprobante_de_venta_cargado_completado_obligatorio",
        "comprobante_de_venta_cargado_anulado_por",
        "comprobante_de_venta_cargado_transicion_invalida",
        "comprobante_de_venta_cargado_inmutable",
        "cvc_c_factura_con_notas",
        "cvc_c_punto_inactivo",
        "cvc_c_nota_factura_ck",
        "cvc_c_nc_saldo_ck",
        "cvc_c_lineas_cierran_ck",
        "cvc_c_importes_cierran_ck",
        "linea_de_venta_cargada_cabecera_confirmada",
        "importe_por_alicuota_de_venta_cargada_cabecera_confirmada",
        "comprobante_de_venta_cargado_medio_inexistente",
        "comprobante_de_venta_cargado_medio_inactivo",
        "vcvc_comprobante_no_vigente",
        "vcvc_comprobante_en_cuenta",
        "vcvc_otra_sucursal",
        "vcvc_cobro_anulado",
        "vcvc_cobro_de_cuenta_corriente",
        "vcvc_cobro_devuelto",
        "vcvc_importe_excede_el_total",
        "vcvc_importe_excede_el_cobro",
        "vcvc_desvinculado_por",
        "vcvc_desvinculado_inmutable",
        "vcvc_inmutable",
        "cvc_c_sin_medio_ni_cobros",
        // 0242: un ticket que no se puede incluir en la factura.
        "ticket_de_comprobante_disponible",
        // 0302: una factura T vinculada a una estadía no se anula ni pasa «a cuenta».
        "comprobante_cargado_con_factura_t",
        // 0275: el cobro de una venta que ya tiene factura electrónica no se vincula.
        "vcvc_ticket_facturado",
      ];
      const reales = [
        ...deLasTablas.map((f) => f.nombre),
        ...indices.map((f) => f.nombre),
        ...delDisparador,
      ].sort();
      expect(Object.keys(ERRORES_DE_VENTA_SIN_EMISION_POR_RESTRICCION).sort()).toEqual(reales);
    });

    it("cada restricción que lanza un disparador figura en el código de la función de la base", async () => {
      const fuentes = (
        await filas<{ src: string }>(
          `select prosrc as src from pg_proc p join pg_trigger t on t.tgfoid = p.oid
            where t.tgrelid in ('public.comprobante_de_venta_cargado'::regclass, 'public.linea_de_venta_cargada'::regclass,
                                'public.importe_por_alicuota_de_venta_cargada'::regclass,
                             'public.vinculo_de_cobro_de_venta_cargada'::regclass)
           union all select prosrc from pg_proc where proname = 'par_de_cobro_validar'`,
        )
      )
        .map((f) => f.src)
        .join("\n");
      for (const parte of [
        "cvc_c_factura_con_notas",
        "cvc_c_punto_inactivo",
        "cvc_c_nota_factura_ck",
        "cvc_c_nc_saldo_ck",
        "cvc_c_lineas_cierran_ck",
        "cvc_c_importes_cierran_ck",
        "_cabecera_confirmada",
        "_anulado_inmutable",
        "_completado_obligatorio",
        "_anulado_por",
        "_transicion_invalida",
        "_inmutable",
        "_medio_inexistente",
        "_medio_inactivo",
        "vcvc_comprobante_no_vigente",
        "vcvc_comprobante_en_cuenta",
        "vcvc_otra_sucursal",
        "vcvc_cobro_anulado",
        "vcvc_cobro_de_cuenta_corriente",
        "vcvc_cobro_devuelto",
        "vcvc_importe_excede_el_cobro",
        "vcvc_desvinculado_por",
        "vcvc_desvinculado_inmutable",
        "vcvc_inmutable",
        "cvc_c_sin_medio_ni_cobros",
      ]) {
        expect(fuentes, parte).toContain(parte);
      }
    });
  });

  it("deja los contextos de prueba y el reloj de la corrida coherentes: la fecha de negocio de lo cargado hoy es la de hoy", async () => {
    const ctx: ContextoOperativo = m.ctx();
    expect(ctx.empresaId).toBe(m.empresa);
    const c = valor(await cargar({})).comprobante;
    expect(c.fechaDeNegocio).toBe(HOY);
  });
});
