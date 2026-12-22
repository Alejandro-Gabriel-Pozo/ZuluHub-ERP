import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { armarCaja, crearEntornoDeCaja } from "./caja-configuracion-apoyo";
import { claveNueva, pesos } from "./caja-operacion-apoyo";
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
 * 0221 (DEC-CVC-058): la misma plata no se aplica dos veces. Un cobro de un ingreso asentado en la cuenta de un cliente, o de un origen con plata devuelta, no se vincula a una factura externa ni se ofrece para
 * vincular. Con los casos de uso reales de caja (ingreso y devolución) y de comprobantes cargados sobre la misma base. El asiento lo escribe el dueño de la base (su alta real es de cuenta corriente).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const HOY = hoyDeNegocio();

describe.skipIf(base === null)("vínculo de cobros: sin doble aplicación (0221)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let entornoDeCaja: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let consultas: ReturnType<typeof armarConsultasDeVentaSinEmision>;
  let caja: ReturnType<typeof armarCaja>;
  let numero = 500;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeVentaSinEmision(propia.base, 8);
    entornoDeCaja = crearEntornoDeCaja(propia.base, 8);
    casos = armarCasosDeVentaSinEmision(entorno);
    consultas = armarConsultasDeVentaSinEmision(entorno);
    caja = armarCaja(entornoDeCaja);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoDeCaja.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  function valor<T, E>(r: Resultado<T, E>): T {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  }

  /** Empresa con caja abierta, un punto de venta externo y un concepto. */
  const preparado = async () => {
    const m: MundoDeVentaSinEmision = await crearMundoDeVentaSinEmision(entornoBase, dueno, {
      plan: ["venta_sin_emision", "caja", "cierre"],
    });
    const cajaId = valor(
      await caja.casos.asegurarCajaPorDefecto(m.ctx(), { sucursalId: m.sucursal }),
    ).cajaId;
    valor(
      await caja.casos.abrirSesion(m.ctx(), {
        claveDeIdempotencia: claveNueva(),
        sucursalId: m.sucursal,
        cajaId,
        fondoInicial: pesos("5000.00"),
      }),
    );
    const efectivo = (
      await dueno.query<{ id: string }>(
        "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
        [m.empresa],
      )
    ).rows[0]?.id as string;
    const punto = valor(
      await casos.altaDePuntoDeVentaExterno(m.ctx(), {
        clave: randomUUID(),
        emisorId: m.emisor,
        sucursalId: m.sucursal,
        numero: 7,
        numerosIniciales: [],
      }),
    ).punto.id;
    const concepto = valor(
      await casos.crearConceptoDeVentaCargada(m.ctx(), {
        clave: randomUUID(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
    return { m, cajaId, efectivo, punto, concepto };
  };
  type Preparado = Awaited<ReturnType<typeof preparado>>;

  /** Un ingreso de $100 en efectivo: su id (el acto) y el de su cobro (el movimiento). */
  const ingreso = async (p: Preparado) => {
    const r = valor(
      await caja.casos.registrarIngresoDeDinero(p.m.ctx(), {
        claveDeIdempotencia: claveNueva(),
        cajaId: p.cajaId,
        tercero: { nombre: "Pérez" },
        cobros: [{ medioDePagoId: p.efectivo, cuentaDeCobroId: null, importe: pesos("100.00") }],
      }),
    );
    const { rows } = await dueno.query<{ id: string; ingreso: string }>(
      `select c.movimiento_id as id, c.origen_id as ingreso from cobro c
        where c.empresa_id = $1 and c.origen_tipo = 'caja.movimiento_de_dinero' order by c.creado_en desc limit 1`,
      [p.m.empresa],
    );
    expect(r).toBeDefined();
    return { ingresoId: rows[0]?.ingreso as string, cobroId: rows[0]?.id as string };
  };
  const factura = async (p: Preparado, cobro: Record<string, unknown> = { tipo: "A_CUENTA" }) =>
    casos.cargarComprobante(p.m.ctx(), {
      clave: randomUUID(),
      puntoId: p.punto,
      tipo: "FACTURA_A",
      numero: numero++,
      fecha: HOY,
      receptorDocumento: cuitUnico(),
      lineas: [{ conceptoId: p.concepto, alicuota: "21", importe: "1000.00" }],
      total: "1210.00",
      cobro: cobro as { tipo: "A_CUENTA" },
    });
  const vincular = (p: Preparado, comprobanteId: string, cobroId: string) =>
    casos.vincularCobrosAlComprobante(p.m.ctx(), {
      comprobanteId,
      cobros: [{ cobroId, importeCubierto: "100.00" }],
    });
  const devolver = (p: Preparado, ingresoId: string, monto: string) =>
    caja.casos.devolverIngresoDeDinero(p.m.ctx(), {
      claveDeIdempotencia: claveNueva(),
      cajaId: p.cajaId,
      ingresoId,
      medioDePagoId: p.efectivo,
      cuentaDeCobroId: null,
      importe: pesos(monto),
      motivo: "Se cancela",
    });
  const libres = async (p: Preparado) =>
    valor(
      await consultas.cobrosParaVincular(p.m.ctx(), { soloLibres: true, limite: 100 }),
    ).filas.map((f) => f.cobroId);
  const vinculos = async (p: Preparado) =>
    Number(
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from vinculo_de_cobro_de_venta_cargada where empresa_id = $1 and vigente",
          [p.m.empresa],
        )
      ).rows[0]?.n,
    );
  /** El asiento de la cuenta del cliente que respalda un ingreso, escrito por el dueño (sin los disparadores del libro: acá solo importa que exista). */
  const asentar = async (p: Preparado, ingresoId: string, anulaA: string | null = null) => {
    const parte = randomUUID();
    await dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', 'Cliente', 'CUIT', $3, $4)`,
      [parte, p.m.empresa, cuitUnico(), p.m.persona],
    );
    await dueno.query("set session_replication_role = replica");
    try {
      const { rows } = await dueno.query<{ id: string }>(
        `insert into asiento_de_saldo (empresa_id, parte_id, sentido, clase, naturaleza, importe, origen_tipo, origen_id, anula_a, detalle, clave_idempotencia, huella, hecho_en, fecha_negocio, registrado_por)
         values ($1, $2, 'A_COBRAR', 'COBRANZA', $3, $4, 'caja.movimiento_de_dinero', $5, $6, $7, $8, $9, now(), current_date, $10) returning id`,
        [
          p.m.empresa,
          parte,
          anulaA === null ? "ORIGINAL" : "ANULACION",
          anulaA === null ? "-100.00" : "100.00",
          ingresoId,
          anulaA,
          anulaA === null ? null : "Anulada",
          claveNueva(),
          "a".repeat(64),
          p.m.persona,
        ],
      );
      return rows[0]?.id as string;
    } finally {
      await dueno.query("set session_replication_role = origin");
    }
  };

  it("un ingreso libre se vincula y repetirlo no escribe de nuevo", async () => {
    const p = await preparado();
    const i = await ingreso(p);
    const f = valor(await factura(p)).comprobante;
    expect(await libres(p)).toContain(i.cobroId);
    expect(valor(await vincular(p, f.id, i.cobroId)).yaEstaba).toBe(false);
    expect(valor(await vincular(p, f.id, i.cobroId)).yaEstaba).toBe(true);
    expect(await vinculos(p)).toBe(1);
  });

  it("A: un ingreso asentado en la cuenta de un cliente no se ofrece ni se vincula; con el asiento anulado vuelve", async () => {
    const p = await preparado();
    const i = await ingreso(p);
    const f = valor(await factura(p)).comprobante;
    const asiento = await asentar(p, i.ingresoId);
    expect(await libres(p)).not.toContain(i.cobroId);
    const rechazo = { ok: false, error: "COBRO_DE_CUENTA_CORRIENTE" };
    expect(await vincular(p, f.id, i.cobroId)).toEqual(rechazo);
    expect(await vincular(p, f.id, i.cobroId)).toEqual(rechazo);
    // Por la otra puerta (cargar con los cobros) tampoco, y no queda nada a medias.
    const cargada = await factura(p, {
      tipo: "COBROS",
      cobros: [{ cobroId: i.cobroId, importeCubierto: "100.00" }],
    });
    expect(cargada).toEqual(rechazo);
    expect(await vinculos(p)).toBe(0);
    await asentar(p, i.ingresoId, asiento);
    expect(await libres(p)).toContain(i.cobroId);
  });

  it("B: un ingreso devuelto entero no se ofrece ni se vincula", async () => {
    const p = await preparado();
    const i = await ingreso(p);
    const f = valor(await factura(p)).comprobante;
    valor(await devolver(p, i.ingresoId, "100.00"));
    expect(await libres(p)).not.toContain(i.cobroId);
    expect(await vincular(p, f.id, i.cobroId)).toEqual({ ok: false, error: "COBRO_DEVUELTO" });
    expect(await vinculos(p)).toBe(0);
  });

  it("B: con $0,01 devuelto se vincula hasta lo que queda, ni un centavo más", async () => {
    const p = await preparado();
    const i = await ingreso(p);
    const f = valor(await factura(p)).comprobante;
    valor(await devolver(p, i.ingresoId, "0.01"));
    expect(await libres(p)).toContain(i.cobroId);
    expect(await vincular(p, f.id, i.cobroId)).toEqual({ ok: false, error: "COBRO_EXCEDIDO" });
    valor(
      await casos.vincularCobrosAlComprobante(p.m.ctx(), {
        comprobanteId: f.id,
        cobros: [{ cobroId: i.cobroId, importeCubierto: "99.99" }],
      }),
    );
    expect(await vinculos(p)).toBe(1);
  });

  it("vincular y devolver a la vez: solo una de las dos queda", async () => {
    for (let intento = 0; intento < 4; intento++) {
      const p = await preparado();
      const i = await ingreso(p);
      const f = valor(await factura(p)).comprobante;
      const [vinculo, devolucion] = await Promise.all([
        vincular(p, f.id, i.cobroId),
        devolver(p, i.ingresoId, "100.00"),
      ]);
      expect([vinculo.ok, devolucion.ok].filter(Boolean)).toHaveLength(1);
      if (!vinculo.ok) expect(vinculo.error).toBe("COBRO_DEVUELTO");
      if (!devolucion.ok) expect(devolucion.error).toBe("COBRO_CON_FACTURA_VINCULADA");
      expect(await vinculos(p)).toBe(vinculo.ok ? 1 : 0);
    }
  });

  it("la reversión deja el disparador de 0157 y se puede volver a aplicar", async () => {
    if (base === null) return;
    const limpia = await crearBaseAparte(base);
    const cliente = new pg.Client({ connectionString: limpia.base.dueno });
    await cliente.connect();
    try {
      const archivo = "0221_revertir_vinculo_de_cobros_sin_doble_aplicacion.sql";
      const reversion = readFileSync(`migraciones/reversiones/${archivo}`, "utf8");
      await cliente.query(reversion);
      const { rows } = await cliente.query<{ src: string }>(
        "select prosrc as src from pg_proc where proname = 'ventas_cargadas_vinculo_validar'",
      );
      expect(rows[0]?.src).not.toContain("vcvc_cobro_devuelto");
      await expect(cliente.query(reversion)).rejects.toMatchObject({ code: "55000" });
      await cliente.query(
        readFileSync("migraciones/0221_vinculo_de_cobros_sin_doble_aplicacion.sql", "utf8"),
      );
    } finally {
      await cliente.end();
      await limpia.destruir();
    }
  });
});
