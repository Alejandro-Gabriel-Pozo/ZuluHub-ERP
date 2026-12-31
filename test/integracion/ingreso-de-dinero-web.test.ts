import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  abrirLaCaja,
  anularElIngresoDeDinero,
  cargarLosIngresosDeLasSesiones,
  cargarLosMediosDelIngreso,
  devolverElIngresoDeDinero,
  registrarElIngresoDeDinero,
  type DependenciasDeSesionDeCajaWeb,
} from "../../src/composicion/sesion-de-caja-web";
import { armarCaja, crearEntornoDeCaja, sumarPersona } from "./caja-configuracion-apoyo";
import {
  conAhora,
  crearMundoDeOperacion,
  instanteLocal,
  type MundoDeOperacion,
} from "./caja-operacion-apoyo";
import { personaId } from "../../src/primitivas/identificadores/marca";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";

/**
 * «Ingreso de dinero» (composición web) contra una base real y los roles reales: registrar plata sin ticket con su medio, concepto y quién pagó; que repetir (doble toque, reintento) no duplica; que sin
 * quién pagó no se escribe nada hasta confirmar; que anular es un registro espejo y repetirlo no anula dos veces; y que el permiso y la empresa los decide el servidor.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

const clave = (): string => randomUUID();

describe.skipIf(base === null)("pantalla «Ingreso de dinero» de la caja", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let d: DependenciasDeSesionDeCajaWeb;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 8);
    const caja = armarCaja(entorno);
    d = {
      casosDeUso: () => caja.casos,
      consultas: () => caja.consultas,
      consultasDeRubros: () => ({
        listarNombresDeRubros: () => Promise.resolve({ ok: true as const, valor: [] }),
      }),
      respuesta: { registrar: () => undefined },
    };
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const ctx = (m: MundoDeOperacion, minutos = 0) =>
    conAhora(m.ctx(), new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000));
  const filas = async <T extends Record<string, unknown>>(texto: string, parametros: unknown[]) =>
    (await dueno.query<T>(texto, parametros)).rows;
  const contar = async (tabla: string, m: MundoDeOperacion, extra = "") =>
    Number(
      (
        await filas<{ n: string }>(
          `select count(*) as n from ${tabla} where empresa_id = $1 ${extra}`,
          [m.empresa],
        )
      )[0]?.n,
    );
  const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? "OK" : (r.error?.codigo ?? "?");

  /** Una empresa con la caja abierta y el medio en efectivo. */
  const armar = async () => {
    const m = await crearMundoDeOperacion(entornoBase, dueno, armarCaja(entorno));
    await dueno.query(
      "insert into medio_de_pago (empresa_id, tipo) values ($1, 'EFECTIVO') on conflict do nothing",
      [m.empresa],
    );
    const efectivo = (
      await filas<{ id: string }>(
        "select id from medio_de_pago where empresa_id = $1 and tipo = 'EFECTIVO'",
        [m.empresa],
      )
    )[0]?.id as string;
    const abierta = await abrirLaCaja(d, ctx(m), m.sucursal, {
      claveDeIdempotencia: clave(),
      cajaId: m.cajaId,
      fondoInicial: "1000.00",
    });
    if (!abierta.ok) throw new Error(`no se pudo abrir: ${abierta.error.codigo}`);
    const pedido = (extra: Record<string, unknown> = {}) => ({
      claveDeIdempotencia: clave(),
      cajaId: m.cajaId,
      medioDePagoId: efectivo,
      cuentaDeCobroId: null,
      importe: "250.50",
      concepto: "Seña de una reserva",
      quienPago: "Persona de ejemplo",
      confirmaSinIdentificar: false,
      ...extra,
    });
    return { m, efectivo, pedido };
  };
  const esperado = async (m: MundoDeOperacion) =>
    (
      await filas<{ total: string }>(
        "select sum(importe)::text as total from movimiento_caja where empresa_id = $1",
        [m.empresa],
      )
    )[0]?.total;
  const nada = async (m: MundoDeOperacion) => {
    expect(await contar("movimiento_de_dinero", m)).toBe(0);
    expect(await contar("cobro", m)).toBe(0);
  };

  it("registra el ingreso con su cobro y su auditoría; el esperado sube; repetir la misma clave no duplica", async () => {
    const { m, pedido } = await armar();
    const unico = pedido();
    const a = await registrarElIngresoDeDinero(d, ctx(m, 5), unico);
    const b = await registrarElIngresoDeDinero(d, ctx(m, 6), unico);
    if (!a.ok || !b.ok) throw new Error(`${codigoDe(a)} ${codigoDe(b)}`);
    expect([a.dato.yaExistia, b.dato.yaExistia]).toEqual([false, true]);
    expect(b.dato.movimientoDeDineroId).toBe(a.dato.movimientoDeDineroId);
    expect(a.dato.sinIdentificar).toBe(false);
    expect(await contar("movimiento_de_dinero", m)).toBe(1);
    expect(await contar("cobro", m)).toBe(1);
    expect(
      await contar("auditoria_empresa", m, "and accion = 'INGRESO_DE_DINERO_REGISTRADO'"),
    ).toBe(1);
    expect(await esperado(m)).toBe("1250.50");
    const sesion = (
      await filas<{ id: string }>("select id from sesion_caja where empresa_id = $1", [m.empresa])
    )[0]?.id as string;
    const lista = await d.consultas().movimientosDeSesion(ctx(m, 7), { sesionId: sesion });
    expect(
      lista.ok && lista.valor.movimientos.map((x) => [x.nombre, x.importe.monto, x.ingreso]).sort(),
    ).toEqual([
      ["FONDO_INICIAL", "1000.00", null],
      [
        "INGRESO_DE_DINERO",
        "250.50",
        { concepto: "Seña de una reserva", quienPago: "Persona de ejemplo" },
      ],
    ]);
    // El rótulo no cambia ningún total: lo esperado por medio es el fondo más el ingreso.
    const resumen = await d.consultas().resumenDeSesion(ctx(m, 8), { sesionId: sesion });
    expect(resumen.ok && resumen.valor.lineas.map((l) => l.esperado?.monto)).toEqual(["1250.50"]);
  });

  it("CONCURRENCIA: dos envíos a la vez con la misma clave son UN ingreso", async () => {
    const { m, pedido } = await armar();
    const unico = pedido();
    const [a, b] = await Promise.all([
      registrarElIngresoDeDinero(d, ctx(m, 5), unico),
      registrarElIngresoDeDinero(d, ctx(m, 5), unico),
    ]);
    expect([codigoDe(a), codigoDe(b)]).toEqual(["OK", "OK"]);
    expect(await contar("movimiento_de_dinero", m)).toBe(1);
    expect(await esperado(m)).toBe("1250.50");
  });

  it("sin quién pagó no escribe nada y pide confirmar; confirmado entra «sin identificar» y queda la excepción", async () => {
    const { m, pedido } = await armar();
    const sin = await registrarElIngresoDeDinero(d, ctx(m, 5), pedido({ quienPago: "  " }));
    expect(codigoDe(sin)).toBe("CAJA_INGRESO_SIN_IDENTIFICAR");
    await nada(m);
    const confirmado = await registrarElIngresoDeDinero(
      d,
      ctx(m, 6),
      pedido({ quienPago: "", confirmaSinIdentificar: true }),
    );
    if (!confirmado.ok) throw new Error(codigoDe(confirmado));
    expect(confirmado.dato.sinIdentificar).toBe(true);
    expect(await contar("auditoria_empresa", m, "and accion = 'CONTROL_EXCEPCION'")).toBe(1);
  });

  it("anular: registro espejo, el esperado vuelve al fondo; repetir no anula dos veces; dos a la vez con distinta clave, una sola", async () => {
    const { m, pedido } = await armar();
    const hecho = await registrarElIngresoDeDinero(d, ctx(m, 5), pedido());
    if (!hecho.ok) throw new Error(codigoDe(hecho));
    const anular = (claveDeIdempotencia: string) =>
      anularElIngresoDeDinero(d, ctx(m, 10), {
        claveDeIdempotencia,
        movimientoDeDineroId: hecho.dato.movimientoDeDineroId,
        motivo: "Error de carga",
      });
    const [a, b] = await Promise.all([anular(clave()), anular(clave())]);
    expect([codigoDe(a), codigoDe(b)].sort()).toEqual(["CAJA_ACCION_NO_PERMITIDA", "OK"]);
    expect(await contar("movimiento_caja", m, "and clase = 'ANULACION'")).toBe(1);
    expect(await esperado(m)).toBe("1000.00");

    const otro = await registrarElIngresoDeDinero(d, ctx(m, 11), pedido());
    if (!otro.ok) throw new Error(codigoDe(otro));
    const unica = clave();
    const repetible = () =>
      anularElIngresoDeDinero(d, ctx(m, 12), {
        claveDeIdempotencia: unica,
        movimientoDeDineroId: otro.dato.movimientoDeDineroId,
        motivo: "Error de carga",
      });
    const primera = await repetible();
    const segunda = await repetible();
    expect([primera.ok && primera.dato.yaExistia, segunda.ok && segunda.dato.yaExistia]).toEqual([
      false,
      true,
    ]);
    expect(await contar("movimiento_caja", m, "and clase = 'ANULACION'")).toBe(2);
  });

  it("devolver con la caja en cierre responde con su motivo (no queda como inesperado) y no escribe nada", async () => {
    const { m, efectivo, pedido } = await armar();
    const hecho = await registrarElIngresoDeDinero(d, ctx(m, 5), pedido());
    if (!hecho.ok) throw new Error(JSON.stringify(hecho.error));
    const sesion = (
      await filas<{ id: string }>("select id from sesion_caja where empresa_id = $1", [m.empresa])
    )[0]?.id as string;
    const cierre = await d.casosDeUso().iniciarCierre(ctx(m, 6), { sesionId: sesion });
    expect(cierre.ok).toBe(true);
    const antes = await contar("movimiento_caja", m);
    const r = await devolverElIngresoDeDinero(d, ctx(m, 7), {
      claveDeIdempotencia: randomUUID(),
      ingresoId: hecho.dato.movimientoDeDineroId,
      cajaId: m.cajaId,
      medioDePagoId: efectivo,
      cuentaDeCobroId: null,
      importe: "100.00",
      motivo: "Se devuelve",
    });
    expect(codigoDe(r)).toBe("VENTAS_CAJA_EN_CIERRE");
    expect(await contar("movimiento_caja", m)).toBe(antes);
  });

  it("PERMISOS y empresas: el operador con alcance registra, sin alcance no; otra empresa no usa esta caja ni anula este ingreso", async () => {
    const { m, pedido } = await armar();
    const sinAlcance = await sumarPersona(dueno, m, "OPERADOR", false);
    const rechazado = await registrarElIngresoDeDinero(
      d,
      conAhora(sinAlcance(), ctx(m, 5).ahora),
      pedido(),
    );
    expect(rechazado.ok).toBe(false);
    await nada(m);
    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    const hecho = await registrarElIngresoDeDinero(
      d,
      conAhora(operador(), ctx(m, 5).ahora),
      pedido(),
    );
    if (!hecho.ok) throw new Error(codigoDe(hecho));

    const ajena = await armar();
    const conCajaAjena = await registrarElIngresoDeDinero(d, ctx(ajena.m, 6), pedido());
    expect(codigoDe(conCajaAjena)).toBe("CAJA_ACCION_NO_PERMITIDA");
    const anulaAjeno = await anularElIngresoDeDinero(d, ctx(ajena.m, 7), {
      claveDeIdempotencia: clave(),
      movimientoDeDineroId: hecho.dato.movimientoDeDineroId,
      motivo: "De otra empresa",
    });
    expect(codigoDe(anulaAjeno)).toBe("CAJA_ACCION_NO_PERMITIDA");
    expect(await contar("movimiento_caja", m, "and clase = 'ANULACION'")).toBe(0);
  });

  /** Un ingreso de 250.50 en efectivo ya registrado, su sesión y el pedido de devolverlo. */
  const conIngreso = async () => {
    const armado = await armar();
    const hecho = await registrarElIngresoDeDinero(d, ctx(armado.m, 5), armado.pedido());
    if (!hecho.ok) throw new Error(codigoDe(hecho));
    const ingresoId = hecho.dato.movimientoDeDineroId;
    const sesion = (
      await filas<{ id: string }>("select id from sesion_caja where empresa_id = $1", [
        armado.m.empresa,
      ])
    )[0]?.id as string;
    const devolucion = (extra: Record<string, unknown> = {}) => ({
      claveDeIdempotencia: clave(),
      cajaId: armado.m.cajaId,
      ingresoId,
      medioDePagoId: armado.efectivo,
      cuentaDeCobroId: null,
      importe: "200.00",
      motivo: "Canceló la visita",
      ...extra,
    });
    const devuelto = async () => {
      const leido = await cargarLosIngresosDeLasSesiones(d, ctx(armado.m, 20), [sesion]);
      if (!leido.ok) throw new Error(codigoDe(leido));
      return leido.dato[sesion]?.find((x) => x.id === ingresoId)?.devuelto.monto;
    };
    const salidas = () => contar("movimiento_de_dinero", armado.m, "and devuelve_a is not null");
    return { ...armado, sesion, ingresoId, devolucion, devuelto, salidas };
  };

  it("devolver: sale del efectivo, la lista muestra lo devuelto; repetir la misma clave (también a la vez) no devuelve dos veces; anulada la devolución deja de contar", async () => {
    const { m, devolucion, devuelto, salidas } = await conIngreso();
    const unico = devolucion();
    const [a, b] = await Promise.all([
      devolverElIngresoDeDinero(d, ctx(m, 10), unico),
      devolverElIngresoDeDinero(d, ctx(m, 10), unico),
    ]);
    const c = await devolverElIngresoDeDinero(d, ctx(m, 11), unico);
    expect([codigoDe(a), codigoDe(b), codigoDe(c)]).toEqual(["OK", "OK", "OK"]);
    expect(c.ok && c.dato.yaExistia).toBe(true);
    expect(await salidas()).toBe(1);
    expect(await esperado(m)).toBe("1050.50");
    expect(await devuelto()).toBe("200.00");

    const id = (
      await filas<{ id: string }>(
        "select id from movimiento_de_dinero where empresa_id = $1 and devuelve_a is not null",
        [m.empresa],
      )
    )[0]?.id as string;
    const anulada = await armarCaja(entorno).casos.anularDevolucion(ctx(m, 12), {
      claveDeIdempotencia: clave(),
      devolucionId: id,
      motivo: "No correspondía",
    });
    expect(anulada.ok).toBe(true);
    expect(await devuelto()).toBe("0.00");
  });

  it("CONCURRENCIA: dos devoluciones distintas a la vez que juntas pasan lo cobrado: entra una sola", async () => {
    const { m, devolucion, devuelto, salidas } = await conIngreso();
    const [a, b] = await Promise.all([
      devolverElIngresoDeDinero(d, ctx(m, 10), devolucion()),
      devolverElIngresoDeDinero(d, ctx(m, 10), devolucion()),
    ]);
    expect([codigoDe(a), codigoDe(b)].sort()).toEqual(["CAJA_DEVOLUCION_SUPERA_LO_COBRADO", "OK"]);
    expect(await salidas()).toBe(1);
    // Nada a medias: la que perdió no dejó egreso de caja ni auditoría.
    expect(await contar("movimiento_caja", m, "and importe < 0")).toBe(1);
    expect(await contar("auditoria_empresa", m, "and accion = 'INGRESO_DE_DINERO_DEVUELTO'")).toBe(
      1,
    );
    expect(await devuelto()).toBe("200.00");
    expect(await esperado(m)).toBe("1050.50");
  });

  it("devolver: el operador y otra empresa son rechazados sin escribir; el importe mal escrito tampoco entra", async () => {
    const { m, devolucion, salidas } = await conIngreso();
    const operador = await sumarPersona(dueno, m, "OPERADOR", true);
    const delOperador = await devolverElIngresoDeDinero(
      d,
      conAhora(operador(), ctx(m, 10).ahora),
      devolucion(),
    );
    expect(delOperador.ok).toBe(false);
    const ajena = await armar();
    const deOtra = await devolverElIngresoDeDinero(d, ctx(ajena.m, 11), devolucion());
    expect(codigoDe(deOtra)).toBe("CAJA_ACCION_NO_PERMITIDA");
    for (const importe of ["-5.00", "0", "1,50", 200]) {
      const mal = await devolverElIngresoDeDinero(d, ctx(m, 12), devolucion({ importe }));
      expect(mal.ok).toBe(false);
    }
    expect(await salidas()).toBe(0);
    expect(await esperado(m)).toBe("1250.50");
  });

  it("devolver sin efectivo suficiente en la caja: avisa con cuánto quedaría y no escribe", async () => {
    const { m, sesion, devolucion, salidas } = await conIngreso();
    const retiro = await d.casosDeUso().registrarMovimientoManual(ctx(m, 9), {
      claveDeIdempotencia: clave(),
      sesionId: sesion,
      sentido: "EGRESO",
      importe: { moneda: "ARS", monto: "1100.00" },
      motivo: "Retiro a caja fuerte",
    });
    expect(retiro.ok).toBe(true);
    const r = await devolverElIngresoDeDinero(d, ctx(m, 10), devolucion());
    expect(codigoDe(r)).toBe("CAJA_EFECTIVO_NEGATIVO_AVISA");
    expect(await salidas()).toBe(0);
  });

  it("la lista de la sesión: del más reciente al más antiguo, con medio, concepto y quién; el anulado marcado; otra empresa no la ve", async () => {
    const { m, pedido } = await armar();
    const primero = await registrarElIngresoDeDinero(d, ctx(m, 5), pedido());
    const segundo = await registrarElIngresoDeDinero(
      d,
      ctx(m, 6),
      pedido({ importe: "10.00", concepto: "", quienPago: "", confirmaSinIdentificar: true }),
    );
    if (!primero.ok || !segundo.ok) throw new Error("no registró");
    const anulado = await anularElIngresoDeDinero(d, ctx(m, 7), {
      claveDeIdempotencia: clave(),
      movimientoDeDineroId: primero.dato.movimientoDeDineroId,
      motivo: "Error de carga",
    });
    expect(anulado.ok).toBe(true);
    const sesion = (
      await filas<{ id: string }>("select id from sesion_caja where empresa_id = $1", [m.empresa])
    )[0]?.id as string;
    const leido = await cargarLosIngresosDeLasSesiones(d, ctx(m, 8), [sesion]);
    if (!leido.ok) throw new Error(codigoDe(leido));
    expect(leido.dato[sesion]).toEqual([
      {
        id: segundo.dato.movimientoDeDineroId,
        importe: { moneda: "ARS", monto: "10.00" },
        concepto: null,
        quienPago: null,
        anulado: false,
        propioDeHoy: true,
        deReserva: false,
        deCuentaCorriente: false,
        devuelto: { moneda: "ARS", monto: "0.00" },
        medios: [{ medioTipo: "EFECTIVO", medioNombre: null, cuentaNombre: null }],
      },
      {
        id: primero.dato.movimientoDeDineroId,
        importe: { moneda: "ARS", monto: "250.50" },
        concepto: "Seña de una reserva",
        quienPago: "Persona de ejemplo",
        anulado: true,
        propioDeHoy: true,
        deReserva: false,
        deCuentaCorriente: false,
        devuelto: { moneda: "ARS", monto: "0.00" },
        medios: [{ medioTipo: "EFECTIVO", medioNombre: null, cuentaNombre: null }],
      },
    ]);
    const ajena = await armar();
    const deOtra = await cargarLosIngresosDeLasSesiones(d, ctx(ajena.m, 9), [sesion]);
    expect(deOtra.ok).toBe(false);
    const sinSesiones = await cargarLosIngresosDeLasSesiones(d, ctx(m, 9), []);
    expect(sinSesiones.ok && sinSesiones.dato).toEqual({});
  });

  it("concepto y nombre con signos llegan tal cual como texto y no cambian los totales; una persona sin rol no recibe ni el concepto ni el nombre en ninguna lectura", async () => {
    const { m, pedido } = await armar();
    const concepto = "Leña & 'cía' (50%) #3";
    const quien = "María O'Brien-Vasco (h.)";
    const hecho = await registrarElIngresoDeDinero(
      d,
      ctx(m, 5),
      pedido({ concepto, quienPago: quien }),
    );
    if (!hecho.ok) throw new Error(codigoDe(hecho));
    const sesion = (
      await filas<{ id: string }>("select id from sesion_caja where empresa_id = $1", [m.empresa])
    )[0]?.id as string;
    const lista = await d.consultas().movimientosDeSesion(ctx(m, 6), { sesionId: sesion });
    expect(lista.ok && lista.valor.movimientos.find((x) => x.ingreso !== null)?.ingreso).toEqual({
      concepto,
      quienPago: quien,
    });
    expect(await esperado(m)).toBe("1250.50");

    // Sin membresía en la empresa no hay rol, así que no hay `cajas.ver`: ninguna de las lecturas que alimentan las dos pantallas devuelve los datos.
    const sinRol = { ...ctx(m, 7), personaId: personaId(randomUUID()) };
    const fecha = (
      await filas<{ fecha: string }>(
        "select fecha_negocio::text as fecha from sesion_caja where id = $1",
        [sesion],
      )
    )[0]?.fecha as string;
    const lecturas = [
      await d.consultas().movimientosDeSesion(sinRol, { sesionId: sesion }),
      await armarCaja(entorno).consultas.cobrosDeLaJornada(sinRol, {
        sucursalId: m.sucursal,
        fechaDeNegocio: fecha,
      }),
      await cargarLosIngresosDeLasSesiones(d, sinRol, [sesion]),
    ];
    for (const lectura of lecturas) {
      expect(lectura.ok).toBe(false);
      expect(JSON.stringify(lectura)).not.toContain("Leña");
      expect(JSON.stringify(lectura)).not.toContain("Vasco");
    }
  });

  it("un pedido mal formado es el genérico y no escribe; los medios que se ofrecen son los activos de la empresa", async () => {
    const { m, efectivo, pedido } = await armar();
    for (const malo of [
      pedido({ importe: "-5" }),
      pedido({ importe: "0" }),
      pedido({ medioDePagoId: "no-es-un-id" }),
      { ...pedido(), confirmaSinIdentificar: "si" },
    ]) {
      expect(codigoDe(await registrarElIngresoDeDinero(d, ctx(m, 5), malo))).toBe(
        "CAJA_ACCION_NO_PERMITIDA",
      );
    }
    await nada(m);
    const medios = await cargarLosMediosDelIngreso(d, ctx(m, 6), m.sucursal);
    expect(medios.ok && medios.dato.map((x) => x.medioDePagoId)).toContain(efectivo);
  });
});
