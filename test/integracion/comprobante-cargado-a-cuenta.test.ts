import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { imputarEnTx, registrarAsientoEnTx } from "../../src/modulos/saldos_de_partes/publico";
import { armarTxDeSaldos } from "../../src/composicion/libro-de-saldos";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { ok, type Resultado } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { cuitUnico } from "./unicos";
import { asignarPlan, CARPETA_DE_MIGRACIONES, crearPlanPublicado } from "./marcas-apoyo";
import {
  armarCasosDeVentaSinEmision,
  armarConsultasDeVentaSinEmision,
  crearCobrosDePrueba,
  crearEntornoDeVentaSinEmision,
  crearMundoDeVentaSinEmision,
  type MundoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";
import { crearRepositorioDeComprobantesACuenta } from "../../src/modulos/cuenta_corriente/publico";

/**
 * El cargo en cuenta corriente de una factura cargada a mano «a cuenta» (0242) con una base real: una sola deuda ante la repetición y la concurrencia, la reversa al anular o corregir, lo que no se deja
 * (anular con cobranzas, vincular un cobro de caja), la llave de la empresa (perilla y corte) y el aislamiento. Previene: una deuda doble, una deuda viva de una factura anulada, plata cobrada con la
 * deuda abierta, y que se carguen saldos en una empresa que no lo encendió. Datos inventados.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const ENCENDIDA = {
  cargar_facturas_cargadas_a_cuenta: { tipo: "INTERRUPTOR", encendida: true },
  corte_de_cargo_de_facturas: { tipo: "LIMITE", limite: 20261101 },
};
const id = (): string => randomUUID();
const clave = (): string => `clave-${randomUUID()}`;
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

describe.skipIf(base === null)(
  "comprobantes cargados: la factura «a cuenta» entra en la cuenta corriente (0242)",
  () => {
    let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
    let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
    let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
    let dueno: pg.Client;
    let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
    let numero = 500;
    let numeroDeTicket = 0;
    const fallos = { auditoria: false };

    type Escena = Readonly<{
      m: MundoDeVentaSinEmision;
      punto: string;
      concepto: string;
      cliente: string;
    }>;
    let con: Escena;
    let sin: Escena;

    const filas = async <T extends pg.QueryResultRow>(texto: string, p: unknown[] = []) =>
      (await dueno.query<T>(texto, p)).rows;

    async function armar(perillas: Record<string, unknown>): Promise<Escena> {
      const m = await crearMundoDeVentaSinEmision(entornoBase, dueno, {
        plan: ["venta_sin_emision", "cuenta_corriente"],
        perillas,
      });
      const punto = valor(
        await casos.altaDePuntoDeVentaExterno(m.ctx(), {
          clave: clave(),
          emisorId: m.emisor,
          sucursalId: m.sucursal,
          numero: 3,
          numerosIniciales: [],
        }),
      ).punto.id;
      const concepto = valor(
        await casos.crearConceptoDeVentaCargada(m.ctx(), {
          clave: clave(),
          nombre: "Alojamiento",
          alicuotaPorDefecto: "21",
        }),
      ).concepto.id;
      return { m, punto, concepto, cliente: await cliente(m, "HABILITADA") };
    }

    /** Un cliente con su ficha de cuenta en el estado pedido (`null`: sin ficha). */
    async function cliente(m: MundoDeVentaSinEmision, ficha: string | null): Promise<string> {
      const parte = id();
      await dueno.query(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
        [parte, m.empresa, `Cliente ${parte.slice(0, 8)}`, cuitUnico(), m.persona],
      );
      await dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol) values ($1, $2, 'CUSTOMER')",
        [m.empresa, parte],
      );
      if (ficha !== null) {
        await dueno.query(
          `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, estado, motivo_de_suspension, clave_idempotencia, huella, habilitada_por)
         values ($1, $2, 30, '100000.00', $3, case when $3 = 'SUSPENDIDA' then 'Prueba' end, $4, $5, $6)`,
          [m.empresa, parte, ficha, clave(), "a".repeat(64), m.persona],
        );
      }
      return parte;
    }

    /** Una factura A de $ 1.210,00 «a cuenta» del cliente de la escena. */
    const factura = (e: Escena, cambios: Record<string, unknown> = {}) => ({
      clave: clave(),
      puntoId: e.punto,
      tipo: "FACTURA_A" as const,
      numero: numero++,
      fecha: "2026-12-01",
      lineas: [{ conceptoId: e.concepto, alicuota: "21", importe: "1000.00" }],
      clienteId: e.cliente,
      receptorDocumento: cuitUnico(),
      receptorNombre: "Organismo Inventado",
      cobro: { tipo: "A_CUENTA" as const },
      total: "1210.00",
      ...cambios,
    });

    const deudaDe = async (e: Escena, parte = e.cliente) =>
      (
        await filas<{ s: string | null }>(
          "select sum(importe)::text as s from asiento_de_saldo where empresa_id = $1 and parte_id = $2 and sentido = 'A_COBRAR'",
          [e.m.empresa, parte],
        )
      )[0]?.s ?? null;
    const asientosDe = async (comprobanteId: string) =>
      Number(
        (
          await filas<{ n: string }>(
            "select count(*) as n from asiento_de_saldo where origen_tipo = 'ventas_cargadas.comprobante' and origen_id = $1",
            [comprobanteId],
          )
        )[0]?.n,
      );

    beforeAll(async () => {
      if (base === null) return;
      propia = await crearBaseAparte(base);
      entornoBase = crearEntornoDePrueba(propia.base, 4);
      entorno = crearEntornoDeVentaSinEmision(propia.base, 8, (tx) => ({
        ...tx,
        auditoria: {
          registrar: (e) => {
            if (fallos.auditoria) return Promise.reject(new Error("falla de la auditoría"));
            return tx.auditoria.registrar(e);
          },
        },
      }));
      casos = armarCasosDeVentaSinEmision(entorno);
      dueno = new pg.Client({ connectionString: propia.base.dueno });
      await dueno.connect();
      con = await armar(ENCENDIDA);
      sin = await armar({});
    });
    afterAll(async () => {
      await dueno.end();
      await entorno.cerrar();
      await entornoBase.cerrar();
      await propia.destruir();
    });

    it("cargar una factura a cuenta, dos veces y a la vez, deja UNA deuda por su total, con vencimiento", async () => {
      const e = { ...con, cliente: await cliente(con.m, "HABILITADA") };
      const pedido = factura(e);
      const [a, b] = await Promise.all([
        casos.cargarComprobante(e.m.ctx(), pedido),
        casos.cargarComprobante(e.m.ctx(), pedido),
      ]);
      const comprobante = valor(a).comprobante.id;
      expect(valor(b).comprobante.id).toBe(comprobante);
      valor(await casos.cargarComprobante(e.m.ctx(), pedido));
      expect([await asientosDe(comprobante), await deudaDe(e)]).toEqual([1, "1210.00"]);
      const [fila] = await filas<{ vence: string; importe: string }>(
        `select a.vence_el::text as vence, m.importe::text as importe from comprobante_cargado_a_cuenta m
         join asiento_de_saldo a on a.id = m.asiento_id where m.comprobante_id = $1`,
        [comprobante],
      );
      expect(fila).toEqual({ vence: "2026-12-31", importe: "1210.00" });
    });

    it("sin «a cuenta», sin cliente, antes del corte o con la llave apagada no se asienta nada", async () => {
      const medio = (
        await filas<{ id: string }>(
          "insert into medio_de_pago (empresa_id, tipo) values ($1, 'TRANSFERENCIA') returning id",
          [con.m.empresa],
        )
      )[0]!.id;
      const pagada = valor(
        await casos.cargarComprobante(
          con.m.ctx(),
          factura(con, { cobro: { tipo: "MEDIO", medioDePagoId: medio } }),
        ),
      ).comprobante.id;
      const vieja = valor(
        await casos.cargarComprobante(con.m.ctx(), factura(con, { fecha: "2026-10-31" })),
      ).comprobante.id;
      // Apagada: igual que antes, aunque el cliente no tenga cuenta.
      const sinFicha = await cliente(sin.m, null);
      const apagada = valor(
        await casos.cargarComprobante(sin.m.ctx(), factura(sin, { clienteId: sinFicha })),
      ).comprobante.id;
      for (const c of [pagada, vieja, apagada]) expect(await asientosDe(c)).toBe(0);
    });

    it("la llave de las facturas del sistema no enciende la de las cargadas a mano", async () => {
      const soloDelSistema = await armar({
        cargar_facturas_a_cuenta: { tipo: "INTERRUPTOR", encendida: true },
        corte_de_cargo_de_facturas: ENCENDIDA.corte_de_cargo_de_facturas,
      });
      const c = valor(
        await casos.cargarComprobante(soloDelSistema.m.ctx(), factura(soloDelSistema)),
      ).comprobante.id;
      expect([await asientosDe(c), await deudaDe(soloDelSistema)]).toEqual([0, null]);
    });

    it("una cargada con la llave apagada y prendida después queda sin cargo y se anula como siempre", async () => {
      const e = await armar({});
      const c = valor(await casos.cargarComprobante(e.m.ctx(), factura(e))).comprobante;
      const { version } = await crearPlanPublicado(dueno, {
        modulos: ["venta_sin_emision", "cuenta_corriente"],
        perillas: ENCENDIDA,
      });
      await asignarPlan(dueno, e.m.tenant, version, { desdeSegundos: -1 });
      const posterior = valor(await casos.cargarComprobante(e.m.ctx(), factura(e))).comprobante;
      expect([await asientosDe(c.id), await asientosDe(posterior.id)]).toEqual([0, 1]);
      valor(
        await casos.anularComprobante(e.m.ctx(), {
          comprobanteId: c.id,
          versionEsperada: c.version,
          motivo: "Error de carga",
        }),
      );
      expect([await asientosDe(c.id), await deudaDe(e)]).toEqual([0, "1210.00"]);
    });

    it("sin cuenta habilitada o con la cuenta suspendida no se carga la factura: no queda nada", async () => {
      for (const [ficha, esperado] of [
        [null, "CLIENTE_SIN_CUENTA_HABILITADA"],
        ["SUSPENDIDA", "CUENTA_SUSPENDIDA"],
      ] as const) {
        const parte = await cliente(con.m, ficha);
        const pedido = factura(con, { clienteId: parte });
        expect(error(await casos.cargarComprobante(con.m.ctx(), pedido))).toBe(esperado);
        expect(
          await filas("select 1 from comprobante_de_venta_cargado where cliente_id = $1", [parte]),
        ).toEqual([]);
      }
    });

    it("si la auditoría falla no queda ni la factura ni la deuda", async () => {
      const parte = await cliente(con.m, "HABILITADA");
      fallos.auditoria = true;
      await expect(
        casos.cargarComprobante(con.m.ctx(), factura(con, { clienteId: parte })),
      ).rejects.toThrow("auditoría");
      fallos.auditoria = false;
      expect(await deudaDe(con, parte)).toBeNull();
      expect(
        await filas("select 1 from comprobante_de_venta_cargado where cliente_id = $1", [parte]),
      ).toEqual([]);
    });

    it("anular (también dos veces a la vez) revierte la deuda una vez; corregir deja la deuda del correcto", async () => {
      const e = { ...con, cliente: await cliente(con.m, "HABILITADA") };
      const uno = valor(await casos.cargarComprobante(e.m.ctx(), factura(e))).comprobante;
      const anular = () =>
        casos.anularComprobante(e.m.ctx(), {
          comprobanteId: uno.id,
          versionEsperada: uno.version,
          motivo: "Error de carga",
        });
      const resultados = await Promise.all([anular(), anular()]);
      expect(resultados.filter((r) => r.ok).length).toBeGreaterThanOrEqual(1);
      valor(await anular());
      expect([await asientosDe(uno.id), await deudaDe(e)]).toEqual([2, "0.00"]);

      const dos = valor(await casos.cargarComprobante(e.m.ctx(), factura(e))).comprobante;
      const { clave: claveNueva, ...corregido } = factura(e, {
        lineas: [{ conceptoId: e.concepto, alicuota: "21", importe: "500.00" }],
        total: "605.00",
      });
      const nuevo = valor(
        await casos.corregirComprobante(e.m.ctx(), {
          clave: claveNueva,
          comprobanteId: dos.id,
          versionEsperada: dos.version,
          motivo: "Importe mal",
          corregido,
        }),
      ).comprobante;
      expect([await asientosDe(dos.id), await asientosDe(nuevo.id)]).toEqual([2, 1]);
      expect(await deudaDe(e)).toBe("605.00");
    });

    /** Una cobranza imputada al cargo de `comprobanteId`, hecha en el libro. */
    async function cobrar(e: Escena, comprobanteId: string, importe: string): Promise<void> {
      valor(await intentarCobrar(e, comprobanteId, importe));
    }

    async function intentarCobrar(e: Escena, comprobanteId: string, importe: string) {
      const [cargo] = await filas<{ id: string }>(
        "select asiento_id as id from comprobante_cargado_a_cuenta where comprobante_id = $1",
        [comprobanteId],
      );
      return imputarCobranza(e, cargo!.id, importe);
    }

    /** Una cobranza del cliente de la escena imputada al asiento `cargoId`. */
    async function imputarCobranza(e: Escena, cargoId: string, importe: string) {
      return entorno.ejecutar({ contexto: e.m.ctx() }, async (tx) => {
        const libro = armarTxDeSaldos(tx.db);
        const ctx = e.m.ctx();
        const monto = importeDesdeTexto(ARS, importe);
        const cobranza = await registrarAsientoEnTx(libro, ctx, {
          parteId: e.cliente,
          sentido: "A_COBRAR",
          clase: "COBRANZA",
          importe: importeDesdeTexto(ARS, `-${importe}`),
          origen: { tipo: "prueba.cobranza", id: id(), orden: 1 },
          venceEl: null,
          clave: id(),
          hechoEn: ctx.ahora,
          distribucion: [
            { centroDeCosto: e.m.sucursal, importe: importeDesdeTexto(ARS, `-${importe}`) },
          ],
        });
        if (!cobranza.ok) return cobranza;
        return imputarEnTx(libro, ctx, {
          saldanteId: cobranza.valor.asientoId,
          repartos: [{ saldadoId: cargoId, importe: monto }],
          clave: id(),
        });
      });
    }

    it("anular y cobrar a la vez: gana uno solo y el cobro aplicado nunca se deshace", async () => {
      for (let vuelta = 0; vuelta < 6; vuelta += 1) {
        const e = { ...con, cliente: await cliente(con.m, "HABILITADA") };
        const c = valor(await casos.cargarComprobante(e.m.ctx(), factura(e))).comprobante;
        const [anulacion, cobro] = await Promise.allSettled([
          casos.anularComprobante(e.m.ctx(), {
            comprobanteId: c.id,
            versionEsperada: c.version,
            motivo: "A la vez",
          }),
          intentarCobrar(e, c.id, "210.00"),
        ]);
        const anulo = anulacion.status === "fulfilled" && anulacion.value.ok;
        const cobrado = cobro.status === "fulfilled" && cobro.value.ok;
        expect([anulo, cobrado].filter(Boolean).length).toBe(1);
        expect(await deudaDe(e)).toBe(cobrado ? "1000.00" : "0.00");
      }
    });

    it("con una cobranza aplicada no se anula ni se corrige: la deuda y la cobranza quedan como estaban", async () => {
      const e = { ...con, cliente: await cliente(con.m, "HABILITADA") };
      const c = valor(await casos.cargarComprobante(e.m.ctx(), factura(e))).comprobante;
      await cobrar(e, c.id, "210.00");
      const anular = await casos.anularComprobante(e.m.ctx(), {
        comprobanteId: c.id,
        versionEsperada: c.version,
        motivo: "Ya cobrada",
      });
      expect(error(anular)).toBe("CARGO_CON_COBRANZAS");
      expect(await deudaDe(e)).toBe("1000.00");
      const [fila] = await filas<{ estado: string }>(
        "select estado from comprobante_de_venta_cargado where id = $1",
        [c.id],
      );
      expect(fila?.estado).toBe("REGISTRADO");
    });

    it("no se le vincula un cobro de caja: se cobra por la cuenta corriente", async () => {
      // Empresa aparte: la caja de prueba crea sus propios medios de pago.
      const e = await armar(ENCENDIDA);
      const c = valor(await casos.cargarComprobante(e.m.ctx(), factura(e))).comprobante;
      const caja = await crearCobrosDePrueba(propia.base, dueno, e.m, ["1210.00"]);
      const r = await casos.vincularCobrosAlComprobante(e.m.ctx(), {
        comprobanteId: c.id,
        cobros: [{ cobroId: caja.cobros[0]!, importeCubierto: "1210.00" }],
      });
      expect(error(r)).toBe("COMPROBANTE_EN_CUENTA_CORRIENTE");
      // El detalle lo dice, así la pantalla no ofrece «Elegir cobros» (CVC-3).
      const detalle = valor(
        await armarConsultasDeVentaSinEmision(entorno).detalleDelComprobanteCargado(
          e.m.ctx(),
          c.id,
        ),
      );
      expect([detalle.enCuentaCorriente, detalle.cobrosVinculados]).toEqual([true, []]);
      expect(
        await filas("select 1 from vinculo_de_cobro_de_venta_cargada where comprobante_id = $1", [
          c.id,
        ]),
      ).toEqual([]);
    });

    /** Una factura PENDIENTE de completar (como la que deja la importación), con su cliente. */
    async function pendiente(e: Escena, parte: string): Promise<string> {
      const [fila] = await filas<{ id: string }>(
        `insert into comprobante_de_venta_cargado (empresa_id, punto_de_venta_externo_id, sucursal_id, clase, tipo, numero, fecha_del_comprobante, total, estado,
            cliente_id, clave_idempotencia, huella, registrado_por)
         values ($1, $2, $3, 'FACTURA', 'FACTURA_A', $4, '2026-12-01', 1210.00, 'PENDIENTE_DE_COMPLETAR', $5, $6, $7, $8) returning id`,
        [e.m.empresa, e.punto, e.m.sucursal, numero++, parte, clave(), "a".repeat(64), e.m.persona],
      );
      return fila!.id;
    }

    it("vincular un cobro a la vez que se completa «a cuenta» (o con ese cobro): hay deuda o hay vínculo, nunca los dos", async () => {
      const e = await armar(ENCENDIDA);
      const caja = await crearCobrosDePrueba(
        propia.base,
        dueno,
        e.m,
        Array.from({ length: 8 }, () => "1210.00"),
      );
      const completar = (comprobanteId: string, cobro: object) =>
        casos.completarComprobante(e.m.ctx(), {
          comprobanteId,
          versionEsperada: 1,
          lineas: [{ conceptoId: e.concepto, alicuota: "21", importe: "1000.00" }],
          cobro: cobro as { tipo: "A_CUENTA" },
        });
      const resultado = async (comprobanteId: string) => {
        const [fila] = await filas<{ vinculos: string }>(
          "select count(*) as vinculos from vinculo_de_cobro_de_venta_cargada where comprobante_id = $1 and vigente",
          [comprobanteId],
        );
        return { cargos: await asientosDe(comprobanteId), vinculos: Number(fila?.vinculos) };
      };
      for (let vuelta = 0; vuelta < 4; vuelta += 1) {
        const comprobanteId = await pendiente(e, e.cliente);
        const vincular = () =>
          casos.vincularCobrosAlComprobante(e.m.ctx(), {
            comprobanteId,
            cobros: [{ cobroId: caja.cobros[vuelta]!, importeCubierto: "1210.00" }],
          });
        const aCuenta = () => completar(comprobanteId, { tipo: "A_CUENTA" });
        // Se alterna quién sale primero.
        const [uno, otro] = vuelta % 2 === 0 ? [aCuenta, vincular] : [vincular, aCuenta];
        await Promise.allSettled([uno(), otro()]);
        // Si la concurrencia volteó la carga, repetirla la termina (idempotente).
        valor(await aCuenta());
        expect(await resultado(comprobanteId)).toEqual({ cargos: 1, vinculos: 0 });
        expect(error(await vincular())).toBe("COMPROBANTE_EN_CUENTA_CORRIENTE");
      }
      // Las dos formas de completar el mismo pendiente a la vez: queda una sola, con su deuda o con su cobro.
      for (let vuelta = 4; vuelta < 8; vuelta += 1) {
        const comprobanteId = await pendiente(e, e.cliente);
        const aCuenta = () => completar(comprobanteId, { tipo: "A_CUENTA" });
        const conCobro = () =>
          completar(comprobanteId, {
            tipo: "COBROS",
            cobros: [{ cobroId: caja.cobros[vuelta]!, importeCubierto: "1210.00" }],
          });
        const [uno, otro] = vuelta % 2 === 0 ? [aCuenta, conCobro] : [conCobro, aCuenta];
        const salidas = await Promise.allSettled([uno(), otro()]);
        expect(salidas.filter((r) => r.status === "fulfilled" && r.value.ok).length).toBe(1);
        const final = await resultado(comprobanteId);
        expect(final.cargos + final.vinculos).toBe(1);
      }
    });

    it("otra empresa no ve, no marca, no anula ni toca el cargo ajeno", async () => {
      const e = { ...con, cliente: await cliente(con.m, "HABILITADA") };
      const c = valor(await casos.cargarComprobante(e.m.ctx(), factura(e))).comprobante;
      const otra = await armar(ENCENDIDA);
      const [marca] = await filas<{ asiento_id: string }>(
        "select asiento_id from comprobante_cargado_a_cuenta where comprobante_id = $1",
        [c.id],
      );
      const anular = await casos.anularComprobante(otra.m.ctx(), {
        comprobanteId: c.id,
        versionEsperada: c.version,
        motivo: "Ajena",
      });
      expect(error(anular)).toBe("COMPROBANTE_NO_ENCONTRADO");
      const vistas = await entorno.ejecutar({ contexto: otra.m.ctx() }, async (tx) => {
        const r = await sql<{ n: string }>`select count(*) as n from comprobante_cargado_a_cuenta
          where comprobante_id = ${c.id}`.execute(tx.db);
        return ok(Number(r.rows[0]?.n));
      });
      expect(vistas).toEqual({ ok: true, valor: 0 });
      // Ni escribiendo a mano la marca con la empresa ajena.
      await expect(
        entorno.ejecutar({ contexto: otra.m.ctx() }, async (tx) => {
          await sql`insert into comprobante_cargado_a_cuenta (empresa_id, comprobante_id, importe, asiento_id, cargado_por, cargado_en)
            values (${e.m.empresa}, ${c.id}, 1210.00, ${marca!.asiento_id}, ${otra.m.persona}, now())`.execute(
            tx.db,
          );
          return ok(null);
        }),
      ).resolves.toMatchObject({ ok: false });
      expect([await asientosDe(c.id), await deudaDe(e)]).toEqual([1, "1210.00"]);
    });

    /** Un ticket vendido a cuenta al cliente (con su deuda asentada), sin facturar. */
    async function ticketACuenta(e: Escena, importe: string, sucursal = e.m.sucursal) {
      const ticket = id();
      await dueno.query("set session_replication_role = replica");
      numeroDeTicket += 1;
      await dueno.query(
        `insert into ticket (id, empresa_id, sucursal_id, cuenta_id, numero, fecha_negocio, estado, total, emitido_por, emitido_en, cargado_a_parte_id)
         values ($1, $2, $3, gen_random_uuid(), $4, '2026-12-01', 'EMITIDO', $5, $6, now(), $7)`,
        [ticket, e.m.empresa, sucursal, numeroDeTicket, importe, e.m.persona, e.cliente],
      );
      await dueno.query("set session_replication_role = origin");
      valor(
        await entorno.ejecutar({ contexto: e.m.ctx() }, async (tx) => {
          const ctx = e.m.ctx();
          return registrarAsientoEnTx(armarTxDeSaldos(tx.db), ctx, {
            parteId: e.cliente,
            sentido: "A_COBRAR",
            clase: "CARGO_DE_VENTA_A_CUENTA",
            importe: importeDesdeTexto(ARS, importe),
            origen: { tipo: "ventas.ticket", id: ticket, orden: 1 },
            venceEl: null,
            clave: id(),
            hechoEn: ctx.ahora,
            distribucion: [{ centroDeCosto: sucursal, importe: importeDesdeTexto(ARS, importe) }],
          });
        }),
      );
      return ticket;
    }
    const incluye = (...ticketIds: string[]) => ({ eleccion: "INCLUYE" as const, ticketIds });
    const conCliente = async () => ({ ...con, cliente: await cliente(con.m, "HABILITADA") });
    const eleccionDe = async (comprobanteId: string) =>
      (
        await filas(
          `select eleccion, tickets_pendientes as pendientes, importe::text as deuda, cargado_por as quien
           from comprobante_cargado_a_cuenta where comprobante_id = $1`,
          [comprobanteId],
        )
      )[0];

    it("con tickets sin facturar hay que elegir; incluirlos deja solo la diferencia y repetir no duplica", async () => {
      const e = await conCliente();
      const t1 = await ticketACuenta(e, "300.00");
      const t2 = await ticketACuenta(e, "200.00");
      const sinElegir = factura(e);
      expect(error(await casos.cargarComprobante(e.m.ctx(), sinElegir))).toBe(
        "FALTA_ELEGIR_TICKETS",
      );
      const pedido = factura(e, { tickets: incluye(t1, t2) });
      const [a, b] = await Promise.all([
        casos.cargarComprobante(e.m.ctx(), pedido),
        casos.cargarComprobante(e.m.ctx(), pedido),
      ]);
      const c = valor(a).comprobante.id;
      expect(valor(b).comprobante.id).toBe(c);
      valor(await casos.cargarComprobante(e.m.ctx(), pedido));
      // La planilla de cobros de la caja identifica por acá los tickets a cuenta que ya tienen factura.
      const enQueFactura = await entorno.ejecutar({ contexto: e.m.ctx() }, async (tx) => ({
        ok: true as const,
        valor: await crearRepositorioDeComprobantesACuenta(tx.db).facturaCargadaDeLosTickets(
          e.m.ctx().empresaId,
          [t1, t2],
        ),
      }));
      expect([...valor(enQueFactura)]).toEqual(
        expect.arrayContaining([
          [t1, c],
          [t2, c],
        ]),
      );
      // 300 + 200 de los tickets + 710 de la diferencia = el total de la factura, una sola vez.
      expect(await deudaDe(e)).toBe("1210.00");
      expect(await eleccionDe(c)).toEqual({
        eleccion: "INCLUYE_TICKETS",
        pendientes: 2,
        deuda: "710.00",
        quien: e.m.persona,
      });
    });

    it("un ticket a cuenta que ya se cobró se puede incluir y se descuenta igual: no se debe dos veces", async () => {
      const e = await conCliente();
      const t = await ticketACuenta(e, "300.00");
      const [cargo] = await filas<{ id: string }>(
        "select id from asiento_de_saldo where origen_tipo = 'ventas.ticket' and origen_id = $1",
        [t],
      );
      valor(await imputarCobranza(e, cargo!.id, "300.00"));
      expect(await deudaDe(e)).toBe("0.00");
      // Sigue contando como «sin facturar»: sin elegir no se guarda.
      expect(error(await casos.cargarComprobante(e.m.ctx(), factura(e)))).toBe(
        "FALTA_ELEGIR_TICKETS",
      );
      const c = valor(await casos.cargarComprobante(e.m.ctx(), factura(e, { tickets: incluye(t) })))
        .comprobante.id;
      expect(await deudaDe(e)).toBe("910.00");
      expect(await eleccionDe(c)).toMatchObject({ eleccion: "INCLUYE_TICKETS", deuda: "910.00" });
    });

    it("«es deuda nueva» suma el total y queda quién lo eligió; una factura por menos que los tickets no guarda nada", async () => {
      const e = await conCliente();
      const t = await ticketACuenta(e, "2000.00");
      expect(
        error(await casos.cargarComprobante(e.m.ctx(), factura(e, { tickets: incluye(t) }))),
      ).toBe("FACTURA_MENOR_QUE_TICKETS");
      expect(
        await filas("select 1 from comprobante_de_venta_cargado where cliente_id = $1", [
          e.cliente,
        ]),
      ).toEqual([]);
      const nueva = valor(
        await casos.cargarComprobante(
          e.m.ctx(),
          factura(e, { tickets: { eleccion: "DEUDA_NUEVA" } }),
        ),
      ).comprobante.id;
      expect(await deudaDe(e)).toBe("3210.00");
      expect(await eleccionDe(nueva)).toMatchObject({
        eleccion: "DEUDA_NUEVA",
        pendientes: 1,
        quien: e.m.persona,
      });
    });

    it("dos facturas a la vez con el mismo ticket: gana una; anularla lo libera y la otra puede usarlo", async () => {
      for (let vuelta = 0; vuelta < 4; vuelta += 1) {
        const e = await conCliente();
        const t = await ticketACuenta(e, "1210.00");
        const uno = factura(e, { tickets: incluye(t) });
        const otro = factura(e, { tickets: incluye(t) });
        const salidas = await Promise.all([
          casos.cargarComprobante(e.m.ctx(), uno),
          casos.cargarComprobante(e.m.ctx(), otro),
        ]);
        const ganadas = salidas.filter((r) => r.ok);
        expect(ganadas.length).toBe(1);
        expect(salidas.map(error).filter(Boolean)).toEqual(["TICKET_NO_DISPONIBLE"]);
        // Los tickets cubren todo: no hay deuda nueva.
        expect(await deudaDe(e)).toBe("1210.00");
        const ganada = valor(ganadas[0]!).comprobante;
        expect(await asientosDe(ganada.id)).toBe(0);
        valor(
          await casos.anularComprobante(e.m.ctx(), {
            comprobanteId: ganada.id,
            versionEsperada: ganada.version,
            motivo: "Error de carga",
          }),
        );
        valor(await casos.cargarComprobante(e.m.ctx(), factura(e, { tickets: incluye(t) })));
        expect(await deudaDe(e)).toBe("1210.00");
      }
    });

    it("el ticket incluido no se anula, no se corrige ni se factura; uno facturado, de otro cliente, sucursal o empresa no se puede incluir", async () => {
      const e = await conCliente();
      const t = await ticketACuenta(e, "100.00");
      valor(await casos.cargarComprobante(e.m.ctx(), factura(e, { tickets: incluye(t) })));
      // El control propio de tickets exige el ejemplar nuevo antes: se apaga para ver actuar al de la 0242.
      await dueno.query("alter table ticket disable trigger ticket_cambio");
      await expect(
        dueno.query("update ticket set estado = 'ANULADO' where id = $1", [t]),
      ).rejects.toMatchObject({ constraint: "ticket_incluido_en_factura" });
      await expect(
        dueno.query("update ticket set ejemplar_vigente = 2 where id = $1", [t]),
      ).rejects.toMatchObject({ constraint: "ticket_incluido_en_factura" });
      await dueno.query("alter table ticket enable trigger ticket_cambio");
      await expect(
        dueno.query(
          `insert into documento_de_ticket (empresa_id, ticket_id, ejemplar_id, intento, clave, comprobante_id, creado_en, creado_por)
           values ($1, $2, gen_random_uuid(), 1, gen_random_uuid(), gen_random_uuid(), now(), $3)`,
          [e.m.empresa, t, e.m.persona],
        ),
      ).rejects.toThrow();

      const deOtro = await ticketACuenta(await conCliente(), "100.00");
      const ajeno = await ticketACuenta(await armar(ENCENDIDA), "100.00");
      for (const otroTicket of [deOtro, ajeno, id()]) {
        const r = await casos.cargarComprobante(
          e.m.ctx(),
          factura(e, { tickets: incluye(otroTicket) }),
        );
        expect(error(r)).toBe("TICKET_NO_DISPONIBLE");
      }
    });

    it("completar un pendiente de un cliente con tickets sin facturar exige elegir: sin elección no cambia nada", async () => {
      const e = await conCliente();
      const t = await ticketACuenta(e, "200.00");
      const comprobanteId = await pendiente(e, e.cliente);
      const completar = (tickets?: ReturnType<typeof incluye>) =>
        casos.completarComprobante(e.m.ctx(), {
          comprobanteId,
          versionEsperada: 1,
          lineas: [{ conceptoId: e.concepto, alicuota: "21", importe: "1000.00" }],
          cobro: { tipo: "A_CUENTA" },
          tickets,
        });
      expect(error(await completar())).toBe("FALTA_ELEGIR_TICKETS");
      const [sinCambios] = await filas<{ estado: string }>(
        "select estado from comprobante_de_venta_cargado where id = $1",
        [comprobanteId],
      );
      expect([sinCambios?.estado, await deudaDe(e)]).toEqual(["PENDIENTE_DE_COMPLETAR", "200.00"]);
      valor(await completar(incluye(t)));
      expect(valor(await completar(incluye(t))).yaEstaba).toBe(true);
      expect(await deudaDe(e)).toBe("1210.00");
    });

    it("la base no deja anular sin revertir, marcar lo que no es ni cambiar la marca; la reversión frena con deudas", async () => {
      const e = { ...con, cliente: await cliente(con.m, "HABILITADA") };
      const c = valor(await casos.cargarComprobante(e.m.ctx(), factura(e))).comprobante;
      // Un camino que anule sin revertir (con el contexto de la persona puesto, como la aplicación) no confirma.
      await expect(
        entorno.ejecutar({ contexto: e.m.ctx() }, async (tx) => {
          await sql`update comprobante_de_venta_cargado set estado = 'ANULADO', anulado_por = ${e.m.persona}, anulado_en = now(), motivo_de_anulacion = 'Prueba' where id = ${c.id}`.execute(
            tx.db,
          );
          return ok(null);
        }),
      ).resolves.toEqual({
        ok: false,
        error: { tipo: "Check", restriccion: "comprobante_anulado_con_cargo_vivo" },
      });
      await expect(
        dueno.query("update comprobante_cargado_a_cuenta set importe = 1"),
      ).rejects.toThrow();
      await expect(dueno.query("delete from comprobante_cargado_a_cuenta")).rejects.toThrow();
      const carpeta = join(CARPETA_DE_MIGRACIONES, "reversiones");
      const archivo = readdirSync(carpeta).find((a) =>
        a.endsWith("_comprobante_cargado_a_cuenta.sql"),
      );
      const reversion = await readFile(join(carpeta, archivo as string), "utf8");
      await dueno.query("begin");
      await expect(dueno.query(reversion)).rejects.toThrow(/no se revierte/);
      await dueno.query("rollback");
      await dueno.query("begin");
      await dueno.query("set local session_replication_role = replica");
      await dueno.query("delete from comprobante_cargado_a_cuenta");
      await dueno.query("set local session_replication_role = origin");
      await dueno.query(reversion);
      const quedan = await dueno.query<{ t: string | null }>(
        "select to_regclass('public.comprobante_cargado_a_cuenta')::text as t",
      );
      await dueno.query("rollback");
      expect(quedan.rows[0]?.t).toBeNull();
    });
  },
);
