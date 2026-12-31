import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  busquedaEscrita,
  desvincularCobroDeUnComprobante,
  leerLosCobrosParaVincular,
  vincularCobrosDelComprobante,
  type DependenciasDeCobrosDelComprobanteWeb,
} from "../../src/composicion/cobros-del-comprobante-web";
import {
  leerElDetalleDelComprobanteCargado,
  leerLaListaDeComprobantesCargados,
  type DependenciasDeComprobantesCargadosWeb,
} from "../../src/composicion/comprobantes-cargados-web";
import { ok } from "../../src/primitivas/resultado/resultado";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import { montarVentas, valorDe, type MundoDeVentas } from "./ventas-apoyo";
import { escenarioFacturable, ticketCobrado } from "./ventas-facturar-apoyo";
import {
  armarCasosDeVentaSinEmision,
  armarConsultasDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * La frontera web del selector de cobros (CVC-3) con una base real: se encuentra el ticket por su número o por su importe, se vincula (doble clic y dos personas a la vez dejan UN vínculo), el detalle y la
 * lista lo muestran, y desvincular exige su permiso y un motivo y deja quién, cuándo y por qué. Previene: contar dos veces la misma plata, que el navegador pida los cobros de una sucursal ajena y que quien
 * solo vincula pueda desvincular.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const respuesta = { registrar: () => undefined };

describe("lo escrito en «Buscar por número o importe»", () => {
  it("solo dígitos es número de ticket o importe; con coma o puntos, un importe; lo que no se entiende no coincide con nada", () => {
    expect(busquedaEscrita("  ")).toBeUndefined();
    expect(busquedaEscrita("1842")).toEqual({ ticketNumero: 1842, importe: "1842.00" });
    expect(busquedaEscrita("$ 67.800,50")).toEqual({ importe: "67800.50" });
    expect(busquedaEscrita("ticket")).toBeNull();
    expect(busquedaEscrita("0")).toBeNull();
  });
});

describe.skipIf(base === null)("venta sin emisión: frontera web del selector de cobros", () => {
  let m: MundoDeVentas;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let cobrosWeb: DependenciasDeCobrosDelComprobanteWeb;
  let listaWeb: DependenciasDeComprobantesCargadosWeb;
  let numero = 100;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { facturacion: true, conexiones: 12 });
    entorno = crearEntornoDeVentaSinEmision(m.propia.base, 8);
    casos = armarCasosDeVentaSinEmision(entorno);
    const consultas = armarConsultasDeVentaSinEmision(entorno);
    cobrosWeb = { casosDeUso: () => casos, consultas: () => consultas, respuesta };
    listaWeb = {
      consultas: () => consultas,
      consultasDeIdentidad: () => ({ personasParaMostrar: () => Promise.resolve(ok(new Map())) }),
      respuesta,
    };
  });
  afterAll(async () => {
    if (base === null) return;
    await entorno.cerrar();
    await m.cerrar();
  });

  function dato<T>(r: { ok: boolean; dato?: T; error?: unknown }): T {
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.dato as T;
  }
  const codigo = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? null : r.error?.codigo;

  /** Una empresa con un ticket de $ 1.000,00 cobrado en efectivo y un punto de venta externo para cargar sus facturas. */
  const preparado = async () => {
    const e = await escenarioFacturable(m);
    const plan = ["venta_sin_emision", "caja", "cierre"];
    const { version } = await crearPlanPublicado(m.dueno, { modulos: plan, perillas: {} });
    await asignarPlan(m.dueno, e.fiscal.tenant, version, { desdeSegundos: -30 });
    for (const modulo of plan)
      await m.dueno.query(
        "insert into modulo_de_empresa (empresa_id, modulo) values ($1, $2) on conflict do nothing",
        [e.empresa, modulo],
      );
    const caja = await m.cajaAbierta(e);
    const { ticketId } = await ticketCobrado(m, e, caja);
    const [ticket] = await m.filas<{ numero: number; cobro: string }>(
      `select t.numero, c.movimiento_id as cobro from cobro c join cobranza_de_ticket k on k.empresa_id = c.empresa_id and k.id = c.origen_id
        join ticket t on t.id = k.ticket_id where k.ticket_id = $1 and c.origen_tipo = 'ventas.cobranza_de_ticket'`,
      [ticketId],
    );
    const ctx = () => ({ ...e.gerente, ahora: ahoraDeLaCorrida() });
    const punto = valorDe(
      await casos.altaDePuntoDeVentaExterno(ctx(), {
        clave: randomUUID(),
        emisorId: e.fiscal.emisor,
        sucursalId: e.sucursal,
        numero: 7,
        numerosIniciales: [],
      }),
    ).punto.id;
    const concepto = valorDe(
      await casos.crearConceptoDeVentaCargada(ctx(), {
        clave: randomUUID(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
    const cargar = async () =>
      valorDe(
        await casos.cargarComprobante(ctx(), {
          clave: randomUUID(),
          puntoId: punto,
          tipo: "FACTURA_A",
          numero: numero++,
          fecha: new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10),
          receptorDocumento: cuitUnico(),
          lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1000.00" }],
          total: "1210.00",
          cobro: { tipo: "A_CUENTA" },
        }),
      ).comprobante;
    const cobroId = ticket?.cobro as string;
    const buscar = (pedido: Record<string, unknown> = {}) =>
      leerLosCobrosParaVincular(cobrosWeb, ctx(), { sucursalId: e.sucursal, ...pedido });
    const vincular = (comprobanteId: string) =>
      vincularCobrosDelComprobante(cobrosWeb, ctx(), {
        comprobanteId,
        cobros: [{ cobroId, importeCubierto: "1000.00" }],
      });
    const vinculos = () =>
      m.contar(
        "select count(*) as n from vinculo_de_cobro_de_venta_cargada where empresa_id = $1",
        [e.empresa],
      );
    const detalle = async (comprobanteId: string) =>
      dato(await leerElDetalleDelComprobanteCargado(listaWeb, ctx(), { comprobanteId }));
    const enLaLista = async (comprobanteId: string) =>
      dato(
        await leerLaListaDeComprobantesCargados(listaWeb, ctx(), { sucursalElegida: e.sucursal }),
      ).filas.find((f) => f.id === comprobanteId)?.sinCobroVinculado;
    const anularElTicket = async () => {
      const [fila] = await m.filas<{ id: string }>(
        "select id from ticket_ejemplar where ticket_id = $1 order by numero_de_ejemplar desc limit 1",
        [ticketId],
      );
      valorDe(
        await m.casos.anularTicket(e.gerente, {
          claveIdempotencia: randomUUID(),
          ticketId,
          ejemplarBaseId: fila?.id as string,
          ejemplarNuevoId: randomUUID(),
          motivo: "Error del cajero",
          sucursalDeTrabajo: e.sucursal,
          cajaId: caja.cajaId,
        }),
      );
    };
    return {
      anularElTicket,
      e,
      ctx,
      cargar,
      cobroId,
      ticketNumero: ticket?.numero as number,
      buscar,
      vincular,
      vinculos,
      detalle,
      enLaLista,
    };
  };

  it("encuentra el ticket por número y por importe, lo vincula, el detalle y la lista lo muestran y deja de estar libre", async () => {
    const p = await preparado();
    const factura = await p.cargar();
    expect(await p.enLaLista(factura.id)).toBe(true);
    for (const buscar of [String(p.ticketNumero), "1.000,00"]) {
      const { cobros } = dato(await p.buscar({ buscar, tipo: "TICKET" }));
      expect(cobros.map((c) => [c.cobroId, c.ticketNumero, c.disponible, c.vinculadoA])).toEqual([
        [p.cobroId, p.ticketNumero, "1000.00", null],
      ]);
    }
    expect(dato(await p.buscar({ buscar: "999999" })).cobros).toEqual([]);
    expect(dato(await p.buscar({ cobroIds: [p.cobroId] })).cobros.map((c) => c.cobroId)).toEqual([
      p.cobroId,
    ]);
    expect(dato(await p.buscar({ cobroIds: [randomUUID()] })).cobros).toEqual([]);
    expect(dato(await p.buscar({ tipo: "INGRESO_DE_DINERO" })).cobros).toEqual([]);

    expect(dato(await p.vincular(factura.id))).toEqual({ yaEstaba: false });
    const detalle = await p.detalle(factura.id);
    expect(
      detalle.cobrosVinculados.map((c) => [c.ticketNumero, c.importeCubierto, c.disponible]),
    ).toEqual([[p.ticketNumero, "1000.00", "1000.00"]]);
    expect(await p.enLaLista(factura.id)).toBe(false);
    const [despues] = dato(await p.buscar()).cobros;
    expect([despues?.disponible, despues?.vinculadoA?.comprobanteId]).toEqual([null, factura.id]);
  });

  it("doble clic es un solo vínculo; dos facturas a la vez por el mismo cobro: una gana y la otra recibe «ese cobro ya está en otra factura»", async () => {
    const p = await preparado();
    const una = await p.cargar();
    const dobles = await Promise.all([p.vincular(una.id), p.vincular(una.id)]);
    expect(dobles.map((r) => dato(r).yaEstaba).sort()).toEqual([false, true]);
    expect(await p.vinculos()).toBe(1);

    const q = await preparado();
    const [a, b] = [await q.cargar(), await q.cargar()];
    const carrera = await Promise.all([q.vincular(a.id), q.vincular(b.id)]);
    expect(carrera.filter((r) => r.ok)).toHaveLength(1);
    expect(carrera.map(codigo).filter((c) => c !== null)).toEqual([
      "VENTA_SIN_EMISION_COBRO_YA_VINCULADO",
    ]);
    expect(await q.vinculos()).toBe(1);
  });

  it("el ticket se anula con el selector abierto: «Vincular» dice que los datos cambiaron (no «no está permitida») y no queda vínculo", async () => {
    const p = await preparado();
    const factura = await p.cargar();
    expect(dato(await p.buscar()).cobros.map((c) => c.cobroId)).toContain(p.cobroId);
    await p.anularElTicket();
    expect(codigo(await p.vincular(factura.id))).toBe("FISCAL_VERSION_DESACTUALIZADA");
    expect(dato(await p.buscar()).cobros.map((c) => c.cobroId)).not.toContain(p.cobroId);
    // La relectura de los elegidos (la usa la carga tras el rechazo) tampoco lo trae; un identificador que no lo es se rechaza.
    expect(dato(await p.buscar({ cobroIds: [p.cobroId] })).cobros).toEqual([]);
    expect((await p.buscar({ cobroIds: ["x"] })).ok).toBe(false);
    expect(await p.vinculos()).toBe(0);
  });

  it("los cobros de una sucursal fuera del alcance no se ven, y de otra empresa no hay nada que ver ni que vincular", async () => {
    const p = await preparado();
    const q = await preparado();
    const ajenos = await leerLosCobrosParaVincular(cobrosWeb, p.ctx(), {
      sucursalId: q.e.sucursal,
    });
    expect(dato(ajenos).cobros).toEqual([]);
    const factura = await p.cargar();
    const cruzado = await vincularCobrosDelComprobante(cobrosWeb, p.ctx(), {
      comprobanteId: factura.id,
      cobros: [{ cobroId: q.cobroId, importeCubierto: "1000.00" }],
    });
    expect(cruzado.ok).toBe(false);
    expect(await p.vinculos()).toBe(0);
    expect(await q.vinculos()).toBe(0);
  });

  it("desvincular pide el motivo, deja quién, cuándo y por qué, y repetirlo no escribe de nuevo", async () => {
    const p = await preparado();
    const factura = await p.cargar();
    dato(await p.vincular(factura.id));
    const desvincular = (motivo: string) =>
      desvincularCobroDeUnComprobante(cobrosWeb, p.ctx(), {
        comprobanteId: factura.id,
        cobroId: p.cobroId,
        motivo,
      });
    expect(codigo(await desvincular("   "))).toBe("VENTA_SIN_EMISION_ACCION_NO_PERMITIDA");
    const dobles = await Promise.all([
      desvincular("Ticket mal elegido"),
      desvincular("Ticket mal elegido"),
    ]);
    expect(dobles.map((r) => dato(r).yaEstaba).sort()).toEqual([false, true]);
    const [vinculo] = await m.filas<Record<string, unknown>>(
      "select vigente, desvinculado_por, desvinculado_en, motivo_de_desvinculacion from vinculo_de_cobro_de_venta_cargada where comprobante_id = $1",
      [factura.id],
    );
    expect(vinculo?.["vigente"]).toBe(false);
    expect(vinculo?.["desvinculado_por"]).toBe(p.e.gerente.personaId);
    expect(vinculo?.["desvinculado_en"]).toBeInstanceOf(Date);
    expect(vinculo?.["motivo_de_desvinculacion"]).toBe("Ticket mal elegido");
    expect(await p.enLaLista(factura.id)).toBe(true);
  });
});
