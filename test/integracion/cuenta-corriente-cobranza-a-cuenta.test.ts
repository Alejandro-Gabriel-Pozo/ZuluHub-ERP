import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { ticketsPorCobranzaDeLaComposicion } from "../../src/composicion/cierre-de-caja";
import { crearConsultasDeCaja } from "../../src/modulos/caja/publico";
import { crearCajaParaCuentaCorriente } from "../../src/composicion/caja-para-cuenta-corriente";
import { crearCobranzaACuenta } from "../../src/composicion/cobranza-a-cuenta";
import { crearLecturaDeOrigenesDeCobros } from "../../src/composicion/origenes-de-cobros";
import {
  cobrarAlClienteEnTx,
  type DestinoDelCobro,
  type TxDeCobranzaACuenta,
} from "../../src/modulos/cuenta_corriente/publico";
import { registrarAsientoEnTx } from "../../src/modulos/saldos_de_partes/publico";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { fechaCivilDesdeTexto } from "../../src/primitivas/tiempo/fecha-civil";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { Transacciones } from "../../src/puertos/transacciones";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { HUELLA, claveNueva } from "./caja-apoyo";
import { casosDelCobroDeFactura } from "./cuenta-corriente-cobro-de-factura-casos";
import { casosDeLasReferencias } from "./cuenta-corriente-referencias-casos";
import { cuitUnico, sufijoUnico } from "./unicos";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  cuentaConLinea,
  montarVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";
import {
  armarFacturasDeLosTickets,
  ventasDeLosCobrosDeLaComposicion,
} from "../../src/composicion/ventas-de-los-cobros";

/**
 * T1b (brief PR-CCB-1; CC-010 del dueño a 015; DEC-CCL-011 a 014): la cobranza a cuenta del cliente y su saldo a favor, con una base real y por la composición. Cubre el reparto (lo más antiguo primero,
 * parcial, exacto y con excedente a favor), la exactitud (Σ medios = total = imputado + a favor), la IDEMPOTENCIA (la misma clave en serie y a la vez), la CONCURRENCIA (dos cobranzas del mismo
 * cliente que juntas pasan la deuda: nunca se imputa de más; aplicar el mismo crédito dos veces a la vez), la atomicidad, aplicar y deshacer, la SEÑA que no se aplica a mano, anular (espejo en el
 * libro y en la caja; bloqueada si el crédito se aplicó; el piso de efectivo), la CERRADURA Caja↔libro (Caja no anula ni devuelve ese ingreso por su puerta, con la violación inyectada: sin el
 * puerto, falla cerrado), los permisos y el aislamiento.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("cuenta corriente: cobranza a cuenta y saldo a favor (T1b)", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  let otra: EscenarioDeVentas;
  let casos: ReturnType<typeof crearCobranzaACuenta>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 16, cuentaCorriente: true });
    e = await m.escenario();
    otra = await m.escenario();
    casos = crearCobranzaACuenta({
      transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
      reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
    });
  });
  afterAll(async () => {
    if (base === null) return;
    await m.cerrar();
  });

  /** Un cliente identificado (con rol de cliente) y, si se pide, con ficha de cuenta. */
  const cliente = async (
    de: EscenarioDeVentas = e,
    o: Partial<{ ficha: boolean; atajo: boolean; rol: boolean }> = {},
  ): Promise<string> => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por, es_atajo)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5, $6)`,
      [
        id,
        de.empresa,
        `Cliente ${sufijoUnico()}`,
        cuitUnico(),
        de.gerente.personaId,
        o.atajo === true,
      ],
    );
    if (o.rol !== false) {
      await m.dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
        [de.empresa, id],
      );
    }
    if (o.ficha !== false && o.rol !== false) {
      await m.dueno.query(
        `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
         values ($1, $2, 30, '100000.00', $3, $4, $5)`,
        [de.empresa, id, claveNueva(), HUELLA, de.gerente.personaId],
      );
    }
    return id;
  };
  /** Un ticket de $1000 a la cuenta del cliente (un cargo del libro); devuelve el id del asiento del cargo. */
  const deuda = async (clienteId: string, de: EscenarioDeVentas = e): Promise<string> => {
    const { cuenta } = await cuentaConLinea(m, de, de.gerente);
    const t = valorDe(
      await m.casos.cerrarCuenta(de.gerente, {
        cuentaId: cuenta,
        ejemplarId: nuevoId(),
        clienteId,
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
      }),
    );
    return (
      await m.filas<{ id: string }>(
        "select id from asiento_de_saldo where origen_tipo = 'ventas.ticket' and origen_id = $1 and anula_a is null",
        [t.ticketId],
      )
    )[0]?.id as string;
  };
  const pesos = (monto: string) => ({ moneda: "ARS", monto });
  const cajas = new Map<string, Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>>();
  const cobrar = async (
    clienteId: string,
    montos: readonly string[],
    o: Partial<{
      clave: string;
      de: EscenarioDeVentas;
      caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
    }> = {},
    contexto = (o.de ?? e).gerente,
  ) => {
    const de = o.de ?? e;
    // Sin caja pedida, la de siempre del escenario (abrir una caja escribe: no se abre en medio de una «foto»).
    let caja = o.caja ?? cajas.get(de.empresa);
    if (caja === undefined) {
      caja = await m.cajaAbierta(de, { fondo: "0.00" });
      cajas.set(de.empresa, caja);
    }
    return casos.cobrarACuenta(contexto, {
      claveDeIdempotencia: o.clave ?? nuevaClave(),
      clienteId,
      cajaId: caja.cajaId,
      cobros: montos.map((monto, i) => ({
        medioDePagoId: (i === 0 ? caja.medios.EFECTIVO : caja.medios.TRANSFERENCIA) as string,
        cuentaDeCobroId: null,
        importe: pesos(monto),
      })),
    });
  };
  const pendiente = async (cargoId: string): Promise<string> =>
    (
      await m.filas<{ p: string }>(
        "select (tope - importe_imputado)::text as p from saldo_de_asiento where asiento_id = $1",
        [cargoId],
      )
    )[0]?.p as string;
  const saldo = async (clienteId: string): Promise<string> =>
    (
      await m.filas<{ s: string }>(
        "select coalesce(sum(importe), 0)::text as s from asiento_de_saldo where parte_id = $1 and sentido = 'A_COBRAR'",
        [clienteId],
      )
    )[0]?.s as string;
  const asientosDe = (clienteId: string) =>
    m.filas<{ clase: string; importe: string; naturaleza: string }>(
      "select clase, importe::text as importe, naturaleza from asiento_de_saldo where parte_id = $1 and origen_tipo = 'caja.movimiento_de_dinero' order by registrado_en, origen_orden",
      [clienteId],
    );
  const ingresos = (de: EscenarioDeVentas) =>
    m.contar(
      "select count(*) as n from movimiento_de_dinero where empresa_id = $1 and sentido = 'ENTRADA'",
      [de.empresa],
    );
  const foto = async (de: EscenarioDeVentas) =>
    JSON.stringify({
      caja: await m.filas("select * from movimiento_caja where empresa_id = $1 order by id", [
        de.empresa,
      ]),
      actos: await m.filas("select * from movimiento_de_dinero where empresa_id = $1 order by id", [
        de.empresa,
      ]),
      asientos: await m.filas("select * from asiento_de_saldo where empresa_id = $1 order by id", [
        de.empresa,
      ]),
      imputaciones: await m.filas(
        "select * from imputacion_de_saldo where empresa_id = $1 order by id",
        [de.empresa],
      ),
    });

  /** Un ticket a cuenta y el pedido para cobrarlo entero en el mostrador. */
  const ticketACuenta = async () => {
    const c = await cliente();
    const { cuenta } = await cuentaConLinea(m, e, e.gerente);
    const t = valorDe(
      await m.casos.cerrarCuenta(e.gerente, {
        cuentaId: cuenta,
        ejemplarId: nuevoId(),
        clienteId: c,
        totalEsperado: pesos("1000.00"),
      }),
    );
    const caja = await m.cajaAbierta(e, { fondo: "0.00" });
    const cobrarTicket = () =>
      m.casos.cobrar(e.gerente, {
        claveIdempotencia: nuevaClave(),
        ticketId: t.ticketId,
        ejemplarId: t.ejemplarId,
        cajaId: caja.cajaId,
        cobros: [
          {
            medioDePagoId: caja.medios["EFECTIVO"] as string,
            cuentaDeCobroId: null,
            importe: pesos("1000.00"),
          },
        ],
      });
    return { c, t, caja, cobrarTicket };
  };

  it.each(["1000.00", "400.00"])(
    "una venta a cuenta con $%s ya pagados desde la cuenta no se cobra otra vez por el ticket: motivo propio, también al repetir, y nada cambia",
    async (pagado) => {
      const { c, caja, cobrarTicket } = await ticketACuenta();
      valorDe(await cobrar(c, [pagado], { caja }));
      const antes = await foto(e);
      for (const r of [await cobrarTicket(), await cobrarTicket()]) {
        expect(r).toEqual({ ok: false, error: "VENTA_CON_PAGOS_EN_CUENTA" });
      }
      expect(await foto(e)).toBe(antes);
    },
  );

  it("cobrar el ticket y cobrar la cuenta A LA VEZ: la deuda se paga una sola vez y ninguno ve un error de la base", async () => {
    for (let ronda = 0; ronda < 3; ronda++) {
      const { c, t, caja, cobrarTicket } = await ticketACuenta();
      m.armarBarrera(2);
      const [porTicket, porCuenta] = await Promise.all([
        cobrarTicket(),
        cobrar(c, ["1000.00"], { caja }),
      ]).finally(m.soltarBarrera);
      expect(porCuenta.ok, `ronda ${ronda}`).toBe(true);
      if (!porTicket.ok) {
        expect(porTicket.error).toBe("VENTA_CON_PAGOS_EN_CUENTA");
      }
      const aplicado = await m.filas<{ p: string }>(
        "select s.importe_imputado::text as p from saldo_de_asiento s join asiento_de_saldo a on a.id = s.asiento_id where a.origen_tipo = 'ventas.ticket' and a.origen_id = $1",
        [t.ticketId],
      );
      expect(aplicado).toEqual([{ p: "1000.00" }]);
    }
  });

  it("DE QUÉ ES cada cobro (hoja 7, punto 3): el cobro a cuenta nombra TODOS los tickets a los que se aplicó, en orden; otra empresa no ve nada", async () => {
    const leer = crearLecturaDeOrigenesDeCobros({
      transacciones: () => m.entorno as never,
      reglas: m.reglas,
    });
    const c = await cliente();
    await deuda(c);
    await deuda(c);
    const caja = await m.cajaAbierta(e, { fondo: "0.00" });
    const aDos = valorDe(await cobrar(c, ["1500.00"], { caja }));
    const sinDeuda = await cliente();
    const aNada = valorDe(await cobrar(sinDeuda, ["200.00"], { caja }));
    const origenes = [aDos, aNada].map((r) => ({
      tipo: "caja.movimiento_de_dinero",
      id: r.ingresoId,
    }));
    const leido = valorDe(await leer(e.gerente, origenes));
    expect(leido.puedeVerTickets).toBe(true);
    const numeros = (
      await m.filas<{ numero: number }>(
        "select numero from ticket where empresa_id = $1 order by numero desc limit 2",
        [e.empresa],
      )
    )
      .map((t) => t.numero)
      .reverse();
    expect(leido.porOrigen.get(aDos.ingresoId)?.aCuenta).toBe(true);
    expect(leido.porOrigen.get(aDos.ingresoId)?.tickets.map((t) => t.numero)).toEqual(numeros);
    expect(leido.porOrigen.get(aNada.ingresoId)).toEqual({
      aCuenta: true,
      tickets: [],
      facturas: [],
    });
    // Un ingreso cualquiera (sin asiento) no es un cobro a cuenta: no figura.
    const suelto = [{ tipo: "caja.movimiento_de_dinero", id: nuevoId() }];
    expect(valorDe(await leer(e.gerente, suelto)).porOrigen.size).toBe(0);
    const otra = await m.escenario();
    expect(valorDe(await leer(otra.gerente, origenes)).porOrigen.size).toBe(0);
  });

  it("la planilla de cobros de caja dice de cada ticket a cuenta lo mismo que «Tickets del día»: saldado con plata es «Cobrado», lo que todavía debe sigue «Por cobrar»", async () => {
    const c = await cliente();
    await deuda(c);
    await deuda(c);
    await deuda(c);
    const caja = await m.cajaAbierta(e, { fondo: "0.00" });
    const r = valorDe(await cobrar(c, ["2500.00"], { caja }));
    const cobros = await m.filas<{ movimiento_id: string }>(
      "select movimiento_id from cobro where origen_id = $1",
      [r.ingresoId],
    );
    const cobroId = cobros[0]?.movimiento_id as string;
    const leido = valorDe(
      await m.entorno.ejecutar({ contexto: e.gerente }, async (tx) => ({
        ok: true as const,
        valor: await ventasDeLosCobrosDeLaComposicion.deLosCobros(
          { ...tx, facturasDeLosTickets: armarFacturasDeLosTickets(tx.db) },
          e.gerente.empresaId,
          [{ cobroId, origen: { tipo: "caja.movimiento_de_dinero", id: r.ingresoId } }],
        ),
      })),
    );
    expect(leido.get(cobroId)?.tickets.map((t) => [t.estado, t.saldadoCon])).toEqual([
      ["EMITIDO", ["COBRADO"]],
      ["EMITIDO", ["COBRADO"]],
      ["EMITIDO", []],
    ]);
  });

  it("REPARTO: con dos cargos de 1.000, cobrar 1.300 salda el más antiguo y deja 300 al otro; 2.500 salda los dos y deja 500 a favor; 500 es un cobro parcial", async () => {
    const c1 = await cliente();
    const [viejo, nuevo] = [await deuda(c1), await deuda(c1)];
    const r = valorDe(await cobrar(c1, ["1300.00"]));
    expect(r).toMatchObject({
      total: pesos("1300.00"),
      imputado: pesos("1300.00"),
      aFavor: pesos("0.00"),
      yaExistia: false,
    });
    expect(r.imputaciones).toEqual([
      { cargoId: viejo, importe: pesos("1000.00") },
      { cargoId: nuevo, importe: pesos("300.00") },
    ]);
    expect([await pendiente(viejo), await pendiente(nuevo)]).toEqual(["0.00", "700.00"]);

    const c2 = await cliente();
    await deuda(c2);
    await deuda(c2);
    // Dos medios: Σ medios = total = imputado + a favor.
    const s = valorDe(await cobrar(c2, ["2000.00", "500.00"]));
    expect(s).toMatchObject({
      total: pesos("2500.00"),
      imputado: pesos("2000.00"),
      aFavor: pesos("500.00"),
    });
    expect(await asientosDe(c2)).toEqual([
      { clase: "COBRANZA", importe: "-2000.00", naturaleza: "ORIGINAL" },
      { clase: "CREDITO_A_FAVOR", importe: "-500.00", naturaleza: "ORIGINAL" },
    ]);
    expect(await saldo(c2)).toBe("-500.00");

    const c3 = await cliente();
    const unico = await deuda(c3);
    expect(valorDe(await cobrar(c3, ["500.00"])).imputado).toEqual(pesos("500.00"));
    expect(await pendiente(unico)).toBe("500.00");
  });

  it("SIN DEUDA Y SIN FICHA: a un cliente identificado se le puede cobrar y todo queda a su favor (CC-015 del dueño); sin identificar se rechaza sin escribir", async () => {
    const c = await cliente(e, { ficha: false });
    expect(valorDe(await cobrar(c, ["800.00"]))).toMatchObject({
      imputado: pesos("0.00"),
      aFavor: pesos("800.00"),
    });
    expect(await saldo(c)).toBe("-800.00");
    const antes = await foto(e);
    for (const malo of [await cliente(e, { atajo: true }), await cliente(e, { rol: false })]) {
      expect(await cobrar(malo, ["100.00"])).toEqual({
        ok: false,
        error: "CLIENTE_NO_IDENTIFICADO",
      });
    }
    expect(await cobrar(randomUUID(), ["100.00"])).toEqual({
      ok: false,
      error: "CLIENTE_NO_ENCONTRADO",
    });
    expect(await foto(e)).toBe(antes);
  });

  it("DESACTIVADO (DEC-CCL-056): paga lo que debe y sigue desactivado; ni un peso de más, ni seña de saldo a favor, y repetir no cobra dos veces", async () => {
    const c = await cliente();
    const cargo = await deuda(c);
    await m.dueno.query("update parte set estado = 'INACTIVA' where id = $1", [c]);
    // De más: se rechaza entero, sin ingreso ni asiento.
    const antes = await foto(e);
    expect(await cobrar(c, ["1200.00"])).toEqual({
      ok: false,
      error: "IMPORTE_SUPERA_LO_ADEUDADO",
    });
    expect(await foto(e)).toBe(antes);
    const clave = nuevaClave();
    expect(valorDe(await cobrar(c, ["400.00"], { clave })).imputado).toEqual(pesos("400.00"));
    expect(valorDe(await cobrar(c, ["400.00"], { clave })).yaExistia).toBe(true);
    expect(await pendiente(cargo)).toBe("600.00");
    expect(await saldo(c)).toBe("600.00");
    expect(
      (await m.filas<{ estado: string }>("select estado from parte where id = $1", [c]))[0]?.estado,
    ).toBe("INACTIVA");
  });

  it("DESACTIVADO y CONCURRENCIA: dos cajas le cobran todo a la vez: entra una sola y no queda saldo a favor", async () => {
    const c = await cliente();
    await deuda(c);
    await m.dueno.query("update parte set estado = 'INACTIVA' where id = $1", [c]);
    const antes = await ingresos(e);
    const [a, b] = await Promise.all([cobrar(c, ["1000.00"]), cobrar(c, ["1000.00"])]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(await ingresos(e)).toBe(antes + 1);
    expect(await saldo(c)).toBe("0.00");
  });

  it("IDEMPOTENCIA: la misma cobranza dos veces deja un solo ingreso, un asiento por clase y una imputación", async () => {
    const c = await cliente();
    await deuda(c);
    const caja = await m.cajaAbierta(e);
    const clave = nuevaClave();
    const primera = valorDe(await cobrar(c, ["1500.00"], { clave, caja }));
    const antes = await foto(e);
    const segunda = valorDe(await cobrar(c, ["1500.00"], { clave, caja }));
    expect(segunda).toEqual({ ...primera, yaExistia: true });
    expect(await foto(e)).toBe(antes);
    // El doble clic: dos a la vez con otra clave nueva dejan UNA cobranza.
    const otraClave = nuevaClave();
    const c2 = await cliente();
    const [x, y] = await Promise.all([
      cobrar(c2, ["300.00"], { clave: otraClave, caja }),
      cobrar(c2, ["300.00"], { clave: otraClave, caja }),
    ]);
    expect(x.ok && y.ok, JSON.stringify({ x, y })).toBe(true);
    expect(await asientosDe(c2)).toHaveLength(1);
    // La misma clave con otro importe: CLAVE_REUTILIZADA, sin escribir.
    const quieto = await foto(e);
    expect(await cobrar(c, ["1499.00"], { clave, caja })).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    expect(await foto(e)).toBe(quieto);
  });

  it("CONCURRENCIA: dos cobranzas del mismo cliente a la vez que juntas pasan la deuda: se imputa la deuda una sola vez y el resto queda a favor; ningún cargo queda en negativo", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      const c = await cliente();
      const cargo = await deuda(c);
      const caja = await m.cajaAbierta(e);
      const [a, b] = await Promise.all([
        cobrar(c, ["700.00"], { caja }),
        cobrar(c, ["700.00"], { caja }),
      ]);
      expect(a.ok && b.ok, JSON.stringify({ a, b })).toBe(true);
      expect(await pendiente(cargo)).toBe("0.00");
      expect(await saldo(c)).toBe("-400.00");
    }
  });

  /** Un cargo de $`monto` de la sucursal que se pida (un asiento directo en el libro, como el que dejaría una venta de esa sucursal). */
  const deudaEn = async (clienteId: string, sucursal: string, monto: string): Promise<string> =>
    valorDe(
      await (m.entorno as unknown as Transacciones<TxDeApp>).ejecutar(
        { contexto: e.gerente },
        (tx) =>
          registrarAsientoEnTx(tx, e.gerente, {
            parteId: clienteId,
            sentido: "A_COBRAR",
            clase: "CARGO_DE_VENTA_A_CUENTA",
            importe: importeDesdeTexto(ARS, monto),
            origen: { tipo: "reservas.prueba", id: randomUUID(), orden: 1 },
            venceEl: null,
            clave: randomUUID(),
            hechoEn: e.gerente.ahora,
            distribucion: [{ centroDeCosto: sucursal, importe: importeDesdeTexto(ARS, monto) }],
          }),
      ),
    ).asientoId;
  /** «Cobrar deuda» con el operador, que solo ve la sucursal principal. */
  const cobrarDeuda = async (
    clienteId: string,
    monto: string,
    o: Partial<{ primero: readonly string[]; clave: string; contexto: ContextoOperativo }> = {},
  ) => {
    let caja = cajas.get(e.empresa);
    if (caja === undefined) {
      caja = await m.cajaAbierta(e, { fondo: "0.00" });
      cajas.set(e.empresa, caja);
    }
    return casos.cobrarDeuda(o.contexto ?? e.operador, {
      claveDeIdempotencia: o.clave ?? nuevaClave(),
      clienteId,
      cajaId: caja.cajaId,
      cobros: [
        {
          medioDePagoId: caja.medios.EFECTIVO as string,
          cuentaDeCobroId: null,
          importe: pesos(monto),
        },
      ],
      ...(o.primero === undefined ? {} : { primero: o.primero }),
    });
  };

  it("COBRAR DEUDA: cobra solo lo de las sucursales que ve quien cobra, primero lo marcado, y la otra deuda queda intacta; «Cobrar a cuenta» no cambia", async () => {
    const c = await cliente();
    const deOtraSucursal = await deudaEn(c, e.otraSucursal, "5000.00");
    const viejo = await deudaEn(c, e.sucursal, "1000.00");
    const nuevo = await deudaEn(c, e.sucursal, "600.00");
    cajas.set(e.empresa, cajas.get(e.empresa) ?? (await m.cajaAbierta(e, { fondo: "0.00" })));
    const antes = await foto(e);
    // «Cobrar a cuenta» sigue rechazando todo, aunque le manden las marcadas.
    expect(await cobrar(c, ["100.00"], {}, e.operador)).toEqual({
      ok: false,
      error: "DEUDA_FUERA_DE_ALCANCE",
    });
    // No se cobra más que lo visible ($1600).
    expect(await cobrarDeuda(c, "1600.01")).toEqual({
      ok: false,
      error: "IMPORTE_SUPERA_LO_ADEUDADO",
    });
    expect(await foto(e)).toBe(antes);

    const r = valorDe(await cobrarDeuda(c, "700.00", { primero: [nuevo] }));
    expect(r.imputaciones).toEqual([
      { cargoId: nuevo, importe: pesos("600.00") },
      { cargoId: viejo, importe: pesos("100.00") },
    ]);
    expect(r.aFavor).toEqual(pesos("0.00"));
    expect([await pendiente(viejo), await pendiente(nuevo)]).toEqual(["900.00", "0.00"]);
    expect(valorDe(await cobrarDeuda(c, "900.00")).aFavor).toEqual(pesos("0.00"));
    expect(await pendiente(deOtraSucursal)).toBe("5000.00");
    // Ya no queda nada visible: cualquier importe supera lo adeudado y no nace saldo a favor.
    expect(await cobrarDeuda(c, "1.00")).toEqual({
      ok: false,
      error: "IMPORTE_SUPERA_LO_ADEUDADO",
    });
    expect((await asientosDe(c)).map((a) => a.clase)).toEqual(["COBRANZA", "COBRANZA"]);
  });

  it("COBRAR DEUDA: una deuda marcada que ya no está (saldada, de otro cliente, de otra empresa, de una sucursal que no se ve, repetida o inventada) rechaza todo y no escribe", async () => {
    const c = await cliente();
    const abierta = await deudaEn(c, e.sucursal, "1000.00");
    const saldada = await deudaEn(c, e.sucursal, "200.00");
    valorDe(await cobrarDeuda(c, "200.00", { primero: [saldada] }));
    const oculta = await deudaEn(c, e.otraSucursal, "300.00");
    const ajena = await deudaEn(await cliente(), e.sucursal, "300.00");
    const deOtraEmpresa = await deuda(await cliente(otra), otra);
    const antes = await foto(e);
    for (const primero of [
      [saldada],
      [ajena],
      [deOtraEmpresa],
      [oculta],
      [randomUUID()],
      [abierta, abierta],
      ["no-es-un-id"],
    ]) {
      expect(await cobrarDeuda(c, "100.00", { primero })).toEqual({
        ok: false,
        error: "DEUDA_CAMBIO",
      });
    }
    expect(await foto(e)).toBe(antes);
  });

  it("COBRAR DEUDA, IDEMPOTENCIA: el mismo pedido dos veces (seguidas o a la vez) cobra una; con otras deudas marcadas es otra clave reutilizada", async () => {
    const c = await cliente();
    const [a, b] = [await deudaEn(c, e.sucursal, "500.00"), await deudaEn(c, e.sucursal, "500.00")];
    const clave = nuevaClave();
    const primera = valorDe(await cobrarDeuda(c, "500.00", { clave, primero: [b] }));
    const antes = await foto(e);
    const segunda = valorDe(await cobrarDeuda(c, "500.00", { clave, primero: [b] }));
    expect(segunda).toEqual({ ...primera, yaExistia: true });
    for (const primero of [[a], [b, a], []]) {
      expect(await cobrarDeuda(c, "500.00", { clave, primero })).toEqual({
        ok: false,
        error: "CLAVE_REUTILIZADA",
      });
    }
    expect(await foto(e)).toBe(antes);

    const otraClave = nuevaClave();
    const [x, y] = await Promise.all([
      cobrarDeuda(c, "500.00", { clave: otraClave, primero: [a] }),
      cobrarDeuda(c, "500.00", { clave: otraClave, primero: [a] }),
    ]);
    expect(x.ok && y.ok, JSON.stringify({ x, y })).toBe(true);
    expect(await asientosDe(c)).toHaveLength(2);
    expect([await pendiente(a), await pendiente(b)]).toEqual(["0.00", "0.00"]);
  });

  it("COBRAR DEUDA, CONCURRENCIA: dos cobros a la vez de la misma deuda entera: entra uno solo y no queda saldo a favor", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      const c = await cliente();
      const cargo = await deudaEn(c, e.sucursal, "700.00");
      const primero = vuelta === 0 ? [] : [cargo];
      const dos = await Promise.all([
        cobrarDeuda(c, "700.00", { primero }),
        cobrarDeuda(c, "700.00", { primero }),
      ]);
      expect(dos.filter((r) => r.ok)).toHaveLength(1);
      expect(dos.find((r) => !r.ok)).toEqual({
        ok: false,
        error: vuelta === 0 ? "IMPORTE_SUPERA_LO_ADEUDADO" : "DEUDA_CAMBIO",
      });
      expect(await pendiente(cargo)).toBe("0.00");
      expect(await saldo(c)).toBe("0.00");
    }
  });

  it("APLICAR Y DESHACER: el saldo a favor baja la deuda y vuelve; repetir con la misma clave no aplica dos veces", async () => {
    const c = await cliente();
    valorDe(await cobrar(c, ["600.00"]));
    const cargo = await deuda(c);
    const credito = (
      await m.filas<{ id: string }>(
        "select id from asiento_de_saldo where parte_id = $1 and clase = 'CREDITO_A_FAVOR' and anula_a is null",
        [c],
      )
    )[0]?.id as string;
    const pedido = (clave: string, monto = "400.00") => ({
      claveDeIdempotencia: clave,
      creditoId: credito,
      cargoId: cargo,
      importe: pesos(monto),
    });
    const clave = nuevaClave();
    expect(valorDe(await casos.aplicarSaldoAFavor(e.gerente, pedido(clave))).yaExistia).toBe(false);
    expect(await pendiente(cargo)).toBe("600.00");
    expect(valorDe(await casos.aplicarSaldoAFavor(e.gerente, pedido(clave))).yaExistia).toBe(true);
    expect(await pendiente(cargo)).toBe("600.00");
    // Más que lo que queda del crédito (200): rechazado por la base, nada escrito.
    const antes = await foto(e);
    expect(await casos.aplicarSaldoAFavor(e.gerente, pedido(nuevaClave(), "200.01"))).toEqual({
      ok: false,
      error: "CREDITO_INSUFICIENTE",
    });
    expect(await foto(e)).toBe(antes);
    expect(
      valorDe(await casos.deshacerAplicacionDeSaldoAFavor(e.gerente, pedido(nuevaClave())))
        .yaExistia,
    ).toBe(false);
    expect(await pendiente(cargo)).toBe("1000.00");
    // Dos aplicaciones a la vez del mismo crédito por todo lo que tiene: una sola entra.
    const [x, y] = await Promise.all([
      casos.aplicarSaldoAFavor(e.gerente, pedido(nuevaClave(), "600.00")),
      casos.aplicarSaldoAFavor(e.gerente, pedido(nuevaClave(), "600.00")),
    ]);
    expect(
      [x, y].filter((r) => r.ok),
      JSON.stringify({ x, y }),
    ).toHaveLength(1);
    expect(await pendiente(cargo)).toBe("400.00");
  });

  it("SEÑA: un crédito de seña no se aplica a mano (CREDITO_NO_APLICABLE) y el libro no le deja vencimiento", async () => {
    const c = await cliente();
    const cargo = await deuda(c);
    const asentar = (venceEl: string | null) =>
      (m.entorno as unknown as Transacciones<TxDeApp>).ejecutar({ contexto: e.gerente }, (tx) =>
        registrarAsientoEnTx(tx, e.gerente, {
          parteId: c,
          sentido: "A_COBRAR",
          clase: "SENA",
          importe: importeDesdeTexto(ARS, "-300.00"),
          origen: { tipo: "reservas.prueba", id: randomUUID(), orden: 1 },
          venceEl: venceEl === null ? null : valorDe(fechaCivilDesdeTexto(venceEl)),
          clave: randomUUID(),
          hechoEn: e.gerente.ahora,
          distribucion: [{ centroDeCosto: e.sucursal, importe: importeDesdeTexto(ARS, "-300.00") }],
        }),
      );
    const sena = valorDe(await asentar(null)).asientoId;
    const antes = await foto(e);
    expect(
      await casos.aplicarSaldoAFavor(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        creditoId: sena,
        cargoId: cargo,
        importe: pesos("100.00"),
      }),
    ).toEqual({ ok: false, error: "CREDITO_NO_APLICABLE" });
    expect(await foto(e)).toBe(antes);
    expect(await asentar("2027-01-01")).toEqual({ ok: false, error: "VENCIMIENTO_NO_ADMITIDO" });
  });

  it("BASE: la anulación de un movimiento cuyo cobro está aplicado a la cuenta corriente la rechaza la base (DEC-CAJ-143)", async () => {
    const c = await cliente();
    await deuda(c);
    const caja = await m.cajaAbierta(e, { fondo: "0.00" });
    const r = valorDe(await cobrar(c, ["1000.00"], { caja }));
    const antes = await foto(e);
    // Sin el disparador de alta (arma la fila a mano): se prueba solo la regla diferida.
    await m.dueno.query("alter table movimiento_caja disable trigger movimiento_caja_alta");
    try {
      await expect(
        m.dueno.query(
          `insert into movimiento_caja (empresa_id, sesion_id, clase, medio_de_pago_id, cuenta_de_cobro_id, importe, motivo, anula_a, clave_idempotencia, huella, registrado_por, registrado_en)
           select empresa_id, sesion_id, 'ANULACION', medio_de_pago_id, cuenta_de_cobro_id, -importe, 'x', id, $2, $3, registrado_por, now()
             from movimiento_caja where id = (select movimiento_id from cobro where origen_id = $1 limit 1)`,
          [r.ingresoId, claveNueva(), HUELLA],
        ),
      ).rejects.toMatchObject({ constraint: "movimiento_caja_anulacion_de_ingreso_en_cuenta" });
    } finally {
      await m.dueno.query("alter table movimiento_caja enable trigger movimiento_caja_alta");
    }
    expect(await foto(e)).toBe(antes);
  });

  it("la cobranza a cuenta aparece en la lista de ingresos de Caja marcada: desde ahí no se anula ni se devuelve", async () => {
    const c = await cliente();
    await deuda(c);
    const caja = await m.cajaAbierta(e, { fondo: "0.00" });
    const r = valorDe(await cobrar(c, ["1000.00"], { caja }));
    const lista = valorDe(
      await crearConsultasDeCaja({
        transacciones: m.entorno,
        reglas: m.reglas,
        tickets: ticketsPorCobranzaDeLaComposicion,
      }).ingresosDeLaSesion(e.gerente, { sesionId: caja.sesionId }),
    );
    expect(lista.ingresos.map((i) => [i.id, i.deCuentaCorriente, i.deReserva])).toEqual([
      [r.ingresoId, true, false],
    ]);
  });

  it("la anulación común de Caja no toca el cobro de una cobranza a cuenta: MOVIMIENTO_CON_ORIGEN y no cambia nada", async () => {
    const c = await cliente();
    await deuda(c);
    const caja = await m.cajaAbierta(e, { fondo: "0.00" });
    const r = valorDe(await cobrar(c, ["1000.00"], { caja }));
    const [cobro] = (
      await m.dueno.query<{ movimiento_id: string }>(
        "select movimiento_id from cobro where origen_id = $1",
        [r.ingresoId],
      )
    ).rows;
    const antes = await foto(e);
    expect(
      await m.caja.anularMovimientoDeCaja(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        movimientoId: cobro?.movimiento_id as string,
        motivo: "Me equivoqué",
      }),
    ).toMatchObject({ ok: false, error: { codigo: "MOVIMIENTO_CON_ORIGEN" } });
    expect(await foto(e)).toBe(antes);
  });

  it("ANULAR: espejo en el libro y en la caja, los cargos vuelven a quedar abiertos; repetir con la misma clave no escribe", async () => {
    const c = await cliente();
    const cargo = await deuda(c);
    const caja = await m.cajaAbierta(e, { fondo: "0.00" });
    const r = valorDe(await cobrar(c, ["1200.00"], { caja }));
    const clave = nuevaClave();
    const anular = () =>
      casos.anularCobranzaACuenta(e.gerente, {
        claveDeIdempotencia: clave,
        ingresoId: r.ingresoId,
        motivo: "Se cargó por error",
      });
    expect(valorDe(await anular()).yaExistia).toBe(false);
    expect(await pendiente(cargo)).toBe("1000.00");
    expect(await saldo(c)).toBe("1000.00");
    expect(
      await m.contar(
        "select count(*) as n from cobro c join movimiento_caja a on a.anula_a = c.movimiento_id where c.origen_id = $1",
        [r.ingresoId],
      ),
    ).toBe(1);
    const antes = await foto(e);
    expect(valorDe(await anular()).yaExistia).toBe(true);
    expect(await foto(e)).toBe(antes);
  });

  it("ANULAR: bloqueada si el saldo a favor ya se aplicó (primero se deshace) y, en efectivo, si la caja ya no tiene esa plata (piso de cero); ninguna escribe", async () => {
    const c = await cliente();
    const caja = await m.cajaAbierta(e, { fondo: "0.00" });
    const r = valorDe(await cobrar(c, ["500.00"], { caja }));
    const cargo = await deuda(c);
    const credito = (
      await m.filas<{ id: string }>(
        "select id from asiento_de_saldo where origen_id = $1 and clase = 'CREDITO_A_FAVOR'",
        [r.ingresoId],
      )
    )[0]?.id as string;
    valorDe(
      await casos.aplicarSaldoAFavor(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        creditoId: credito,
        cargoId: cargo,
        importe: pesos("100.00"),
      }),
    );
    const antes = await foto(e);
    expect(
      await casos.anularCobranzaACuenta(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        ingresoId: r.ingresoId,
        motivo: "Se cargó por error",
      }),
    ).toEqual({ ok: false, error: "CREDITO_YA_APLICADO" });
    expect(await foto(e)).toBe(antes);
    // Piso de cero: la plata del ingreso ya salió de la caja.
    const c2 = await cliente();
    const r2 = valorDe(await cobrar(c2, ["500.00"], { caja }));
    valorDe(
      await m.caja.registrarSalidaDeDinero(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        cajaId: caja.cajaId,
        medioDePagoId: caja.medios.EFECTIVO as string,
        cuentaDeCobroId: null,
        categoria: "RETIRO_DEL_DUENO",
        importe: pesos("1000.00"),
        motivo: "Retiro",
        tercero: null,
      }),
    );
    const sinPlata = await foto(e);
    expect(
      await casos.anularCobranzaACuenta(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        ingresoId: r2.ingresoId,
        motivo: "Se cargó por error",
      }),
    ).toEqual({ ok: false, error: "CAJA_SIN_EFECTIVO_SUFICIENTE" });
    expect(await foto(e)).toBe(sinPlata);
  });

  it("CERRADURA Caja↔libro: Caja no anula ni devuelve por su puerta el ingreso de una cobranza a cuenta; sin el puerto, falla cerrado", async () => {
    const c = await cliente();
    const caja = await m.cajaAbierta(e, { fondo: "1000.00" });
    const r = valorDe(await cobrar(c, ["500.00"], { caja }));
    const antes = await foto(e);
    expect(
      await m.caja.anularIngresoDeDinero(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        movimientoDeDineroId: r.ingresoId,
        motivo: "Por la puerta de Caja",
      }),
    ).toEqual({ ok: false, error: "INGRESO_DE_CUENTA_CORRIENTE" });
    expect(
      await m.caja.devolverIngresoDeDinero(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        cajaId: caja.cajaId,
        ingresoId: r.ingresoId,
        medioDePagoId: caja.medios.EFECTIVO as string,
        cuentaDeCobroId: null,
        importe: pesos("100.00"),
        motivo: "Por la puerta de Caja",
      }),
    ).toEqual({ ok: false, error: "INGRESO_DE_CUENTA_CORRIENTE" });
    expect(await foto(e)).toBe(antes);
    // Anulada la cobranza (espejo en el libro), ya no hay asiento vigente: la cerradura no la ve.
    valorDe(
      await casos.anularCobranzaACuenta(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        ingresoId: r.ingresoId,
        motivo: "Se cargó por error",
      }),
    );
  });

  it("PERMISOS: el operador cobra a cuenta pero no aplica ni anula; sin permiso no se escribe nada", async () => {
    const c = await cliente();
    const caja = await m.cajaAbierta(e);
    const r = valorDe(await cobrar(c, ["300.00"], { caja }, e.operador));
    const antes = await foto(e);
    expect(
      await casos.anularCobranzaACuenta(e.operador, {
        claveDeIdempotencia: nuevaClave(),
        ingresoId: r.ingresoId,
        motivo: "Se cargó por error",
      }),
    ).toEqual({ ok: false, error: "SIN_PERMISO" });
    expect(await foto(e)).toBe(antes);
    expect(await ingresos(e)).toBeGreaterThan(0);
  });

  it("AISLAMIENTO: el cliente o la cobranza de otra empresa no existen; nada se escribe", async () => {
    const deOtra = await cliente(otra);
    const r = valorDe(await cobrar(deOtra, ["100.00"], { de: otra }));
    const antes = await foto(e);
    expect(await cobrar(deOtra, ["100.00"])).toEqual({ ok: false, error: "CLIENTE_NO_ENCONTRADO" });
    expect(
      await casos.anularCobranzaACuenta(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        ingresoId: r.ingresoId,
        motivo: "Se cargó por error",
      }),
    ).toEqual({ ok: false, error: "COBRANZA_NO_ENCONTRADA" });
    expect(await foto(e)).toBe(antes);
  });

  it("SIN TURNO ABIERTO: sin caja abierta no se cobra (revisión 3) y no queda nada", async () => {
    const c = await cliente();
    const { rows } = await m.dueno.query<{ id: string }>(
      "insert into caja (empresa_id, sucursal_id, nombre) values ($1, $2, $3) returning id",
      [e.empresa, e.sucursal, `Caja ${sufijoUnico()}`],
    );
    const cerrada = {
      cajaId: rows[0]?.id as string,
      sesionId: "",
      fechaDeNegocio: "",
      medios: (await m.cajaAbierta(e)).medios,
    };
    const antes = await foto(e);
    expect(
      await cobrar(c, ["100.00"], {
        caja: cerrada,
      }),
    ).toEqual({
      ok: false,
      error: "SIN_SESION_ABIERTA",
    });
    expect(await foto(e)).toBe(antes);
  });

  /** La pieza usada como la usará otro módulo (reservas): dentro de SU transacción, con lo suyo antes o después. */
  const enMiTransaccion = async (
    clienteId: string,
    monto: string,
    o: Partial<{
      contexto: ContextoOperativo;
      reglas: ReglasDeEmpresa;
      despues: () => void;
      destino: DestinoDelCobro;
      clave: string;
    }> = {},
  ) => {
    const contexto = o.contexto ?? e.gerente;
    const caja = cajas.get(e.empresa) ?? (await m.cajaAbierta(e, { fondo: "0.00" }));
    cajas.set(e.empresa, caja);
    const transacciones = m.entorno as unknown as Transacciones<TxDeApp & TxDeCobranzaACuenta>;
    return transacciones.ejecutar({ contexto }, async (tx) => {
      if (contexto.personaId === null) throw new Error("el escenario no trae persona");
      const cobrado = await cobrarAlClienteEnTx(
        {
          reglas: o.reglas ?? REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
          caja: crearCajaParaCuentaCorriente<typeof tx>(),
        },
        tx,
        contexto,
        contexto.personaId,
        o.destino ?? "A_DEUDA",
        {
          claveDeIdempotencia: o.clave ?? nuevaClave(),
          clienteId,
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios.EFECTIVO as string,
              cuentaDeCobroId: null,
              importe: pesos(monto),
            },
          ],
        },
      );
      o.despues?.();
      return cobrado;
    });
  };
  const constancias = () =>
    m.contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'COBRANZA_A_CUENTA_REGISTRADA'",
      [e.empresa],
    );

  it("PIEZA EN OTRA TRANSACCIÓN, ATOMICIDAD: si quien llama falla después de cobrar, no queda ingreso, asiento, imputación ni constancia", async () => {
    const c = await cliente();
    const cargo = await deuda(c);
    const bien = await enMiTransaccion(c, "300.00");
    expect(bien.ok, JSON.stringify(bien)).toBe(true);
    expect(await pendiente(cargo)).toBe("700.00");
    const antes = await foto(e);
    const constanciasAntes = await constancias();
    const roto = await enMiTransaccion(c, "900.00", {
      despues: () => {
        throw new Error("falla de quien llama");
      },
    }).then(
      (r) => r.ok,
      () => false,
    );
    expect(roto).toBe(false);
    expect(await foto(e)).toBe(antes);
    expect(await constancias()).toBe(constanciasAntes);
    expect(await pendiente(cargo)).toBe("700.00");
  });

  it("PIEZA EN OTRA TRANSACCIÓN, PERMISO Y AISLAMIENTO: sin la acción de Caja o con un cliente de otra empresa no escribe nada", async () => {
    const c = await cliente();
    const deOtra = await cliente(otra);
    const sinCaja: ReglasDeEmpresa = {
      ...REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
      catalogo: {
        ...REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE.catalogo,
        caja: {
          ...REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE.catalogo.caja,
          estado: "en_desarrollo",
        },
      },
    };
    await enMiTransaccion(c, "1.00");
    const antes = await foto(e);
    const sinPermiso = await enMiTransaccion(c, "100.00", { reglas: sinCaja });
    expect(sinPermiso.ok).toBe(false);
    expect(await enMiTransaccion(deOtra, "100.00")).toEqual({
      ok: false,
      error: "CLIENTE_NO_ENCONTRADO",
    });
    expect(await foto(e)).toBe(antes);
  });

  const seniar = (clienteId: string, monto: string, clave = nuevaClave()) =>
    enMiTransaccion(clienteId, monto, { destino: "SENA", clave });
  const senas = () =>
    m.contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'SENA_REGISTRADA'",
      [e.empresa],
    );

  it("SEÑA: un solo asiento SENA por el total, con su ingreso y su constancia; la deuda no se toca", async () => {
    const c = await cliente();
    const cargo = await deuda(c);
    const antes = await senas();
    const r = valorDe(await seniar(c, "400.00"));
    expect(r).toMatchObject({
      total: pesos("400.00"),
      imputado: pesos("0.00"),
      imputaciones: [],
      aFavor: pesos("0.00"),
      yaExistia: false,
    });
    expect(await asientosDe(c)).toEqual([
      { clase: "SENA", importe: "-400.00", naturaleza: "ORIGINAL" },
    ]);
    expect(await pendiente(cargo)).toBe("1000.00");
    expect(await senas()).toBe(antes + 1);
  });

  it("SEÑA, IDEMPOTENCIA Y CONCURRENCIA: la misma seña dos veces a la vez deja una; dos señas distintas a la vez dejan dos; la clave no cambia de destino", async () => {
    const c = await cliente();
    await enMiTransaccion(c, "1.00"); // la caja abierta del escenario, antes de las carreras
    const c2 = await cliente();
    // Como quien llama de verdad: ante el choque de la clave, se vuelve a correr una vez.
    const conReintento = async (clave: string) => {
      const primera = await seniar(c2, "250.00", clave);
      return primera.ok ? primera : seniar(c2, "250.00", clave);
    };
    const clave = nuevaClave();
    const [x, y] = await Promise.all([conReintento(clave), conReintento(clave)]);
    expect(x.ok && y.ok, JSON.stringify({ x, y })).toBe(true);
    expect([valorDe(x).yaExistia, valorDe(y).yaExistia].sort()).toEqual([false, true]);
    expect(await asientosDe(c2)).toHaveLength(1);

    const [a, b] = await Promise.all([seniar(c2, "100.00"), seniar(c2, "100.00")]);
    expect(a.ok && b.ok, JSON.stringify({ a, b })).toBe(true);
    expect(await asientosDe(c2)).toHaveLength(3);
    expect(await saldo(c2)).toBe("-450.00");

    const quieto = await foto(e);
    expect(await enMiTransaccion(c2, "250.00", { clave })).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    const claveDeCobro = nuevaClave();
    valorDe(await enMiTransaccion(c2, "30.00", { clave: claveDeCobro }));
    const conCobro = await foto(e);
    expect(await seniar(c2, "30.00", claveDeCobro)).toEqual({
      ok: false,
      error: "CLAVE_REUTILIZADA",
    });
    expect(await foto(e)).toBe(conCobro);
    expect(conCobro).not.toBe(quieto);
  });

  it("SEÑA: ni la anulación de cobranzas ni la caja la anulan, y no se escribe nada", async () => {
    const c = await cliente();
    const r = valorDe(await seniar(c, "200.00"));
    const antes = await foto(e);
    expect(
      await casos.anularCobranzaACuenta(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        ingresoId: r.ingresoId,
        motivo: "Se cargó por error",
      }),
    ).toEqual({ ok: false, error: "COBRANZA_NO_ENCONTRADA" });
    expect(
      await m.caja.anularIngresoDeDinero(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        movimientoDeDineroId: r.ingresoId,
        motivo: "Se cargó por error",
      }),
    ).toEqual({ ok: false, error: "INGRESO_DE_CUENTA_CORRIENTE" });
    const caja = cajas.get(e.empresa);
    expect(
      await m.caja.devolverIngresoDeDinero(e.gerente, {
        claveDeIdempotencia: nuevaClave(),
        cajaId: caja?.cajaId as string,
        ingresoId: r.ingresoId,
        medioDePagoId: caja?.medios.EFECTIVO as string,
        cuentaDeCobroId: null,
        importe: pesos("100.00"),
        motivo: "Se cargó por error",
      }),
    ).toEqual({ ok: false, error: "INGRESO_DE_CUENTA_CORRIENTE" });
    expect(await foto(e)).toBe(antes);
  });
});

casosDelCobroDeFactura();
casosDeLasReferencias();
