import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  cancelarElCierre,
  cerrarElDia,
  registrarLaDiferencia,
  corregirElMedio,
  darElConforme,
  declararElTotal,
  empezarElCierre,
  type DependenciasDeCierreWeb,
} from "../../src/composicion/cierre-del-dia-web";
import type { CierreParaLaPantalla } from "../../src/capacidades/experiencia/vista-del-cierre";
import { cargarElCierre } from "../../src/composicion/lectura-del-cierre";
import type { Respuesta } from "../../src/capacidades/experiencia/respuesta";
import { err, ok } from "../../src/primitivas/resultado/resultado";
import { crearMundoDeCobro, type MundoDeCobro } from "./caja-cobrar-apoyo";
import {
  armarCierreConCaja,
  conteoDe,
  jornadaConCobros,
  ticketsFalsos,
  type CobroDePrueba,
  type JornadaLista,
  type OpcionesDeJornada,
} from "./caja-cierre-del-dia-apoyo";
import {
  REGLAS_DE_CAJA,
  armarCaja,
  crearEntornoDeCaja,
  sumarPersona,
} from "./caja-configuracion-apoyo";
import { claveNueva, conAhora, pesos } from "./caja-operacion-apoyo";
import { rubroDeBase } from "./compras-gastos-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";

/**
 * La pantalla «Cierre del día» de la web (`lectura-del-cierre.ts` y `cierre-del-dia-web.ts`, X5) contra una base real y los roles reales, con la caja y el cierre de verdad: qué jornada se opera (la más vieja que no
 * está cerrada), lo que la pantalla recibe en cada estado (con el correo de quién y el número del ticket), cada acción con su código público, que repetir no duplica (la misma clave, el mismo
 * cierre) y que dos a la vez no se pisan (dos cierres, dos conformes, dos declaraciones iguales), que una sucursal ajena sale como el genérico y que lo que cambió mientras se miraba no cierra.
 * Los casos de uso en sí tienen sus pruebas en `cierre-*.test.ts` y `caja-cierre-del-dia-*.test.ts`; ventas e identidad (el número del ticket y el correo) van simulados porque tienen las suyas.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const GENERICO = "CIERRE_ACCION_NO_PERMITIDA";
const CORREO = "gerente@prueba.test";

describe.skipIf(base === null)("cierre del día de la web", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;
  let cierre: ReturnType<typeof armarCierreConCaja>;
  let d: DependenciasDeCierreWeb;
  const tickets = ticketsFalsos();
  const registrados: string[] = [];
  const personas = new Map<string, string>();

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 8);
    caja = armarCaja(entorno, REGLAS_DE_CAJA, tickets);
    cierre = armarCierreConCaja(entorno, tickets);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    d = {
      casosDeCierre: () => cierre.casos,
      consultasDeCierre: () => cierre.consultas,
      casosDeCaja: () => caja.casos,
      consultasDeCaja: () => caja.consultas,
      // Ventas: la lista de tickets de la jornada con el número que la pantalla une con «Cobrado contra el ticket».
      consultasDeVentas: () =>
        ({
          listarTickets: () =>
            Promise.resolve(
              ok(
                [...tickets.tickets.values()].map((t, i) => ({
                  ticketId: t.ticketId,
                  numero: 7 + i,
                })),
              ),
            ),
        }) as unknown as ReturnType<DependenciasDeCierreWeb["consultasDeVentas"]>,
      // Salón: el número de la mesa de las cuentas anuladas (acá no hay mesas: cae a «Ticket N»).
      consultasDeSalon: () => ({
        numerosDeMesaDeCuentas: () => Promise.resolve(ok([])),
      }),
      // De qué ticket es cada cobro: tiene sus pruebas en `cuenta-corriente-cobranza-a-cuenta.test.ts` (ventas y libro reales).
      origenesDeCobros: () =>
        Promise.resolve(ok({ puedeVerTickets: false, porOrigen: new Map<string, never>() })),
      // Compras: el nombre del rubro de las salidas (su consulta tiene sus propias pruebas).
      consultasDeRubros: () => ({
        listarNombresDeRubros: async () => {
          const { rows } = await dueno.query<{ id: string; nombre: string }>(
            "select id, nombre from rubro_de_gasto",
          );
          return ok(rows);
        },
      }),
      // Identidad: el correo de las personas pedidas que conoce.
      consultasDeIdentidad: () =>
        ({
          personasParaMostrar: (_contexto: unknown, entrada: { ids: readonly string[] }) =>
            Promise.resolve(
              ok(
                new Map(
                  entrada.ids.flatMap((id) => {
                    const correo = personas.get(id);
                    return correo === undefined ? [] : [[id, correo] as const];
                  }),
                ),
              ),
            ),
        }) as unknown as ReturnType<DependenciasDeCierreWeb["consultasDeIdentidad"]>,
      respuesta: { registrar: (detalle) => registrados.push(detalle) },
    };
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number(((await dueno.query<{ n: string }>(texto, parametros)).rows[0] ?? { n: "0" }).n);
  const mundo = async () => {
    const m = await crearMundoDeCobro(entornoBase, dueno, caja);
    personas.set(m.persona, CORREO);
    return m;
  };
  const listo = (
    m: MundoDeCobro,
    cobros: readonly CobroDePrueba[],
    opciones: OpcionesDeJornada = {},
  ) => jornadaConCobros(entorno, caja, m, cobros, { tickets, ...opciones });
  const entrada = (j: JornadaLista) => ({ fechaDeNegocio: j.fecha });
  const dato = async <T>(promesa: Promise<Respuesta<T>>): Promise<T> => {
    const r = await promesa;
    if (!r.ok) throw new Error(`se esperaba un dato y vino ${r.error.codigo}`);
    return r.dato;
  };
  const codigoDe = (r: Respuesta<unknown>): string => (r.ok ? "OK" : r.error.codigo);
  const cargar = (m: MundoDeCobro, j: JornadaLista, minutos = 50): Promise<CierreParaLaPantalla> =>
    dato(cargarElCierre(d, j.ctx(minutos), m.sucursal));
  const empezar = (m: MundoDeCobro, j: JornadaLista) =>
    empezarElCierre(d, j.ctx(45), m.sucursal, entrada(j));

  it("jornada abierta: muestra la fecha, el estado, los controles y los cobros para corregir, nunca la conciliación; empezar el cierre es idempotente", async () => {
    const m = await mundo();
    const j = await listo(m, [
      { medio: "TARJETA_CREDITO", cuenta: "terminal", importe: "18400.00" },
      { medio: "EFECTIVO", importe: "50.00" },
    ]);
    const antes = await cargar(m, j);
    expect(antes).toMatchObject({
      fechaDeNegocio: j.fecha,
      estado: "ABIERTA",
      cerradaPor: null,
      conciliacion: null,
    });
    // Los cobros salen para «Corregir medio» (0267); lo esperado no.
    expect(antes.cobros?.cobros.map((c) => c.correccionPosible)).toEqual([true, true]);
    expect(antes.medios.length).toBeGreaterThan(0);
    expect(antes.huella).toMatch(/^[0-9a-f]{64}$/);

    expect(await dato(empezar(m, j))).toEqual({ yaEstabaEnAuditoria: false });
    expect(await dato(empezar(m, j))).toEqual({ yaEstabaEnAuditoria: true });
    expect(
      await contar(
        "select count(*) as n from auditoria_empresa where accion = 'JORNADA_EN_AUDITORIA' and entidad_id like $1",
        [`%${j.fecha}%`],
      ),
    ).toBe(1);
  });

  it("en cierre: lee la conciliación por medio, los cobros con quién los registró, las opciones de «Corregir medio» y el número del ticket", async () => {
    const m = await mundo();
    const j = await listo(m, [
      { medio: "TARJETA_CREDITO", cuenta: "terminal", importe: "18400.00" },
      { medio: "EFECTIVO", importe: "50.00", totalDelTicket: "30.00" },
    ]);
    await dato(empezar(m, j));
    const c = await cargar(m, j);
    expect(c.estado).toBe("EN_AUDITORIA");
    expect(c.conciliacion?.enVivo).toBe(true);
    // Cada medio con su estado de conteo: el efectivo, contado por billetes; la tarjeta, declarada al cerrar la caja.
    expect(c.conciliacion?.lineas.map((l) => [l.medioTipo, l.estadoDeConteo])).toEqual(
      expect.arrayContaining([
        ["EFECTIVO", "CONTADO"],
        ["TARJETA_CREDITO", "DECLARADO"],
      ]),
    );
    expect(c.conciliacion?.lineas).toHaveLength(2);
    expect(c.cobros?.hayMas).toBe(false);
    expect(
      c.cobros?.cobros.map((x) => [x.importe, x.medioTipo, x.registradoPor, x.correccionPosible]),
    ).toEqual([
      ["18400.00", "TARJETA_CREDITO", CORREO, true],
      ["50.00", "EFECTIVO", CORREO, true],
    ]);
    // El número del ticket se une con ventas; la diferencia es lo cobrado menos el total del ticket.
    const ticket = tickets.tickets.get(j.origenes[1]?.id ?? "");
    const numero =
      7 + [...tickets.tickets.values()].findIndex((t) => t.ticketId === ticket?.ticketId);
    expect(c.conciliacion?.cobradoContraTicket).toEqual([
      { ticketNumero: numero, mesaAnulada: null, diferencia: "20.00" },
    ]);
    // Las opciones del diálogo: medios activos y, de cada uno, las cuentas activas de la sucursal que admite (el efectivo, ninguna).
    const efectivo = c.medios.find((x) => x.tipo === "EFECTIVO");
    const credito = c.medios.find((x) => x.tipo === "TARJETA_CREDITO");
    expect(efectivo?.cuentas).toEqual([]);
    expect(credito?.cuentas.map((x) => x.cuentaDeCobroId)).toEqual([m.cuentas.terminal]);
    expect(
      c.controles.some((x) => x.clave === "caja.cobrado_contra_ticket" && x.cantidad === 1),
    ).toBe(true);
  });

  it("corregir el medio: la misma clave dos veces es UNA corrección y una a la vez también; otro par igual al vigente es el genérico", async () => {
    const m = await mundo();
    const j = await listo(m, [
      { medio: "TARJETA_CREDITO", cuenta: "terminal", importe: "18400.00" },
    ]);
    await dato(empezar(m, j));
    const pedido = (clave: string, cambios: Record<string, unknown> = {}) => ({
      claveDeIdempotencia: clave,
      cobroId: j.cobroIds[0],
      medioDestinoId: m.medios.TARJETA_DEBITO,
      cuentaDestinoId: m.cuentas.terminal,
      medioVistoId: m.medios.TARJETA_CREDITO,
      cuentaVistaId: m.cuentas.terminal,
      motivo: "Se cobró con crédito y era débito",
      ...cambios,
    });
    const clave = claveNueva();
    const primera = await dato(corregirElMedio(d, j.ctx(46), pedido(clave)));
    const segunda = await dato(corregirElMedio(d, j.ctx(46), pedido(clave)));
    expect([primera.yaExistia, segunda.yaExistia]).toEqual([false, true]);

    const verDebito = { medioVistoId: m.medios.TARJETA_DEBITO };
    const aLaVez = claveNueva();
    const [a, b] = await Promise.all([
      corregirElMedio(
        d,
        j.ctx(47),
        pedido(aLaVez, {
          ...verDebito,
          medioDestinoId: m.medios.QR,
          cuentaDestinoId: m.cuentas.qr,
        }),
      ),
      corregirElMedio(
        d,
        j.ctx(47),
        pedido(aLaVez, {
          ...verDebito,
          medioDestinoId: m.medios.QR,
          cuentaDestinoId: m.cuentas.qr,
        }),
      ),
    ]);
    expect([codigoDe(a), codigoDe(b)]).toEqual(["OK", "OK"]);
    expect(
      await contar("select count(*) as n from correccion_de_medio where cobro_id = $1", [
        j.cobroIds[0],
      ]),
    ).toBe(2);

    // Otra corrección al MISMO par que ya rige: el genérico.
    expect(
      codigoDe(
        await corregirElMedio(
          d,
          j.ctx(48),
          pedido(claveNueva(), {
            medioVistoId: m.medios.QR,
            cuentaVistaId: m.cuentas.qr,
            medioDestinoId: m.medios.QR,
            cuentaDestinoId: m.cuentas.qr,
          }),
        ),
      ),
    ).toBe(GENERICO);

    // Dos personas con la hoja abierta sobre el mismo cobro: la que guarda segunda, con lo que veía antes, no pisa a la primera.
    expect(codigoDe(await corregirElMedio(d, j.ctx(48), pedido(claveNueva())))).toBe(
      "CIERRE_DATOS_CAMBIARON",
    );
    expect(
      await contar("select count(*) as n from correccion_de_medio where cobro_id = $1", [
        j.cobroIds[0],
      ]),
    ).toBe(2);

    const c = await cargar(m, j);
    expect(c.cobros?.cobros[0]).toMatchObject({
      medioTipo: "QR",
      ultimaCorreccion: { por: CORREO, motivo: "Se cobró con crédito y era débito" },
    });
  });

  it("declarar el total y el conforme general: repetir con la misma clave o a la vez deja una sola fila; el importe viaja como texto y el efectivo no se declara", async () => {
    const m = await mundo();
    const j = await listo(
      m,
      [
        { medio: "TARJETA_DEBITO", cuenta: "terminal", importe: "1000.00" },
        { medio: "TRANSFERENCIA", cuenta: "banco", importe: "500.00" },
      ],
      { conforme: true },
    );
    await dato(empezar(m, j));
    const declarar = (clave: string, cambios: Record<string, unknown> = {}) =>
      declararElTotal(d, j.ctx(46), m.sucursal, {
        claveDeIdempotencia: clave,
        fechaDeNegocio: j.fecha,
        medioDePagoId: m.medios.TARJETA_DEBITO,
        cuentaDeCobroId: m.cuentas.terminal,
        importe: "1000.00",
        ...cambios,
      });
    const clave = claveNueva();
    const [uno, dos] = await Promise.all([declarar(clave), declarar(clave)]);
    expect([codigoDe(uno), codigoDe(dos)]).toEqual(["OK", "OK"]);
    expect(
      await contar("select count(*) as n from declaracion_de_total where medio_de_pago_id = $1", [
        m.medios.TARJETA_DEBITO,
      ]),
    ).toBe(1);
    // El efectivo se cuenta por billetes: declararlo es el genérico.
    expect(
      codigoDe(
        await declarar(claveNueva(), { medioDePagoId: m.medios.EFECTIVO, cuentaDeCobroId: null }),
      ),
    ).toBe(GENERICO);
    // Un importe que no es un importe: el genérico, sin escribir nada.
    expect(codigoDe(await declarar(claveNueva(), { importe: "mil pesos" }))).toBe(GENERICO);

    const [c1, c2] = await Promise.all([
      darElConforme(d, j.ctx(47), m.sucursal, {
        claveDeIdempotencia: claveNueva(),
        fechaDeNegocio: j.fecha,
      }),
      darElConforme(d, j.ctx(47), m.sucursal, {
        claveDeIdempotencia: claveNueva(),
        fechaDeNegocio: j.fecha,
      }),
    ]);
    expect([codigoDe(c1), codigoDe(c2)]).toEqual(["OK", "OK"]);
    expect(
      await contar("select count(*) as n from conforme_de_jornada where fecha_negocio = $1", [
        j.fecha,
      ]),
    ).toBe(1);
  });

  it("cerrar el día: sin reconocer lo que hay que reconocer dice qué falta y no escribe; con otra huella, «cambiaron»; bien, cierra UNA vez aunque lleguen dos a la vez, y queda con quién y cuándo", async () => {
    const m = await mundo();
    const j = await listo(
      m,
      [
        { medio: "TARJETA_CREDITO", cuenta: "terminal", importe: "18400.00" },
        { medio: "EFECTIVO", importe: "50.00", totalDelTicket: "30.00" },
      ],
      { conforme: true },
    );
    await dato(empezar(m, j));
    const visto = await cargar(m, j);
    const reconocimientos = visto.controles
      .filter((c) => c.severidad === "RECONOCIBLE" && c.cantidad > 0)
      .map((c) => ({
        modulo: c.modulo,
        clave: c.clave,
        texto: c.clave === "caja.cobrado_contra_ticket" ? "Ya se habló con el cliente" : "",
      }));
    expect(reconocimientos.length).toBeGreaterThan(0);
    const cerrar = (cambios: Record<string, unknown> = {}, minutos = 60) =>
      cerrarElDia(d, j.ctx(minutos), m.sucursal, {
        fechaDeNegocio: j.fecha,
        huellaVista: visto.huella,
        reconocimientos,
        ...cambios,
      });

    expect(codigoDe(await cerrar({ reconocimientos: [] }))).toBe("CIERRE_FALTA_RECONOCER");
    expect(codigoDe(await cerrar({ huellaVista: "0".repeat(64) }))).toBe(
      "CIERRE_CONTROLES_CAMBIARON",
    );
    expect(codigoDe(await cerrar({ fechaDeNegocio: "no es una fecha" }))).toBe(GENERICO);
    expect(
      await contar(
        "select count(*) as n from auditoria_empresa where accion = 'JORNADA_CERRADA' and entidad_id like $1",
        [`%${j.fecha}%`],
      ),
    ).toBe(0);

    const [a, b] = await Promise.all([cerrar(), cerrar()]);
    expect([codigoDe(a), codigoDe(b)]).toEqual(["OK", "OK"]);
    expect([a, b].filter((r) => r.ok && r.dato.yaEstabaCerrada).length).toBe(1);
    expect(
      await contar(
        "select count(*) as n from auditoria_empresa where accion = 'JORNADA_CERRADA' and entidad_id like $1",
        [`%${j.fecha}%`],
      ),
    ).toBe(1);

    const cerrada = await cargar(m, j, 70);
    expect(cerrada).toMatchObject({ estado: "CERRADA", cerradaPor: CORREO });
    expect(cerrada.cerradaEn).not.toBeNull();
    const reconocido = cerrada.controles.find((c) => c.clave === "caja.cobrado_contra_ticket");
    expect(reconocido).toMatchObject({
      reconocido: true,
      reconocidoPor: CORREO,
      texto: "Ya se habló con el cliente",
    });
    // Cerrada: la conciliación es la foto guardada y ya no se puede corregir ni declarar.
    expect(cerrada.conciliacion?.enVivo).toBe(false);
    expect(cerrada.cobros?.cobros.every((x) => !x.correccionPosible)).toBe(true);
    // Cerrada ya no se corrige nada, pero los medios se ofrecen para «Registrar diferencia».
    expect(cerrada.cajasDelDia).toHaveLength(1);
    expect(cerrada.medios.length).toBeGreaterThan(0);
    // Repetir el mismo pedido sobre la jornada cerrada es el mismo cierre; otro contenido, el genérico.
    expect((await cerrar({}, 71)).ok).toBe(true);
    expect(codigoDe(await cerrar({ reconocimientos: [] }, 72))).toBe(GENERICO);
  });

  it("día cerrado: lista las salidas con su rubro y suma el total sin la anulada; antes de cerrar no hay salidas; sin ver rubros quedan sin rubro; otra empresa no las ve", async () => {
    // Con Compras en el plan: el rubro de la salida es suyo.
    const m = await crearMundoDeCobro(entornoBase, dueno, caja, {
      plan: ["caja", "cierre", "compras"],
    });
    personas.set(m.persona, CORREO);
    const j = await listo(m, [{ medio: "EFECTIVO", importe: "50.00" }], { sinCerrar: true });
    const rubroId = await rubroDeBase(dueno, m);
    const salida = await caja.casos.registrarSalidaDeDinero(j.ctx(10), {
      claveDeIdempotencia: claveNueva(),
      cajaId: m.cajaId,
      medioDePagoId: m.medios.EFECTIVO,
      cuentaDeCobroId: null,
      categoria: "GASTO_MENOR",
      importe: pesos("800.00"),
      motivo: "Compra de hielo",
      tercero: null,
      rubroId,
    });
    if (!salida.ok) throw new Error(`no salió: ${JSON.stringify(salida.error)}`);
    const egreso = await caja.casos.registrarMovimientoManual(j.ctx(11), {
      claveDeIdempotencia: claveNueva(),
      sesionId: j.sesionId,
      sentido: "EGRESO",
      importe: pesos("5.00"),
      motivo: "Me equivoqué",
    });
    if (!egreso.ok) throw new Error("no egresó");
    const anulacion = await caja.casos.anularMovimientoDeCaja(j.ctx(12), {
      claveDeIdempotencia: claveNueva(),
      movimientoId: egreso.valor.movimientoId,
      motivo: "Carga de más",
    });
    expect(anulacion.ok).toBe(true);
    const cerrada = await caja.casos.cerrarSesion(j.ctx(30), {
      sesionId: j.sesionId,
      conteo: conteoDe("250.00"),
      otros: [],
      conformeGeneral: false,
      observacion: null,
    });
    if (!cerrada.ok) throw new Error(`no cerró la caja: ${JSON.stringify(cerrada.error)}`);
    await dato(empezar(m, j));
    const enCierre = await cargar(m, j);
    expect(enCierre.salidas).toBeNull();
    const cierreDelDia = await cerrarElDia(d, j.ctx(60), m.sucursal, {
      fechaDeNegocio: j.fecha,
      huellaVista: enCierre.huella,
      reconocimientos: enCierre.controles
        .filter((c) => c.severidad === "RECONOCIBLE" && c.cantidad > 0)
        .map((c) => ({ modulo: c.modulo, clave: c.clave, texto: "" })),
    });
    expect(codigoDe(cierreDelDia)).toBe("OK");

    const visto = await cargar(m, j, 70);
    expect(visto.salidas?.total).toBe("-800.00");
    expect(
      visto.salidas?.salidas.map((x) => [x.nombre, x.motivo, x.importe, x.anulada, x.medioTipo]),
    ).toEqual([
      ["SALIDA_DE_DINERO", "Compra de hielo", "-800.00", false, "EFECTIVO"],
      ["EGRESO_MANUAL", "Me equivoqué", "-5.00", true, "EFECTIVO"],
    ]);
    expect(visto.salidas?.salidas[0]?.rubro).not.toBeNull();
    expect(visto.salidas?.salidas[1]?.rubro).toBeNull();

    // Sin permiso de ver rubros (la consulta lo rechaza) el día se ve igual, sin el nombre del rubro.
    const sinRubros: DependenciasDeCierreWeb = {
      ...d,
      consultasDeRubros: () => ({
        listarNombresDeRubros: () => Promise.resolve(err("NO_PERMITIDO")),
      }),
    } as DependenciasDeCierreWeb;
    const sin = await dato(cargarElCierre(sinRubros, j.ctx(71), m.sucursal));
    expect(sin.salidas?.total).toBe("-800.00");
    expect(sin.salidas?.salidas[0]?.rubro).toBeNull();

    // Otra empresa, con la misma fecha, no ve nada de esto.
    const otra = await mundo();
    const ajena = await caja.consultas.movimientosManualesDeLaJornada(otra.ctx(), {
      sucursalId: otra.sucursal,
      fechaDeNegocio: j.fecha,
    });
    expect(ajena).toMatchObject({
      ok: true,
      valor: { movimientos: [], totalDeEgresos: { monto: "0.00" } },
    });
  });

  /** Una jornada con la caja abierta, un cobro común y un ingreso de dinero con tarjeta de crédito (el único cobro que hoy se puede anular). */
  const conIngresoConTarjeta = async () => {
    const m = await mundo();
    const j = await listo(m, [{ medio: "EFECTIVO", importe: "50.00" }], { sinCerrar: true });
    const ingreso = await caja.casos.registrarIngresoDeDinero(j.ctx(10), {
      claveDeIdempotencia: claveNueva(),
      cajaId: m.cajaId,
      tercero: { nombre: "Persona de ejemplo" },
      cobros: [
        {
          medioDePagoId: m.medios.TARJETA_CREDITO,
          cuentaDeCobroId: m.cuentas.terminal,
          importe: pesos("600.00"),
        },
      ],
    });
    if (!ingreso.ok) throw new Error(`no ingresó: ${JSON.stringify(ingreso.error)}`);
    const cobroId = (
      await dueno.query<{ movimiento_id: string }>(
        "select movimiento_id from cobro where origen_id = $1",
        [ingreso.valor.movimientoDeDineroId],
      )
    ).rows[0]?.movimiento_id as string;
    const anular = (minutos: number) =>
      caja.casos.anularIngresoDeDinero(j.ctx(minutos), {
        claveDeIdempotencia: claveNueva(),
        movimientoDeDineroId: ingreso.valor.movimientoDeDineroId,
        motivo: "Error de carga",
      });
    const corregir = (minutos: number) =>
      corregirElMedio(d, j.ctx(minutos), {
        claveDeIdempotencia: claveNueva(),
        cobroId,
        medioDestinoId: m.medios.TARJETA_DEBITO,
        cuentaDestinoId: m.cuentas.terminal,
        medioVistoId: m.medios.TARJETA_CREDITO,
        cuentaVistaId: m.cuentas.terminal,
        motivo: "Era débito",
      });
    const cerrarLaSesion = async () => {
      const cerrada = await caja.casos.cerrarSesion(j.ctx(30), {
        sesionId: j.sesionId,
        conteo: conteoDe("1050.00"),
        otros: [],
        conformeGeneral: true,
        observacion: null,
      });
      if (!cerrada.ok) throw new Error(`no cerró la caja: ${JSON.stringify(cerrada.error)}`);
    };
    const correcciones = () =>
      contar("select count(*) as n from correccion_de_medio where cobro_id = $1", [cobroId]);
    return { m, j, cobroId, anular, corregir, cerrarLaSesion, correcciones };
  };

  it("un cobro ANULADO no admite «Corregir medio»: se rechaza avisando que ya no se corrige, la conciliación no se mueve y en «Cobros» sale anulado", async () => {
    const x = await conIngresoConTarjeta();
    expect((await x.anular(12)).ok).toBe(true);
    await x.cerrarLaSesion();
    await dato(empezar(x.m, x.j));

    expect(codigoDe(await x.corregir(46))).toBe("CIERRE_COBRO_SIN_CORRECCION");
    expect(await x.correcciones()).toBe(0);
    const visto = await cargar(x.m, x.j);
    expect(visto.conciliacion?.lineas.map((l) => Number(l.correcciones))).toEqual(
      visto.conciliacion?.lineas.map(() => 0),
    );
    expect(
      visto.cobros?.cobros
        .map((c) => [c.importe, c.anulado, c.correccionPosible, c.ingreso])
        .sort(),
    ).toEqual([
      ["50.00", false, true, null],
      ["600.00", true, false, { concepto: null, quienPago: "Persona de ejemplo" }],
    ]);
  });

  it("CONCURRENCIA: anular y corregir a la vez el mismo cobro: con la caja abierta, anulado no queda plata en ningún medio; en cierre gana corregir", async () => {
    const abierta = await conIngresoConTarjeta();
    const [anulada, corregida] = await Promise.all([abierta.anular(12), abierta.corregir(12)]);
    expect(anulada.ok).toBe(true);
    // Según quién gane: corrige antes de anular, encuentra el cobro anulado o choca con la anulación en curso.
    expect(["OK", "CIERRE_COBRO_SIN_CORRECCION", "CIERRE_DATOS_CAMBIARON"]).toContain(
      codigoDe(corregida),
    );
    // En cualquier orden, el cobro anulado no suma en el medio original ni en el corregido: queda solo lo que no es de ese cobro.
    const { rows } = await dueno.query<{ total: string }>(
      `select coalesce(sum(i.importe), 0)::numeric(18,2)::text as total from importe_de_sesion_por_medio i
         join medio_de_pago md on md.id = i.medio_de_pago_id where i.sesion_id = $1 and md.tipo <> 'EFECTIVO'`,
      [abierta.j.sesionId],
    );
    expect(rows[0]?.total).toBe("0.00");

    const enCierre = await conIngresoConTarjeta();
    await enCierre.cerrarLaSesion();
    await dato(empezar(enCierre.m, enCierre.j));
    const [anula, corrige] = await Promise.all([enCierre.anular(46), enCierre.corregir(46)]);
    expect([anula.ok, codigoDe(corrige)]).toEqual([false, "OK"]);
    expect(await enCierre.correcciones()).toBe(1);
    expect(
      await contar("select count(*) as n from movimiento_caja where anula_a = $1", [
        enCierre.cobroId,
      ]),
    ).toBe(0);
  });

  /** El caso de Usuario 0: una venta de $2.500 en efectivo con la caja todavía abierta, lista para devolverle la plata. */
  const conVentaEnEfectivo = async () => {
    const m = await mundo();
    const j = await listo(m, [{ medio: "EFECTIVO", importe: "2500.00" }], { sinCerrar: true });
    const cobroId = j.cobroIds[0] as string;
    const devolver = (importe: string, minutos = 12, clave = claveNueva()) =>
      caja.casos.devolverDinero(j.ctx(minutos), {
        claveDeIdempotencia: clave,
        cajaId: m.cajaId,
        cobranzaId: j.origenes[0]?.id as string,
        lineas: [
          { medioDePagoId: m.medios.EFECTIVO, cuentaDeCobroId: null, importe: pesos(importe) },
        ],
        motivo: "Ticket anulado",
      });
    const corregir = (minutos = 46, clave = claveNueva()) =>
      corregirElMedio(d, j.ctx(minutos), {
        claveDeIdempotencia: clave,
        cobroId,
        medioDestinoId: m.medios.TRANSFERENCIA,
        cuentaDestinoId: m.cuentas.banco,
        medioVistoId: m.medios.EFECTIVO,
        cuentaVistaId: null,
        motivo: "Era transferencia",
      });
    const cerrarLaSesion = async (contado: string) => {
      const cerrada = await caja.casos.cerrarSesion(j.ctx(30), {
        sesionId: j.sesionId,
        conteo: conteoDe(contado),
        otros: [],
        conformeGeneral: true,
        observacion: null,
      });
      if (!cerrada.ok) throw new Error(`no cerró la caja: ${JSON.stringify(cerrada.error)}`);
    };
    const correcciones = () =>
      contar("select count(*) as n from correccion_de_medio where cobro_id = $1", [cobroId]);
    return { m, j, cobroId, devolver, corregir, cerrarLaSesion, correcciones };
  };

  it.each([
    ["devuelta entera", "2500.00", "1000.00", true],
    ["devuelta en parte", "500.00", "3000.00", false],
  ])(
    "un cobro con la plata %s no admite «Corregir medio»: avisa que ya no se corrige, la conciliación no se mueve y no ofrece el botón",
    async (_caso, devuelto, contado, anulado) => {
      const x = await conVentaEnEfectivo();
      const r = await x.devolver(devuelto);
      if (!r.ok) throw new Error(`no devolvió: ${JSON.stringify(r.error)}`);
      await x.cerrarLaSesion(contado);
      await dato(empezar(x.m, x.j));

      expect(codigoDe(await x.corregir())).toBe("CIERRE_COBRO_SIN_CORRECCION");
      expect(codigoDe(await x.corregir())).toBe("CIERRE_COBRO_SIN_CORRECCION");
      expect(await x.correcciones()).toBe(0);
      const visto = await cargar(x.m, x.j);
      expect(visto.conciliacion?.lineas.every((l) => Number(l.correcciones) === 0)).toBe(true);
      expect(visto.cobros?.cobros.map((c) => [c.anulado, c.correccionPosible])).toEqual([
        [anulado, false],
      ]);
    },
  );

  it("con la devolución anulada el cobro vuelve a admitir la corrección", async () => {
    const x = await conVentaEnEfectivo();
    const r = await x.devolver("2500.00");
    if (!r.ok) throw new Error("no devolvió");
    const anulada = await caja.casos.anularDevolucion(x.j.ctx(13), {
      claveDeIdempotencia: claveNueva(),
      devolucionId: r.valor.devolucionId,
      motivo: "Se anuló por error",
    });
    if (!anulada.ok) throw new Error(`no anuló: ${JSON.stringify(anulada.error)}`);
    await x.cerrarLaSesion("3500.00");
    await dato(empezar(x.m, x.j));
    expect(codigoDe(await x.corregir())).toBe("OK");
  });

  it("un ingreso de dinero devuelto tampoco admite la corrección", async () => {
    const x = await conIngresoConTarjeta();
    const ingresoId = (
      await dueno.query<{ origen_id: string }>(
        "select origen_id from cobro where movimiento_id = $1",
        [x.cobroId],
      )
    ).rows[0]?.origen_id as string;
    const devuelto = await caja.casos.devolverIngresoDeDinero(x.j.ctx(12), {
      claveDeIdempotencia: claveNueva(),
      cajaId: x.m.cajaId,
      ingresoId,
      medioDePagoId: x.m.medios.EFECTIVO,
      cuentaDeCobroId: null,
      importe: pesos("600.00"),
      motivo: "Se devuelve la seña",
    });
    if (!devuelto.ok) throw new Error(`no devolvió: ${JSON.stringify(devuelto.error)}`);
    const cerrada = await caja.casos.cerrarSesion(x.j.ctx(30), {
      sesionId: x.j.sesionId,
      conteo: conteoDe("450.00"),
      otros: [],
      conformeGeneral: true,
      observacion: null,
    });
    if (!cerrada.ok) throw new Error("no cerró la caja");
    await dato(empezar(x.m, x.j));
    expect(codigoDe(await x.corregir(46))).toBe("CIERRE_COBRO_SIN_CORRECCION");
    expect(await x.correcciones()).toBe(0);
  });

  it("CONCURRENCIA e IDEMPOTENCIA: devolver y corregir a la vez; devuelto, ya no se corrige; repetir la clave de una corrección hecha devuelve lo hecho", async () => {
    const abierta = await conVentaEnEfectivo();
    const [devuelta, corregida] = await Promise.all([
      abierta.devolver("2500.00", 12),
      abierta.corregir(12),
    ]);
    // Entra primero uno de los dos. La devolución: la corrección se rechaza. La corrección: el efectivo ya no está en la caja y devolverlo en efectivo avisa «efectivo bajo cero» (no se hace solo).
    if (codigoDe(corregida) === "OK") {
      expect(devuelta).toMatchObject({
        ok: false,
        error: { codigo: "CONTROL_REQUIERE_CONFIRMACION", control: "caja.efectivo_negativo" },
      });
      expect(await abierta.correcciones()).toBe(1);
    } else {
      expect([devuelta.ok, codigoDe(corregida)]).toEqual([true, "CIERRE_COBRO_SIN_CORRECCION"]);
      expect(await abierta.correcciones()).toBe(0);
      expect(codigoDe(await abierta.corregir(13))).toBe("CIERRE_COBRO_SIN_CORRECCION");
    }

    const hecha = await conVentaEnEfectivo();
    await hecha.cerrarLaSesion("3500.00");
    await dato(empezar(hecha.m, hecha.j));
    const clave = claveNueva();
    const [a, b] = await Promise.all([hecha.corregir(46, clave), hecha.corregir(46, clave)]);
    expect([codigoDe(a), codigoDe(b)]).toEqual(["OK", "OK"]);
    expect(await hecha.correcciones()).toBe(1);
  });

  it("cancelar el cierre vuelve a «Abierta» y lo corregido queda; cancelarlo dos veces es lo mismo", async () => {
    const m = await mundo();
    const j = await listo(m, [{ medio: "TARJETA_CREDITO", cuenta: "terminal", importe: "100.00" }]);
    await dato(empezar(m, j));
    expect(await dato(cancelarElCierre(d, j.ctx(46), m.sucursal, entrada(j)))).toEqual({
      yaEstabaAbierta: false,
    });
    expect(await dato(cancelarElCierre(d, j.ctx(46), m.sucursal, entrada(j)))).toEqual({
      yaEstabaAbierta: true,
    });
    expect((await cargar(m, j)).estado).toBe("ABIERTA");
  });

  it("«Registrar diferencia» en el día cerrado: sale el faltante en negativo una sola vez (también a la vez), el día no cambia; día abierto, operador y otra empresa no entran", async () => {
    const m = await mundo();
    const j = await listo(m, [{ medio: "EFECTIVO", importe: "100.00" }]);
    const pedidoDe = (extra: Record<string, unknown> = {}) => ({
      claveDeIdempotencia: claveNueva(),
      fechaDeNegocio: j.fecha,
      sesionId: j.sesionId,
      medioDePagoId: m.medios.EFECTIVO,
      cuentaDeCobroId: null,
      sentido: "FALTANTE",
      importe: "20.00",
      motivo: "Faltó en el recuento",
      ...extra,
    });
    const cuantas = () =>
      contar("select count(*) as n from diferencia_de_jornada_cerrada where empresa_id = $1", [
        m.empresa,
      ]);
    // Con el día todavía sin cerrar no entra, y sale como el genérico (no como una falla inesperada).
    expect(codigoDe(await registrarLaDiferencia(d, j.ctx(44), pedidoDe()))).toBe(GENERICO);
    expect((await cargar(m, j, 44)).cajasDelDia).toEqual([]);
    await dato(empezar(m, j));
    const enCierre = await cargar(m, j);
    await dato(
      cerrarElDia(d, j.ctx(60), m.sucursal, {
        fechaDeNegocio: j.fecha,
        huellaVista: enCierre.huella,
        reconocimientos: [],
      }),
    );
    const cerrado = await cargar(m, j, 70);
    expect(cerrado.cajasDelDia.map((c) => c.sesionId)).toEqual([j.sesionId]);
    expect(cerrado.medios.length).toBeGreaterThan(0);

    // DEC-CAJ-142: toda diferencia se justifica. Sin motivo (vacío o solo espacios) no se registra.
    for (const motivo of ["", "   "]) {
      expect(codigoDe(await registrarLaDiferencia(d, j.ctx(70), pedidoDe({ motivo })))).toBe(
        GENERICO,
      );
    }
    expect(await cuantas()).toBe(0);

    const unico = pedidoDe();
    const [a, b] = await Promise.all([
      registrarLaDiferencia(d, j.ctx(71), unico),
      registrarLaDiferencia(d, j.ctx(71), unico),
    ]);
    const c = await registrarLaDiferencia(d, j.ctx(72), unico);
    expect([codigoDe(a), codigoDe(b), codigoDe(c)]).toEqual(["OK", "OK", "OK"]);
    expect(c.ok && c.dato.yaExistia).toBe(true);
    expect(await cuantas()).toBe(1);
    const visto = await cargar(m, j, 73);
    expect(visto.correccionesPosteriores.map((x) => x.importe)).toEqual(["-20.00"]);
    expect(visto.conciliacion?.lineas).toEqual(cerrado.conciliacion?.lineas);

    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    const delOperador = await registrarLaDiferencia(
      d,
      conAhora(operador(), j.ctx(74).ahora),
      pedidoDe(),
    );
    expect(delOperador.ok).toBe(false);
    const otra = await mundo();
    expect((await registrarLaDiferencia(d, otra.ctx(), pedidoDe())).ok).toBe(false);
    expect(await cuantas()).toBe(1);
  });

  it("opera la jornada más vieja sin cerrar: con ayer abierto no se ve hoy; al cerrar ayer, aparece hoy", async () => {
    const m = await mundo();
    const ayer = await listo(m, [{ medio: "EFECTIVO", importe: "10.00" }], { dias: 1 });
    const hoy = await listo(m, [{ medio: "EFECTIVO", importe: "20.00" }], { dias: 2 });
    // El contexto de HOY (dos días adelante): igual se opera la de ayer, que sigue abierta.
    expect((await dato(cargarElCierre(d, hoy.ctx(50), m.sucursal))).fechaDeNegocio).toBe(
      ayer.fecha,
    );
    await dato(empezar(m, ayer));
    const visto = await cargar(m, ayer);
    expect(
      (
        await cerrarElDia(d, ayer.ctx(60), m.sucursal, {
          fechaDeNegocio: ayer.fecha,
          huellaVista: visto.huella,
          reconocimientos: [],
        })
      ).ok,
    ).toBe(true);
    expect((await dato(cargarElCierre(d, hoy.ctx(50), m.sucursal))).fechaDeNegocio).toBe(hoy.fecha);
  });

  it("«Corrección posterior»: la jornada cerrada que la pantalla muestra trae sus correcciones con el correo de quien las registró; lo cerrado no cambia y una jornada sin correcciones no trae ninguna", async () => {
    const m = await mundo();
    const j = await listo(m, [{ medio: "EFECTIVO", importe: "10.00" }], { dias: 1 });
    await dato(empezar(m, j));
    const visto = await cargar(m, j);
    expect(
      (
        await cerrarElDia(d, j.ctx(60), m.sucursal, {
          fechaDeNegocio: j.fecha,
          huellaVista: visto.huella,
          reconocimientos: [],
        })
      ).ok,
    ).toBe(true);
    const antes = await cargar(m, j, 70);
    expect(antes).toMatchObject({ estado: "CERRADA", correccionesPosteriores: [] });
    // Una diferencia de −$ 2.000 en efectivo sobre esa jornada, registrada por el servidor: entra en la jornada de mañana y se ve YA en la de origen.
    const registrada = await caja.casos.registrarDiferenciaDeJornadaCerrada(j.ctx(300), {
      claveDeIdempotencia: claveNueva(),
      sesionCorregidaId: j.sesionId,
      jornadaCorregida: j.fecha,
      medioDePagoId: m.medios.EFECTIVO,
      cuentaDeCobroId: null,
      importe: { moneda: "ARS", monto: "-2000.00" },
      motivo: "Faltante de la jornada cerrada",
    });
    expect(registrada.ok).toBe(true);
    const despues = await cargar(m, j, 310);
    expect(despues.correccionesPosteriores).toEqual([
      {
        id: registrada.ok ? registrada.valor.diferenciaId : "",
        importe: "-2000.00",
        cajaNombre: "Caja 1",
        medioTipo: "EFECTIVO",
        medioNombre: null,
        cuentaNombre: null,
        motivo: "Faltante de la jornada cerrada",
        registradoPor: CORREO,
        registradoEn: j.ctx(300).ahora.toISOString(),
      },
    ]);
    // Lo cerrado, idéntico: solo cambia la sección.
    expect({ ...despues, correccionesPosteriores: [] }).toEqual(antes);
  });

  it("aislamiento: la sucursal de otra empresa sale como el genérico, sin pistas, y una acción sin sesión de caja ni jornada tampoco escribe", async () => {
    const m = await mundo();
    const otra = await mundo();
    const j = await listo(m, [{ medio: "EFECTIVO", importe: "10.00" }]);
    const ajena = await cargarElCierre(d, j.ctx(50), otra.sucursal);
    expect(codigoDe(ajena)).toBe(GENERICO);
    expect(codigoDe(await empezarElCierre(d, j.ctx(50), otra.sucursal, entrada(j)))).toBe(GENERICO);
    // Un pedido con otra forma (la sucursal no se lee del pedido; un campo de más se descarta; uno de menos es el genérico).
    expect(codigoDe(await empezarElCierre(d, j.ctx(50), m.sucursal, {}))).toBe(GENERICO);
    expect(
      codigoDe(
        await empezarElCierre(d, j.ctx(50), m.sucursal, {
          fechaDeNegocio: j.fecha,
          sucursalId: otra.sucursal,
        }),
      ),
    ).toBe("OK");
    expect((await cargar(m, j)).estado).toBe("EN_AUDITORIA");
    // El registro solo tiene el módulo y el motivo interno de cada rechazo (DEC-PAN-122): ningún id de la empresa, la sucursal ni la jornada de nadie.
    expect(registrados.length).toBeGreaterThan(0);
    for (const linea of registrados)
      expect(linea).toMatch(/^\[rechazo\] modulo=cierre interno=[A-Z][A-Z0-9_]+$/);
  });

  it("ANULAR un ticket contra CERRAR el día, en las dos órdenes (SAL-F): anular antes de cerrar cambia lo que se vio y el cierre es «cambiaron» (con lo nuevo cierra); anular después de cerrar no toca el día ya cerrado", async () => {
    const reconocer = (visto: Awaited<ReturnType<typeof cargar>>) =>
      visto.controles
        .filter((c) => c.severidad === "RECONOCIBLE" && c.cantidad > 0)
        .map((c) => ({ modulo: c.modulo, clave: c.clave, texto: "Ya se habló con el cliente" }));
    const anular = (m: MundoDeCobro, j: JornadaLista) => {
      const ticket = tickets.tickets.get(j.origenes[1]?.id ?? "");
      if (ticket === undefined) throw new Error("no hay ticket para anular");
      ticket.total = "0.00";
    };

    // Orden 1: anular → cerrar. La pantalla vio $ 20,00 de diferencia; el ticket se anula; cerrar con lo que se vio es «cambiaron».
    const m1 = await mundo();
    const j1 = await listo(
      m1,
      [
        { medio: "TARJETA_CREDITO", cuenta: "terminal", importe: "18400.00" },
        { medio: "EFECTIVO", importe: "50.00", totalDelTicket: "30.00" },
      ],
      { conforme: true },
    );
    await dato(empezar(m1, j1));
    const visto1 = await cargar(m1, j1);
    anular(m1, j1);
    const cerrarConLoVisto = (m: MundoDeCobro, j: JornadaLista, huella: string, minutos: number) =>
      cerrarElDia(d, j.ctx(minutos), m.sucursal, {
        fechaDeNegocio: j.fecha,
        huellaVista: huella,
        reconocimientos: reconocer(visto1),
      });
    expect(codigoDe(await cerrarConLoVisto(m1, j1, visto1.huella, 61))).toBe(
      "CIERRE_CONTROLES_CAMBIARON",
    );
    const nuevo1 = await cargar(m1, j1, 62);
    expect(nuevo1.huella).not.toBe(visto1.huella);
    expect(nuevo1.conciliacion?.cobradoContraTicket.map((t) => t.diferencia)).toEqual(["50.00"]);
    expect(codigoDe(await cerrarConLoVisto(m1, j1, nuevo1.huella, 63))).toBe("OK");

    // Orden 2: cerrar → anular. El día ya cerrado conserva lo que se cerró; anular después no lo cambia.
    const m2 = await mundo();
    const j2 = await listo(
      m2,
      [
        { medio: "TARJETA_CREDITO", cuenta: "terminal", importe: "18400.00" },
        { medio: "EFECTIVO", importe: "50.00", totalDelTicket: "30.00" },
      ],
      { conforme: true },
    );
    await dato(empezar(m2, j2));
    const visto2 = await cargar(m2, j2);
    expect(
      codigoDe(
        await cerrarElDia(d, j2.ctx(64), m2.sucursal, {
          fechaDeNegocio: j2.fecha,
          huellaVista: visto2.huella,
          reconocimientos: reconocer(visto2),
        }),
      ),
    ).toBe("OK");
    anular(m2, j2);
    const cerrada = await cargar(m2, j2, 65);
    expect(cerrada.estado).toBe("CERRADA");
    expect(cerrada.huella).toBe(visto2.huella);
  });
});
