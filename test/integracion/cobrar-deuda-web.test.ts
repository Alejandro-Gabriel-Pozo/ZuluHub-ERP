import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCobranzaACuenta,
  crearLecturasDeCobrarDeuda,
} from "../../src/composicion/cobranza-a-cuenta";
import {
  buscarDeudores,
  buscarElCobro,
  cobrarLaDeuda,
  cobroRecienteDelCliente,
  previsualizarLaDeuda,
  hojaDeCobrarDeuda,
  type DependenciasDeCobrarDeudaWeb,
} from "../../src/composicion/cobrar-deuda-web";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { Transacciones } from "../../src/puertos/transacciones";
import { HUELLA, claveNueva } from "./caja-apoyo";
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

/**
 * «Cobrar deuda» de punta a punta por la composición web (DEC-CCL-030 a 032), con base y roles reales y como el OPERADOR: buscar por nombre, la hoja (solo lo que hace falta) y el cobro. Previene:
 * que se vea de más (otra empresa, límite, saldo), un pedido con claves de más (el alcance o el tope puestos desde afuera) y un cobro doble.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("composición web: cobrar deuda", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  let otra: EscenarioDeVentas;
  let d: DependenciasDeCobrarDeudaWeb;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 16, cuentaCorriente: true });
    e = await m.escenario();
    otra = await m.escenario();
    // El entorno de ventas no arma las piezas de fiscal ni de compras que nombran sus facturas: acá no hay ninguna factura detrás de un cargo (los tickets sí son reales).
    const transacciones = {
      ejecutar: (
        opciones: Parameters<typeof m.entorno.ejecutar>[0],
        trabajo: (tx: TxDeApp) => Promise<unknown>,
      ) =>
        m.entorno.ejecutar(
          opciones,
          (tx) =>
            trabajo({
              ...tx,
              lecturasDeFacturasParaCargar: { numerosDe: () => Promise.resolve([]) },
              comprobantesDeProveedor: { obtener: () => Promise.resolve(null) },
            } as unknown as TxDeApp) as never,
        ),
    } as unknown as Transacciones<TxDeApp>;
    const reglas = REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE;
    d = {
      cobranza: () => crearCobranzaACuenta({ transacciones, reglas }),
      lecturas: () => crearLecturasDeCobrarDeuda({ transacciones, reglas }),
      cajas: () => m.consultas,
      respuesta: { registrar: () => undefined },
    };
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const cliente = async (
    nombre: string,
    de: EscenarioDeVentas = e,
    documento: string = cuitUnico(),
  ): Promise<string> => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [id, de.empresa, nombre, documento, de.gerente.personaId],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [de.empresa, id],
    );
    await m.dueno.query(
      `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', $3, $4, $5)`,
      [de.empresa, id, claveNueva(), HUELLA, de.gerente.personaId],
    );
    return id;
  };
  const aCuenta = async (clienteId: string, de: EscenarioDeVentas = e) => {
    const { cuenta } = await cuentaConLinea(m, de, de.gerente);
    return valorDe(
      await m.casos.cerrarCuenta(de.gerente, {
        cuentaId: cuenta,
        ejemplarId: nuevoId(),
        clienteId,
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
      }),
    );
  };

  it("buscar: solo por nombre (sin tildes ni mayúsculas), con al menos tres letras, solo quien debe y solo id y nombre; otra empresa no aparece", async () => {
    const marca = sufijoUnico();
    const conDeuda = await cliente(`Ñandú ${marca}`);
    await aCuenta(conDeuda);
    await cliente(`Ñandú sin deuda ${marca}`);
    await aCuenta(await cliente(`Ñandú ajeno ${marca}`, otra), otra);
    const r = await buscarDeudores(d, e.operador, `nandu ${marca}`);
    expect(r).toEqual({
      ok: true,
      dato: { corta: false, clientes: [{ clienteId: conDeuda, nombre: `Ñandú ${marca}` }] },
    });
    expect(await buscarDeudores(d, e.operador, "ña")).toEqual({
      ok: true,
      dato: { corta: true, clientes: [] },
    });
  });

  it("un cliente DESACTIVADO que debe aparece en el buscador y se abre su hoja: se le puede cobrar desde el mostrador (DEC-CCL-056)", async () => {
    const marca = sufijoUnico();
    const c = await cliente(`De baja ${marca}`);
    await aCuenta(c);
    await m.cajaAbierta(e);
    await m.dueno.query("update parte set estado = 'INACTIVA' where id = $1", [c]);
    expect(await buscarDeudores(d, e.operador, `baja ${marca}`)).toEqual({
      ok: true,
      dato: { corta: false, clientes: [{ clienteId: c, nombre: `De baja ${marca}` }] },
    });
    expect((await hojaDeCobrarDeuda(d, e.operador, e.sucursal, c)).ok).toBe(true);
  });

  it("la hoja: las deudas con su ticket y el total, sin más datos de la cuenta; una sucursal que no se ve es rechazo y un cliente de otra empresa no existe", async () => {
    const c = await cliente(`Hoja ${sufijoUnico()}`);
    const ticket = await aCuenta(c);
    await m.cajaAbierta(e);
    const hoja = await hojaDeCobrarDeuda(d, e.operador, e.sucursal, c);
    expect(hoja.ok, JSON.stringify(hoja)).toBe(true);
    if (!hoja.ok) return;
    expect(Object.keys(hoja.dato).sort()).toEqual([
      "cajas",
      "cliente",
      "deudas",
      "hayDeudaEnOtraSucursal",
      "jornadaActual",
      "opciones",
      "sucursal",
      "tieneSaldoAFavor",
      "tieneSaldoAFavorAplicable",
      "total",
    ]);
    expect(hoja.dato.total).toEqual({ moneda: "ARS", monto: "1000.00" });
    expect(hoja.dato.deudas).toMatchObject([
      { documento: { tipo: "TICKET" }, ticketId: ticket.ticketId },
    ]);
    expect(hoja.dato).toMatchObject({
      hayDeudaEnOtraSucursal: false,
      tieneSaldoAFavor: false,
      tieneSaldoAFavorAplicable: false,
    });
    expect((await hojaDeCobrarDeuda(d, e.operador, e.otraSucursal, c)).ok).toBe(false);
    const ajeno = await cliente(`Ajeno ${sufijoUnico()}`, otra);
    expect((await hojaDeCobrarDeuda(d, e.operador, e.sucursal, ajeno)).ok).toBe(false);
  });

  it("cobrar: un pedido con claves de más no cobra; el mismo pedido dos veces cobra una; lo que cambió se dice", async () => {
    const c = await cliente(`Cobro ${sufijoUnico()}`);
    await aCuenta(c);
    const caja = await m.cajaAbierta(e);
    const vista = await previsualizarLaDeuda(d, e.operador, { clienteId: c, monto: "400.00" });
    const esperado = vista.ok
      ? vista.dato.imputaciones.map((i) => ({ cargoId: i.cargoId, monto: i.importe.monto }))
      : [];
    const pedido = {
      esperado,
      claveIdempotencia: nuevaClave(),
      clienteId: c,
      cajaId: caja.cajaId,
      cobros: [
        { medioDePagoId: caja.medios.EFECTIVO as string, cuentaDeCobroId: null, monto: "400.00" },
      ],
    };
    const ingresos = () =>
      m.contar(
        "select count(*) as n from asiento_de_saldo where parte_id = $1 and clase = 'COBRANZA'",
        [c],
      );
    for (const extra of [{ alcanceDeLaDeuda: "TODA_O_NADA" }, { sucursalId: e.sucursal }]) {
      expect((await cobrarLaDeuda(d, e.operador, { ...pedido, ...extra })).ok).toBe(false);
    }
    expect(await ingresos()).toBe(0);
    const primera = await cobrarLaDeuda(d, e.operador, pedido);
    expect(primera.ok, JSON.stringify(primera)).toBe(true);
    const segunda = await cobrarLaDeuda(d, e.operador, pedido);
    expect(segunda).toMatchObject({ ok: true, dato: { yaExistia: true } });
    expect(await ingresos()).toBe(1);
    expect(
      await cobrarLaDeuda(d, e.operador, {
        ...pedido,
        claveIdempotencia: nuevaClave(),
        primero: [randomUUID()],
      }),
    ).toMatchObject({ ok: false, error: { codigo: "VENTAS_DEUDA_CAMBIO" } });
    expect(await ingresos()).toBe(1);
  });

  /** El pedido de cobro tal como lo arma la pantalla: pide la vista previa y manda lo mostrado. */
  const pedidoDe = async (
    clienteId: string,
    monto: string,
    o: Partial<{
      primero: readonly string[];
      caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>;
      contexto: ContextoOperativo;
    }> = {},
  ) => {
    const caja = o.caja ?? (await m.cajaAbierta(e));
    const primero = o.primero === undefined ? {} : { primero: o.primero };
    const vista = await previsualizarLaDeuda(d, o.contexto ?? e.operador, {
      clienteId,
      monto,
      ...primero,
    });
    if (!vista.ok) throw new Error(JSON.stringify(vista));
    return {
      claveIdempotencia: nuevaClave(),
      clienteId,
      cajaId: caja.cajaId,
      cobros: [{ medioDePagoId: caja.medios.EFECTIVO as string, cuentaDeCobroId: null, monto }],
      ...primero,
      esperado: vista.dato.imputaciones.map((i) => ({
        cargoId: i.cargoId,
        monto: i.importe.monto,
      })),
    };
  };
  const cargosDe = async (clienteId: string) =>
    (
      await m.filas<{ id: string; p: string }>(
        `select a.id, (s.tope - s.importe_imputado)::text as p from asiento_de_saldo a join saldo_de_asiento s on s.asiento_id = a.id
         where a.parte_id = $1 and a.origen_tipo = 'ventas.ticket' order by a.registrado_en`,
        [clienteId],
      )
    ).map((f) => ({ id: f.id, pendiente: f.p }));
  const cobranzas = (clienteId: string) =>
    m.contar(
      "select count(*) as n from asiento_de_saldo where parte_id = $1 and clase = 'COBRANZA'",
      [clienteId],
    );

  it("vista previa = cobro = comprobante: lo marcado primero y el resto a lo más viejo, los mismos importes las tres veces", async () => {
    const c = await cliente(`Vista ${sufijoUnico()}`);
    await aCuenta(c);
    await aCuenta(c);
    const [viejo, nuevo] = await cargosDe(c);
    const pedido = await pedidoDe(c, "1300.00", { primero: [nuevo?.id as string] });
    const mostrado = [
      { cargoId: nuevo?.id, monto: "1000.00" },
      { cargoId: viejo?.id, monto: "300.00" },
    ];
    expect(pedido.esperado).toEqual(mostrado);
    const cobrado = await cobrarLaDeuda(d, e.operador, pedido);
    expect(cobrado.ok, JSON.stringify(cobrado)).toBe(true);
    if (!cobrado.ok) return;
    expect(
      cobrado.dato.imputaciones.map((i) => ({ cargoId: i.cargoId, monto: i.importe.monto })),
    ).toEqual(mostrado);
    expect((await cargosDe(c)).map((x) => x.pendiente)).toEqual(["700.00", "0.00"]);
    // El comprobante que se averigua después dice lo mismo.
    const despues = await buscarElCobro(d, e.operador, {
      claveIdempotencia: pedido.claveIdempotencia,
      clienteId: c,
    });
    expect(despues).toMatchObject({ ok: true, dato: { entro: true } });
    if (!despues.ok || !despues.dato.entro) return;
    expect(despues.dato.total).toEqual({ moneda: "ARS", monto: "1300.00" });
    expect(new Map(despues.dato.imputaciones.map((i) => [i.cargoId, i.importe.monto]))).toEqual(
      new Map(mostrado.map((x) => [x.cargoId as string, x.monto])),
    );
    expect(despues.dato.imputaciones.every((i) => i.documento?.tipo === "TICKET")).toBe(true);
  });

  it("si la deuda cambió desde la vista previa, el reparto ya no es el mostrado: no se cobra", async () => {
    const c = await cliente(`Cambio ${sufijoUnico()}`);
    await aCuenta(c);
    await aCuenta(c);
    const pedido = await pedidoDe(c, "1200.00");
    const otro = await cobrarLaDeuda(d, e.gerente, await pedidoDe(c, "500.00"));
    expect(otro.ok).toBe(true);
    expect(await cobrarLaDeuda(d, e.operador, pedido)).toMatchObject({
      ok: false,
      error: { codigo: "VENTAS_DEUDA_CAMBIO" },
    });
    expect(await cobranzas(c)).toBe(1);
  });

  it("el mismo intento con otro contenido no cobra de nuevo, y la consulta por la clave devuelve el cobro que entró", async () => {
    const c = await cliente(`Reintento ${sufijoUnico()}`);
    await aCuenta(c);
    await aCuenta(c);
    const [viejo, nuevo] = await cargosDe(c);
    const caja = await m.cajaAbierta(e);
    const primero = await pedidoDe(c, "1000.00", { primero: [viejo?.id as string], caja });
    const consulta = { claveIdempotencia: primero.claveIdempotencia, clienteId: c };
    expect(await buscarElCobro(d, e.operador, consulta)).toEqual({
      ok: true,
      dato: { entro: false },
    });
    const otroContenido = await pedidoDe(c, "1000.00", { primero: [nuevo?.id as string], caja });
    expect((await cobrarLaDeuda(d, e.operador, primero)).ok).toBe(true);
    const repetido = await cobrarLaDeuda(d, e.operador, {
      ...otroContenido,
      claveIdempotencia: primero.claveIdempotencia,
    });
    expect(repetido.ok).toBe(false);
    expect(await cobranzas(c)).toBe(1);
    expect(await buscarElCobro(d, e.operador, consulta)).toMatchObject({
      ok: true,
      dato: { entro: true, imputaciones: [{ cargoId: viejo?.id }] },
    });
    // Cambiando de caja con la misma clave: no cobra de nuevo, y la consulta (que no filtra por caja) sigue diciendo que entró.
    const enOtraCaja = await cobrarLaDeuda(d, e.operador, {
      ...primero,
      cajaId: (await m.cajaAbierta(e)).cajaId,
    });
    expect(enOtraCaja.ok).toBe(false);
    expect(await cobranzas(c)).toBe(1);
    expect(await buscarElCobro(d, e.operador, consulta)).toMatchObject({
      ok: true,
      dato: { entro: true },
    });
    // La clave de otro no dice nada: ni para otro cliente ni desde otra empresa.
    const ajeno = await cliente(`Otro ${sufijoUnico()}`);
    expect(await buscarElCobro(d, e.operador, { ...consulta, clienteId: ajeno })).toEqual({
      ok: true,
      dato: { entro: false },
    });
    expect(await buscarElCobro(d, otra.gerente, consulta)).toEqual({
      ok: true,
      dato: { entro: false },
    });
  });

  it("dos intentos a la vez con la misma clave y otras marcas: entra uno solo", async () => {
    const c = await cliente(`A la vez ${sufijoUnico()}`);
    await aCuenta(c);
    await aCuenta(c);
    const [viejo, nuevo] = await cargosDe(c);
    const caja = await m.cajaAbierta(e);
    const a = await pedidoDe(c, "1000.00", { primero: [viejo?.id as string], caja });
    const b = await pedidoDe(c, "1000.00", { primero: [nuevo?.id as string], caja });
    const dos = await Promise.all([
      cobrarLaDeuda(d, e.operador, a),
      cobrarLaDeuda(d, e.operador, { ...b, claveIdempotencia: a.claveIdempotencia }),
    ]);
    expect(dos.filter((r) => r.ok)).toHaveLength(1);
    expect(await cobranzas(c)).toBe(1);
  });

  it("DOS CAJAS y DOS CAJEROS cobran la misma deuda a la vez: entra uno solo y el otro no escribe", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      const c = await cliente(`Dos cajas ${sufijoUnico()}`);
      await aCuenta(c);
      const [cargo] = await cargosDe(c);
      const [caja1, caja2] = [await m.cajaAbierta(e), await m.cajaAbierta(e)];
      expect(caja1.cajaId).not.toBe(caja2.cajaId);
      const uno = await pedidoDe(c, "1000.00", { caja: caja1, contexto: e.operador });
      const dos = await pedidoDe(c, "1000.00", { caja: caja2, contexto: e.gerente });
      const movimientos = () =>
        m.contar("select count(*) as n from movimiento_de_dinero where empresa_id = $1", [
          e.empresa,
        ]);
      const antes = await movimientos();
      const r = await Promise.all([
        cobrarLaDeuda(d, e.operador, uno),
        cobrarLaDeuda(d, e.gerente, dos),
      ]);
      expect(
        r.filter((x) => x.ok),
        JSON.stringify(r),
      ).toHaveLength(1);
      expect(await movimientos()).toBe(antes + 1);
      expect(await cobranzas(c)).toBe(1);
      expect((await cargosDe(c))[0]).toEqual({ id: cargo?.id, pendiente: "0.00" });
    }
  });

  it("cobro reciente: los minutos completos los da el servidor, hasta 10 minutos justos, solo lo que se puede ver y sin cambiar nada", async () => {
    const c = await cliente(`Reciente ${sufijoUnico()}`);
    await aCuenta(c);
    await aCuenta(c);
    const preguntar = (contexto: ContextoOperativo) =>
      cobroRecienteDelCliente(d, contexto, { clienteId: c });
    expect(await preguntar(e.operador)).toEqual({ ok: true, dato: { cobro: null } });
    expect((await cobrarLaDeuda(d, e.operador, await pedidoDe(c, "300.00"))).ok).toBe(true);
    const registrado = (
      await m.filas<{ en: Date }>(
        "select registrado_en as en from asiento_de_saldo where parte_id = $1 and clase = 'COBRANZA'",
        [c],
      )
    )[0]?.en as Date;
    const a = (segundos: number): ContextoOperativo => ({
      ...e.operador,
      ahora: new Date(registrado.getTime() + segundos * 1000),
    });
    for (const [segundos, minutos] of [
      [59, 0],
      [60, 1],
      [61, 1],
      [120, 2],
      [600, 10],
    ] as const) {
      expect(await preguntar(a(segundos)), String(segundos)).toEqual({
        ok: true,
        dato: { cobro: { importe: { moneda: "ARS", monto: "300.00" }, minutos } },
      });
    }
    expect(await preguntar(a(601))).toEqual({ ok: true, dato: { cobro: null } });
    // Con varios, el más reciente.
    expect((await cobrarLaDeuda(d, e.operador, await pedidoDe(c, "200.00"))).ok).toBe(true);
    expect(await preguntar(a(120))).toMatchObject({
      dato: { cobro: { importe: { monto: "200.00" } } },
    });
    // Desde otra empresa el cliente no existe; y preguntar no escribe nada.
    expect((await preguntar(otra.gerente)).ok).toBe(false);
    expect(await cobranzas(c)).toBe(2);
    // Avisar no traba: con el aviso vigente, otro cobro entra.
    expect((await cobrarLaDeuda(d, e.operador, await pedidoDe(c, "100.00"))).ok).toBe(true);
  });

  it("cobro reciente: uno hecho en una sucursal que quien mira no ve no cuenta", async () => {
    const c = await cliente(`Oculto ${sufijoUnico()}`);
    const enLaOtra = (
      await m.filas<{ id: string }>("select id from sucursal where id = $1", [e.otraSucursal])
    )[0]?.id as string;
    await aCuenta(c);
    const caja = await m.cajaAbierta(e, { sucursal: e.otraSucursal });
    const cobrado = await crearCobranzaACuenta({
      transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
      reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
    }).cobrarACuenta(e.gerente, {
      claveDeIdempotencia: nuevaClave(),
      clienteId: c,
      cajaId: caja.cajaId,
      cobros: [
        {
          medioDePagoId: caja.medios.EFECTIVO as string,
          cuentaDeCobroId: null,
          importe: { moneda: "ARS", monto: "5000.00" },
        },
      ],
    });
    expect(cobrado.ok, JSON.stringify(cobrado)).toBe(true);
    expect(enLaOtra).toBe(e.otraSucursal);
    // Lo que quedó a favor lleva la sucursal de la caja que el operador no ve.
    expect(await cobroRecienteDelCliente(d, e.operador, { clienteId: c })).toEqual({
      ok: true,
      dato: { cobro: null },
    });
    expect(await cobroRecienteDelCliente(d, e.gerente, { clienteId: c })).toMatchObject({
      dato: { cobro: { importe: { monto: "5000.00" } } },
    });
  });

  it("buscar por documento, con o sin guiones, encuentra a un apellido corto; solo quien debe y solo id y nombre", async () => {
    const documento = cuitUnico();
    const c = await cliente("Li", e, documento);
    await aCuenta(c);
    const sinDeuda = cuitUnico();
    await cliente("Wu", e, sinDeuda);
    const conGuiones = `${documento.slice(0, 2)}-${documento.slice(2, 10)}-${documento.slice(10)}`;
    for (const escrito of [documento, conGuiones, documento.slice(2, 10)]) {
      expect(await buscarDeudores(d, e.operador, escrito), escrito).toEqual({
        ok: true,
        dato: { corta: false, clientes: [{ clienteId: c, nombre: "Li" }] },
      });
    }
    expect(await buscarDeudores(d, e.operador, sinDeuda)).toEqual({
      ok: true,
      dato: { corta: false, clientes: [] },
    });
    expect(await buscarDeudores(d, e.operador, "Li")).toEqual({
      ok: true,
      dato: { corta: true, clientes: [] },
    });
  });

  it("el pedido que llega TARDE (misma clave, después del reintento o a la vez) no cobra de nuevo", async () => {
    for (const aLaVez of [false, true]) {
      const c = await cliente(`Tardio ${sufijoUnico()}`);
      await aCuenta(c);
      await aCuenta(c);
      const pedido = await pedidoDe(c, "400.00");
      // La pantalla preguntó antes de que el pedido cortado llegara: todavía no figura.
      const consulta = { claveIdempotencia: pedido.claveIdempotencia, clienteId: c };
      expect(await buscarElCobro(d, e.operador, consulta)).toEqual({
        ok: true,
        dato: { entro: false },
      });
      // El reintento (misma clave) y el pedido viejo.
      const dos = aLaVez
        ? await Promise.all([
            cobrarLaDeuda(d, e.operador, pedido),
            cobrarLaDeuda(d, e.operador, pedido),
          ])
        : [await cobrarLaDeuda(d, e.operador, pedido), await cobrarLaDeuda(d, e.operador, pedido)];
      expect(
        dos.every((r) => r.ok),
        JSON.stringify(dos),
      ).toBe(true);
      expect(await cobranzas(c)).toBe(1);
      expect((await cargosDe(c)).map((x) => x.pendiente)).toEqual(["600.00", "1000.00"]);
    }
  });
});
