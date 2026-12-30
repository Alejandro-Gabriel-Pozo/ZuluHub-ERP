import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearLecturaDeStockNoDescontado,
  crearStockDeVentas,
} from "../../src/composicion/stock-de-ventas";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { personaId } from "../../src/primitivas/identificadores/marca";
import {
  cerrarYCobrarEnTx,
  crearConsultaDeStockNoDescontado,
} from "../../src/modulos/ventas/publico";
import {
  crearCasosDeUsoDeStock,
  crearConsultasDeStock,
  type TxDeConsultasDeStock,
  type TxDeStock,
  type CasosDeUsoDeStock,
} from "../../src/modulos/stock/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { disponibilidadDeBase } from "./carta-publica-apoyo";
import { grupoDeBase, opcionDeBase } from "./catalogo-apoyo";
import { RONDAS, firme } from "./stock-casos-apoyo";
import { articuloDeBase, depositoDeBase, existenciaDe } from "./stock-apoyo";
import type { TxDePrueba } from "./entorno";
import {
  REGLAS_DE_PRUEBA_CON_STOCK,
  montarVentas,
  nuevaClave,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * E5-T12: ventas cableada con stock (casos de uso reales de ventas con el puerto real de la composición y los repositorios de stock sobre la MISMA
 * conexión, rol real de la aplicación). Cerrar la cuenta descuenta una vez por ejemplar (dos cierres, dos clics a la vez, el mostrador repetido),
 * anular el ticket devuelve una vez, un error de stock o una falla en cualquier punto del cierre revierte todo (ni número, ni ticket, ni cobro, ni
 * salida), con stock apagado ventas no cambia, las empresas no se tocan entre sí y el consumo usa la versión de la variante SELLADA en la línea.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 900_000 });

const monto = (valor: string) => ({ moneda: "ARS", monto: valor });

describe.skipIf(base === null)("ventas con stock: cerrar descuenta, anular devuelve", () => {
  let m: MundoDeVentas;
  let stock: CasosDeUsoDeStock;
  /** Mientras no es `null`, la auditoría de esa acción falla (una falla en el MEDIO del cierre, después de que stock escribió). */
  let fallaAlAuditar: string | null = null;
  /** Mientras es `true`, los derechos de uso de las empresas muestran ENCENDIDA la perilla `produccion` (el plan de las pruebas no la enciende). */
  let produccionEncendida = false;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      stock: true,
      conexiones: 16,
      ajustarTx: (tx: TxDePrueba): TxDePrueba => ({
        ...tx,
        derechos: {
          ...tx.derechos,
          deLaEmpresa: async (contexto) => {
            const reales = await tx.derechos.deLaEmpresa(contexto);
            if (!produccionEncendida) return reales;
            return {
              ...reales,
              perillas: new Map(
                [...reales.perillas].map(([perilla, valor]) => [
                  perilla,
                  perilla === "produccion" && valor.tipo === "INTERRUPTOR"
                    ? { ...valor, encendida: true }
                    : valor,
                ]),
              ),
            };
          },
        },
        auditoria: {
          ...tx.auditoria,
          registrar: async (evento) => {
            if (fallaAlAuditar !== null && evento.accion === fallaAlAuditar) {
              throw new Error("falla inyectada en medio del cierre");
            }
            return tx.auditoria.registrar(evento);
          },
        },
      }),
    });
    stock = crearCasosDeUsoDeStock({
      transacciones: m.entorno as unknown as Transacciones<TxDeStock>,
      reglas: REGLAS_DE_PRUEBA_CON_STOCK,
    });
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  // ---- el escenario ---------------------------------------------------------------------------------------------------------------

  type Mundo = Readonly<{ e: EscenarioDeVentas; dep: string }>;
  /** Una empresa con su sucursal y su depósito de venta. */
  const mundoNuevo = async (): Promise<Mundo> => {
    const e = await m.escenario();
    const dep = await depositoDeBase(m.dueno, e, { deVenta: true });
    return { e, dep };
  };
  /** Un producto de reventa con su artículo, a $1000 y con esa existencia en el depósito de venta. */
  const reventa = async ({ e, dep }: Mundo, existencia = "10", precio = "1000") => {
    const a = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    await m.precio({
      empresa: e.empresa,
      producto: a.producto,
      precio,
      desde: "2026-01-01T00:00:00Z",
    });
    if (existencia !== "0") {
      valorDe(
        await stock.registrarEntrada(e.gerente, {
          clave: nuevoId(),
          depositoId: dep,
          motivo: "COMPRA",
          renglones: [{ productoId: a.producto, cantidad: existencia, unidadId: "UNIDAD" }],
        }),
      );
    }
    return a;
  };
  const existencia = (dep: string, articulo: string) => existenciaDe(m.dueno, dep, articulo);

  type Pedido = ReadonlyArray<
    Readonly<{ producto: string; cantidad?: string; extra?: Record<string, unknown> }>
  >;
  /** Abre la cuenta y le agrega las líneas (todavía sin cerrar). */
  const cuentaCon = async (
    e: EscenarioDeVentas,
    pedido: Pedido,
    contexto: ContextoOperativo = e.gerente,
    sucursal = e.sucursal,
  ) => {
    const cuenta = nuevoId();
    valorDe(await m.casos.abrirCuenta(contexto, { cuentaId: cuenta, sucursalId: sucursal }));
    const lineas: string[] = [];
    for (const l of pedido) {
      const lineaId = nuevoId();
      valorDe(
        await m.casos.agregarLinea(contexto, {
          cuentaId: cuenta,
          lineaId,
          productoId: l.producto,
          opcionIds: [],
          cantidad: l.cantidad ?? "1",
          ...l.extra,
        }),
      );
      lineas.push(lineaId);
    }
    return { cuenta, lineas };
  };
  const cerrar = (contexto: ContextoOperativo, cuenta: string, ejemplarId = nuevoId()) =>
    m.casos.cerrarCuenta(contexto, { cuentaId: cuenta, ejemplarId });
  /** Una venta cerrada (ticket EMITIDO). */
  const vender = async (mundo: Mundo, pedido: Pedido) => {
    const { cuenta, lineas } = await cuentaCon(mundo.e, pedido);
    const ejemplarId = nuevoId();
    const t = valorDe(await cerrar(mundo.e.gerente, cuenta, ejemplarId));
    return { cuenta, lineas, ...t };
  };
  /** La sucursal del ticket (la de trabajo de quien anula en estas pruebas). */
  const sucursalDelTicket = async (ticketId: string) =>
    (
      await m.filas<{ sucursal_id: string }>("select sucursal_id from ticket where id::text = $1", [
        ticketId,
      ])
    )[0]?.sucursal_id ?? "";
  const anular = async (
    contexto: ContextoOperativo,
    t: Readonly<{ ticketId: string; ejemplarId: string }>,
    extra: Record<string, unknown> = {},
  ) =>
    m.casos.anularTicket(contexto, {
      sucursalDeTrabajo: await sucursalDelTicket(t.ticketId),
      claveIdempotencia: nuevaClave(),
      ticketId: t.ticketId,
      ejemplarBaseId: t.ejemplarId,
      ejemplarNuevoId: nuevoId(),
      motivo: "Error del cajero",
      ...extra,
    });

  // ---- lo que quedó en la base ---------------------------------------------------------------------------------------------------

  const delEjemplar = (ejemplarId: string, clase: "SALIDA" | "ANULACION") =>
    m.filas<{
      id: string;
      clave_idempotencia: string;
      accion: string;
      deposito_id: string;
      fecha: string;
      hecho_en: Date;
      detalle: string | null;
      anula_a: string | null;
      registrado_por: string;
    }>(
      `select id, clave_idempotencia, accion, deposito_id, fecha_negocio::text as fecha, hecho_en, detalle, anula_a, registrado_por
         from movimiento_de_stock where origen_tipo = 'EJEMPLAR_DE_TICKET' and origen_id = $1 and clase = $2 order by registrado_en`,
      [ejemplarId, clase],
    );
  const renglonesDe = (movimientoId: string) =>
    m.filas<{ articulo_id: string; cantidad: string }>(
      "select articulo_id, cantidad::text as cantidad from renglon_de_movimiento where movimiento_id = $1 order by articulo_id",
      [movimientoId],
    );
  const contar = (tabla: string, empresa: string) =>
    m.contar(`select count(*) as n from ${tabla} where empresa_id = $1`, [empresa]);
  const numerador = async (e: EscenarioDeVentas) =>
    (
      await m.filas<{ ultimo: number }>(
        "select ultimo from numerador_ticket where empresa_id = $1 and sucursal_id = $2",
        [e.empresa, e.sucursal],
      )
    )[0]?.ultimo ?? 0;
  /** Todo lo que un cierre fallido no puede haber movido: ventas, caja, stock y auditoría. */
  const sinCambios = async (e: EscenarioDeVentas) => ({
    cuentas: await contar("cuenta_consumo", e.empresa),
    lineas: await contar("linea_cuenta", e.empresa),
    tickets: await contar("ticket", e.empresa),
    ejemplares: await contar("ticket_ejemplar", e.empresa),
    cobranzas: await contar("cobranza_de_ticket", e.empresa),
    movimientosDeCaja: await contar("movimiento_caja", e.empresa),
    movimientosDeStock: await contar("movimiento_de_stock", e.empresa),
    renglones: await contar("renglon_de_movimiento", e.empresa),
    auditoria: await contar("auditoria_empresa", e.empresa),
    ultimo: await numerador(e),
  });
  const cuentaEn = async (id: string) =>
    (await m.filas<{ estado: string }>("select estado from cuenta_consumo where id = $1", [id]))[0];
  const controla = async (lineaId: string) =>
    (
      await m.filas<{ c: boolean }>("select controla_stock as c from linea_cuenta where id = $1", [
        lineaId,
      ])
    )[0]?.c;
  const fijarNivel = (empresa: string, nivel: "PERMITIR" | "AVISAR") =>
    m.dueno.query(
      `insert into nivel_de_control (empresa_id, sucursal_id, control, nivel) values ($1, null, 'stock.existencia_negativa', $2)
       on conflict on constraint nivel_de_control_uk do update set nivel = excluded.nivel`,
      [empresa, nivel],
    );

  // ---- cerrar la cuenta descuenta ------------------------------------------------------------------------------------------------

  it("cerrar la cuenta descuenta de verdad: una salida por ejemplar, con la jornada del TICKET, la acción de ventas, el depósito de venta y la línea marcada", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    const t = await vender(mundo, [{ producto: a.producto, cantidad: "2" }]);

    expect(await existencia(dep, a.articulo)).toBe("8.0000");
    const salidas = await delEjemplar(t.ejemplarId, "SALIDA");
    expect(salidas).toHaveLength(1);
    const salida = salidas[0] as (typeof salidas)[number];
    expect(salida).toMatchObject({
      clave_idempotencia: `venta_${t.ejemplarId}`,
      accion: "cuentas.cerrar",
      deposito_id: dep,
      fecha: t.fechaNegocio,
      registrado_por: e.gerente.personaId,
    });
    expect(salida.hecho_en.toISOString()).toBe(e.gerente.ahora.toISOString());
    expect(await renglonesDe(salida.id)).toEqual([
      { articulo_id: a.articulo, cantidad: "-2.0000" },
    ]);
    expect(await controla(t.lineas[0] as string)).toBe(true);
    // La auditoría de la salida y la del ticket quedan en la misma historia, una vez cada una.
    expect(await m.auditoria(e.empresa, "TICKET_EMITIDO")).toHaveLength(1);
  });

  it("PRO-A: darle stock propio a un plato cambia lo que descuenta TODA venta que se cierre desde entonces, también una cuenta abierta con la línea agregada antes (`controla_stock` solo dice si la línea va a stock; el camino se decide al cerrar)", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    // Este caso mira QUÉ descuenta la venta, no el control: el stock propio nace en 0 y vender deja negativo (con DEC-STK-011 pediría confirmar).
    await fijarNivel(e.empresa, "PERMITIR");
    const harina = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA" });
    valorDe(
      await stock.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId: dep,
        motivo: "COMPRA",
        renglones: [{ productoId: harina.producto, cantidad: "100", unidadId: "UNIDAD" }],
      }),
    );
    const plato = await m.productoVendible(e.empresa, "500");
    valorDe(
      await stock.guardarComposicion(e.gerente, {
        productoId: plato,
        versionEsperada: 0,
        rinde: "1",
        componentes: [{ productoId: harina.producto, cantidad: "3", unidadId: "UNIDAD" }],
      }),
    );
    // La cuenta se abre y la línea se agrega ANTES de encenderlo: se sella `controla_stock`.
    const abierta = await cuentaCon(e, [{ producto: plato, cantidad: "1" }]);
    expect(await controla(abierta.lineas[0] as string)).toBe(true);
    produccionEncendida = true;
    try {
      const propio = valorDe(await stock.controlarArticulo(e.gerente, { productoId: plato }));
      // Cierra la cuenta que ya estaba abierta.
      const t1 = valorDe(await cerrar(e.gerente, abierta.cuenta));
      const salida1 = (await delEjemplar(t1.ejemplarId, "SALIDA"))[0] as { id: string };
      const renglones1 = await renglonesDe(salida1.id);
      // Una venta nueva (línea agregada DESPUÉS de encenderlo): descuenta el stock propio y deja los ingredientes.
      const t2 = await vender(mundo, [{ producto: plato, cantidad: "1" }]);
      const salida2 = (await delEjemplar(t2.ejemplarId, "SALIDA"))[0] as { id: string };
      const renglones2 = await renglonesDe(salida2.id);
      // SUPUESTO (DEC-PRO-001): el camino se decide al cerrar. La cuenta abierta al encender descuenta el stock propio (que nace en 0: queda negativo) y NO los ingredientes; se compensa al
      // cerrar una orden de producción. Sellar el camino en la línea necesita migración (mejora de la segunda tanda). Por eso: encender producción fuera de servicio o sin cuentas abiertas.
      const dePropio = (rs: typeof renglones1) =>
        rs.map((r) => r.articulo_id === propio.articuloId);
      const deHarina = (rs: typeof renglones1) => rs.map((r) => r.articulo_id === harina.articulo);
      expect({
        cuentaAbierta: [dePropio(renglones1), deHarina(renglones1)],
        ventaNueva: [dePropio(renglones2), deHarina(renglones2)],
      }).toEqual({ cuentaAbierta: [[true], [false]], ventaNueva: [[true], [false]] });
      expect(await existencia(dep, harina.articulo)).toBe("100.0000");
      expect(await existencia(dep, propio.articuloId)).toBe("-2.0000");
    } finally {
      produccionEncendida = false;
    }
  });

  it("solo descuenta lo que controla: una línea anulada no, un producto sin artículo ni receta no (la venta pasa, D140); una receta descuenta sus componentes", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    const anulada = await reventa(mundo, "10");
    const insumo = await articuloDeBase(m.dueno, e, { clase: "MATERIA_PRIMA" });
    valorDe(
      await stock.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId: dep,
        motivo: "COMPRA",
        renglones: [{ productoId: insumo.producto, cantidad: "100", unidadId: "UNIDAD" }],
      }),
    );
    const conReceta = await m.productoVendible(e.empresa, "500");
    valorDe(
      await stock.guardarComposicion(e.gerente, {
        productoId: conReceta,
        versionEsperada: 0,
        rinde: "1",
        componentes: [{ productoId: insumo.producto, cantidad: "3", unidadId: "UNIDAD" }],
      }),
    );
    // `e.producto` es un vendible sin artículo ni receta.
    const { cuenta, lineas } = await cuentaCon(e, [
      { producto: a.producto, cantidad: "1" },
      { producto: anulada.producto, cantidad: "5" },
      { producto: e.producto, cantidad: "1" },
      { producto: conReceta, cantidad: "2" },
    ]);
    const marcas: (boolean | undefined)[] = [];
    for (const id of lineas) marcas.push(await controla(id));
    expect(marcas).toEqual([true, true, false, true]);
    valorDe(
      await m.casos.anularLinea(e.gerente, {
        cuentaId: cuenta,
        lineaId: lineas[1] as string,
        motivo: "Error",
      }),
    );
    const ejemplarId = nuevoId();
    valorDe(await cerrar(e.gerente, cuenta, ejemplarId));

    expect(await existencia(dep, a.articulo)).toBe("9.0000");
    expect(await existencia(dep, anulada.articulo)).toBe("10.0000");
    expect(await existencia(dep, insumo.articulo)).toBe("94.0000");
    const [salida] = await delEjemplar(ejemplarId, "SALIDA");
    expect(await renglonesDe((salida as { id: string }).id)).toHaveLength(2);
  });

  it("una venta sin ninguna línea que controle no toca el libro: sin depósito de venta también pasa, y anularla no devuelve nada", async () => {
    const e = await m.escenario(); // sin depósito de venta
    const t = valorDe(
      await cerrar(e.gerente, (await cuentaCon(e, [{ producto: e.producto }])).cuenta),
    );
    expect(await contar("movimiento_de_stock", e.empresa)).toBe(0);
    valorDe(await anular(e.gerente, t));
    expect(await contar("movimiento_de_stock", e.empresa)).toBe(0);
  });

  // ---- una sola salida ------------------------------------------------------------------------------------------------------------

  it("I5b: cerrar dos veces la misma cuenta deja un solo ticket y UNA sola salida de stock (con el mismo ejemplar o con otro)", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    const { cuenta } = await cuentaCon(e, [{ producto: a.producto, cantidad: "2" }]);
    const ejemplarId = nuevoId();
    const primera = valorDe(await cerrar(e.gerente, cuenta, ejemplarId));
    const repetida = valorDe(await cerrar(e.gerente, cuenta, ejemplarId));
    const otroEjemplar = valorDe(await cerrar(e.gerente, cuenta, nuevoId()));
    expect(primera.yaEstabaCerrada).toBe(false);
    expect(repetida).toMatchObject({ ticketId: primera.ticketId, yaEstabaCerrada: true });
    expect(otroEjemplar).toMatchObject({ ticketId: primera.ticketId, yaEstabaCerrada: true });
    expect(await contar("ticket", e.empresa)).toBe(1);
    expect(await delEjemplar(ejemplarId, "SALIDA")).toHaveLength(1);
    expect(await contar("movimiento_de_stock", e.empresa)).toBe(2); // la entrada y la salida
    expect(await existencia(dep, a.articulo)).toBe("8.0000");
  });

  it("dos clics a la vez sobre la misma cuenta: un ticket, una salida y la existencia baja una sola vez", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const { cuenta } = await cuentaCon(e, [{ producto: a.producto, cantidad: "1" }]);
      const ejemplarId = nuevoId();
      m.armarBarrera(2);
      try {
        const orden = ronda % 2 === 0 ? [0, 1] : [1, 0];
        const r = await Promise.all(
          orden.map(() => firme(() => cerrar(e.gerente, cuenta, ejemplarId))),
        );
        expect(r.every((x) => x.ok)).toBe(true);
      } finally {
        m.soltarBarrera();
      }
      expect(await delEjemplar(ejemplarId, "SALIDA")).toHaveLength(1);
    }
    expect(await contar("ticket", e.empresa)).toBe(RONDAS);
    expect(await existencia(dep, a.articulo)).toBe(`${10 - RONDAS}.0000`);
  });

  it("dos cierres a la vez de DOS cuentas que descuentan lo mismo: ninguna pisa a la otra y la existencia refleja las dos", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    const una = await cuentaCon(e, [{ producto: a.producto, cantidad: "3" }]);
    const otra = await cuentaCon(e, [{ producto: a.producto, cantidad: "4" }]);
    m.armarBarrera(2);
    try {
      const r = await Promise.all([
        firme(() => cerrar(e.gerente, una.cuenta)),
        firme(() => cerrar(e.gerente, otra.cuenta)),
      ]);
      expect(r.every((x) => x.ok)).toBe(true);
    } finally {
      m.soltarBarrera();
    }
    expect(await existencia(dep, a.articulo)).toBe("3.0000");
    expect(await contar("ticket", e.empresa)).toBe(2);
    expect(await numerador(e)).toBe(2);
  });

  // ---- anular devuelve ------------------------------------------------------------------------------------------------------------

  it("anular el ticket de un producto que se ocultó después devuelve el stock y lo nombra para avisar; anular de nuevo no suma (dueño, 29/12/2026)", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    const t = await vender(mundo, [{ producto: a.producto, cantidad: "4" }]);
    await disponibilidadDeBase(m.dueno, e.empresa, a.producto, null, true);
    const [{ nombre }] = (
      await m.dueno.query<{ nombre: string }>("select nombre from producto where id = $1", [
        a.producto,
      ])
    ).rows as [{ nombre: string }];

    expect(valorDe(await anular(e.gerente, t))).toMatchObject({ productosOcultos: [nombre] });
    expect(await existencia(dep, a.articulo)).toBe("10.0000");
    expect(await anular(e.gerente, t)).toMatchObject({ ok: false });
    expect(await existencia(dep, a.articulo)).toBe("10.0000");
  });

  it("anular el ticket devuelve la salida entera, con la clave derivada, la acción de ventas y el número del ticket; anular de nuevo no devuelve dos veces", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    const t = await vender(mundo, [{ producto: a.producto, cantidad: "4" }]);
    expect(await existencia(dep, a.articulo)).toBe("6.0000");

    const clave = nuevaClave();
    const entrada = {
      claveIdempotencia: clave,
      ticketId: t.ticketId,
      ejemplarBaseId: t.ejemplarId,
      ejemplarNuevoId: nuevoId(),
      motivo: "¡Se equivocó el cajero!", // válido para ventas; el detalle de stock no admite el «!»: no viaja
      sucursalDeTrabajo: e.sucursal,
    };
    const primera = valorDe(await m.casos.anularTicket(e.gerente, entrada));
    const repetida = valorDe(await m.casos.anularTicket(e.gerente, entrada));
    expect(primera.yaExistia).toBe(false);
    expect(repetida.yaExistia).toBe(true);
    // Con otra clave el ticket ya está anulado: error de ventas, y stock no se toca.
    expect(await anular(e.gerente, t)).toMatchObject({ ok: false });

    const anulaciones = await delEjemplar(t.ejemplarId, "ANULACION");
    expect(anulaciones).toHaveLength(1);
    const [salida] = await delEjemplar(t.ejemplarId, "SALIDA");
    expect(anulaciones[0]).toMatchObject({
      clave_idempotencia: `anulacion_venta_${t.ejemplarId}`,
      accion: "tickets.corregir",
      detalle: `Anulación del ticket ${t.numero}`,
      anula_a: (salida as { id: string }).id,
      deposito_id: dep,
    });
    expect(await existencia(dep, a.articulo)).toBe("10.0000");
  });

  it("anular en dos clics a la vez devuelve una sola vez", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const t = await vender(mundo, [{ producto: a.producto, cantidad: "2" }]);
      const entrada = {
        claveIdempotencia: nuevaClave(),
        ticketId: t.ticketId,
        ejemplarBaseId: t.ejemplarId,
        ejemplarNuevoId: nuevoId(),
        motivo: "Error del cajero",
        sucursalDeTrabajo: e.sucursal,
      };
      m.armarBarrera(2);
      try {
        const r = await Promise.all([
          firme(() => m.casos.anularTicket(e.gerente, entrada)),
          firme(() => m.casos.anularTicket(e.gerente, entrada)),
        ]);
        expect(r.every((x) => x.ok)).toBe(true);
      } finally {
        m.soltarBarrera();
      }
      expect(await delEjemplar(t.ejemplarId, "ANULACION")).toHaveLength(1);
    }
    expect(await existencia(dep, a.articulo)).toBe("10.0000");
  });

  it("anular no exige el módulo activo: con stock apagado se devuelve lo que ya se había descontado", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    const t = await vender(mundo, [{ producto: a.producto, cantidad: "3" }]);
    m.apagarStock();
    try {
      valorDe(await anular(e.gerente, t));
    } finally {
      m.encenderStock();
    }
    expect(await delEjemplar(t.ejemplarId, "ANULACION")).toHaveLength(1);
    expect(await existencia(dep, a.articulo)).toBe("10.0000");
  });

  // ---- una falla revierte todo ----------------------------------------------------------------------------------------------------

  const noDescontadosDe = async (empresa: string) =>
    (
      await m.dueno.query<{ entidad: string; despues: Record<string, unknown> }>(
        "select entidad, despues from auditoria_empresa where empresa_id = $1 and accion = 'STOCK_NO_DESCONTADO' order by id",
        [empresa],
      )
    ).rows;

  it("quien cobra sin permiso de stock recibe los NOMBRES de lo que no se descontó, y otra empresa no recibe nada (DEC-STK-034)", async () => {
    const e = await m.escenario();
    const otra = await m.escenario();
    const a = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    await m.precio({
      empresa: e.empresa,
      producto: a.producto,
      precio: "1000",
      desde: "2026-01-01T00:00:00Z",
    });
    const { cuenta } = await cuentaCon(e, [{ producto: a.producto, cantidad: "2" }]);
    const ejemplarId = nuevoId();
    valorDe(await cerrar(e.operador, cuenta, ejemplarId));
    const consulta = crearConsultaDeStockNoDescontado({
      transacciones: m.entorno,
      reglas: REGLAS_DE_PRUEBA_CON_STOCK,
      stock: crearLecturaDeStockNoDescontado(REGLAS_DE_PRUEBA_CON_STOCK),
    });
    const [{ nombre }] = (
      await m.dueno.query<{ nombre: string }>("select nombre from producto where id = $1", [
        a.producto,
      ])
    ).rows as [{ nombre: string }];
    expect(valorDe(await consulta.stockNoDescontadoDeUnaVenta(e.operador, { ejemplarId }))).toEqual(
      [nombre],
    );
    expect(
      valorDe(await consulta.stockNoDescontadoDeUnaVenta(otra.operador, { ejemplarId })),
    ).toEqual([]);
  });

  it("sin depósito de venta la venta se cierra igual, no descuenta y queda anotado producto, cantidad y motivo una sola vez (dueño, 29/12/2026: «Avisa y cobra»)", async () => {
    const e = await m.escenario();
    const otra = await m.escenario();
    const a = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    await m.precio({
      empresa: e.empresa,
      producto: a.producto,
      precio: "1000",
      desde: "2026-01-01T00:00:00Z",
    });
    // Un depósito que NO es de venta no alcanza para descontar.
    const dep = await depositoDeBase(m.dueno, e, { deVenta: false });
    const { cuenta } = await cuentaCon(e, [{ producto: a.producto, cantidad: "2" }]);

    const [uno, dos] = await Promise.all([cerrar(e.gerente, cuenta), cerrar(e.gerente, cuenta)]);
    expect(valorDe(uno)).toMatchObject({ numero: 1 });
    expect(valorDe(dos)).toMatchObject({ numero: 1 });
    expect(valorDe(await cerrar(e.gerente, cuenta))).toMatchObject({ numero: 1 });

    expect(await existencia(dep, a.articulo)).toBe("0");
    expect(await noDescontadosDe(e.empresa)).toEqual([
      {
        entidad: "ejemplar_de_ticket",
        despues: {
          renglon: expect.stringMatching(/^[0-9a-f-]{36}:0$/) as string,
          venta: {
            productoId: a.producto,
            unidadDeVentaId: "UNIDAD",
            varianteVersionDeOpcionId: null,
            opciones: [],
          },
          productoId: a.producto,
          cantidades: ["2.0000"],
          motivo: "SIN_DEPOSITO_DE_VENTA",
          sucursalId: e.sucursal,
        },
      },
    ]);
    expect(await noDescontadosDe(otra.empresa)).toEqual([]);
  });

  it("con el control en AVISAR una salida que deja la existencia en negativo frena TODO el cierre (EXISTENCIA_NEGATIVA_SIN_CONFIRMAR, DEC-STK-011) y no queda ni ticket ni salida; en PERMITIR pasa", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "1");
    await fijarNivel(e.empresa, "AVISAR");
    const { cuenta } = await cuentaCon(e, [{ producto: a.producto, cantidad: "2" }]);
    const antes = await sinCambios(e);

    const r = await cerrar(e.gerente, cuenta);
    expect(r).toMatchObject({
      ok: false,
      error: { error: "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR" },
    });
    expect(await sinCambios(e)).toEqual(antes);
    expect(await existencia(dep, a.articulo)).toBe("1.0000");
    expect((await cuentaEn(cuenta))?.estado).toBe("ABIERTA");

    await fijarNivel(e.empresa, "PERMITIR");
    valorDe(await cerrar(e.gerente, cuenta));
    expect(await existencia(dep, a.articulo)).toBe("-1.0000");
  });

  it("con el control en AVISAR y la confirmación EXISTENCIA_NEGATIVA el cierre pasa: una salida, existencia en negativo y la excepción auditada con la persona (DEC-STK-011 y DEC-STK-015)", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "1");
    await fijarNivel(e.empresa, "AVISAR");
    const { cuenta } = await cuentaCon(e, [{ producto: a.producto, cantidad: "2" }]);
    const ejemplarId = nuevoId();
    const cerrado = valorDe(
      await m.casos.cerrarCuenta(e.gerente, {
        cuentaId: cuenta,
        ejemplarId,
        confirmaciones: ["EXISTENCIA_NEGATIVA"],
      }),
    );
    expect(cerrado).toMatchObject({ numero: 1, yaEstabaCerrada: false });
    expect(await existencia(dep, a.articulo)).toBe("-1.0000");
    const excepciones = await m.filas<{ actor_persona_id: string; creado_en: Date }>(
      `select actor_persona_id, creado_en from auditoria_empresa
        where empresa_id = $1 and accion = 'CONTROL_EXCEPCION' and despues->>'control' = 'stock.existencia_negativa'`,
      [e.empresa],
    );
    expect(excepciones).toHaveLength(1);
    expect(excepciones[0]?.actor_persona_id).toBe(e.gerente.personaId);
    // «Cuándo»: la excepción lleva su momento, el mismo del movimiento que dejó la existencia en negativo.
    expect(excepciones[0]?.creado_en).toBeInstanceOf(Date);
    const desfase = await m.filas<{ segundos: number }>(
      `select abs(extract(epoch from (a.creado_en - mv.registrado_en)))::float8 as segundos
         from auditoria_empresa a join movimiento_de_stock mv on mv.id::text = a.entidad_id
        where a.empresa_id = $1 and a.accion = 'CONTROL_EXCEPCION'`,
      [e.empresa],
    );
    expect(desfase).toHaveLength(1);
    expect(desfase[0]?.segundos).toBeLessThan(60);
  });

  it("el aviso del cierre (DEC-STK-025): el ejemplar del ticket da los artículos que quedaron en negativo con esa venta; repetir el cierre no suma otra excepción y una venta sin negativo no tiene nada que avisar", async () => {
    const mundo = await mundoNuevo();
    const { e } = mundo;
    const consultas = crearConsultasDeStock({
      transacciones: m.entorno as unknown as Transacciones<TxDeConsultasDeStock>,
      reglas: m.reglas,
    });
    await fijarNivel(e.empresa, "PERMITIR");
    const falta = await reventa(mundo, "1");
    const alcanza = await reventa(mundo, "10");
    const { cuenta } = await cuentaCon(e, [{ producto: falta.producto, cantidad: "3" }]);
    const ejemplarId = nuevoId();
    const cerrar2 = () => m.casos.cerrarCuenta(e.gerente, { cuentaId: cuenta, ejemplarId });
    valorDe(await cerrar2());
    const repetido = valorDe(await cerrar2());
    expect(repetido.yaEstabaCerrada).toBe(true);
    const avisadas = valorDe(
      await consultas.excepcionesDeNegativoDeUnaVenta(e.gerente, { ejemplarId }),
    );
    expect(avisadas.map((x) => [x.productoId, x.existenciaResultante, x.origenTipo])).toEqual([
      [falta.producto, "-2.0000", "EJEMPLAR_DE_TICKET"],
    ]);
    expect(avisadas[0]?.nombre).toEqual(expect.any(String));
    expect(
      await m.filas(
        `select 1 from auditoria_empresa where empresa_id = $1 and accion = 'CONTROL_EXCEPCION'`,
        [e.empresa],
      ),
    ).toHaveLength(1);
    // Una venta que alcanza no deja nada que avisar.
    const sinFalta = await cuentaCon(e, [{ producto: alcanza.producto, cantidad: "2" }]);
    const otroEjemplar = nuevoId();
    valorDe(
      await m.casos.cerrarCuenta(e.gerente, {
        cuentaId: sinFalta.cuenta,
        ejemplarId: otroEjemplar,
      }),
    );
    expect(
      valorDe(
        await consultas.excepcionesDeNegativoDeUnaVenta(e.gerente, { ejemplarId: otroEjemplar }),
      ),
    ).toEqual([]);
    // Un ejemplar mal formado no revienta ni devuelve lo de otro.
    expect(
      valorDe(
        await consultas.excepcionesDeNegativoDeUnaVenta(e.gerente, { ejemplarId: "no-es-un-id" }),
      ),
    ).toEqual([]);
  });

  it("una falla en el MEDIO del cierre, después de que stock escribió, deja todo como estaba: ni número, ni ticket, ni salida; el reintento cierra", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    const { cuenta } = await cuentaCon(e, [{ producto: a.producto, cantidad: "2" }]);
    const antes = await sinCambios(e);
    fallaAlAuditar = "CUENTA_CERRADA";
    try {
      await expect(cerrar(e.gerente, cuenta)).rejects.toThrow(/falla inyectada/);
    } finally {
      fallaAlAuditar = null;
    }
    expect(await sinCambios(e)).toEqual(antes);
    expect(await existencia(dep, a.articulo)).toBe("10.0000");
    valorDe(await cerrar(e.gerente, cuenta));
    expect(await existencia(dep, a.articulo)).toBe("8.0000");
  });

  it("una falla al anular, después de que stock devolvió, deja el ticket sin anular y la salida sin devolver", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    const t = await vender(mundo, [{ producto: a.producto, cantidad: "2" }]);
    const antes = await sinCambios(e);
    fallaAlAuditar = "TICKET_ANULADO";
    try {
      await expect(anular(e.gerente, t)).rejects.toThrow(/falla inyectada/);
    } finally {
      fallaAlAuditar = null;
    }
    expect(await sinCambios(e)).toEqual(antes);
    expect(await delEjemplar(t.ejemplarId, "ANULACION")).toHaveLength(0);
    expect(await existencia(dep, a.articulo)).toBe("8.0000");
  });

  // ---- stock apagado --------------------------------------------------------------------------------------------------------------

  it("con stock apagado ventas no cambia: ninguna línea controla, no se mira el depósito, no se escribe nada en el libro", async () => {
    const e = await m.escenario(); // ni siquiera tiene depósito de venta
    const a = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    await m.precio({
      empresa: e.empresa,
      producto: a.producto,
      precio: "1000",
      desde: "2026-01-01T00:00:00Z",
    });
    m.apagarStock();
    try {
      const { cuenta, lineas } = await cuentaCon(e, [{ producto: a.producto, cantidad: "2" }]);
      expect(await controla(lineas[0] as string)).toBe(false);
      const t = valorDe(await cerrar(e.gerente, cuenta));
      expect(t).toMatchObject({ numero: 1, estado: "EMITIDO" });
      valorDe(await anular(e.gerente, t));
    } finally {
      m.encenderStock();
    }
    expect(await contar("movimiento_de_stock", e.empresa)).toBe(0);
  });

  it("si el módulo se apagó con la cuenta abierta, el cierre no llama a stock (aunque la línea quedó marcada) y no exige depósito", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    const { cuenta, lineas } = await cuentaCon(e, [{ producto: a.producto, cantidad: "2" }]);
    expect(await controla(lineas[0] as string)).toBe(true);
    m.apagarStock();
    try {
      valorDe(await cerrar(e.gerente, cuenta));
    } finally {
      m.encenderStock();
    }
    expect(await existencia(dep, a.articulo)).toBe("10.0000");
    expect(await contar("movimiento_de_stock", e.empresa)).toBe(1); // solo la entrada
  });

  // ---- el mostrador (venderYCobrar) -----------------------------------------------------------------------------------------------

  const pedidoDeMostrador = (
    e: EscenarioDeVentas,
    caja: Awaited<ReturnType<MundoDeVentas["cajaAbierta"]>>,
    producto: string,
    cantidad: string,
    total: string,
    sucursal = e.sucursal,
  ) => ({
    claveIdempotencia: nuevaClave(),
    cuentaId: nuevoId(),
    ejemplarId: nuevoId(),
    sucursalId: sucursal,
    lineas: [{ lineaId: nuevoId(), productoId: producto, opcionIds: [], cantidad }],
    totalEsperado: monto(total),
    cobro: {
      cajaId: caja.cajaId,
      cobros: [
        {
          medioDePagoId: caja.medios["EFECTIVO"] as string,
          cuentaDeCobroId: null,
          importe: monto(total),
        },
      ],
    },
  });

  it("venderYCobrar descuenta con la jornada de la sesión de caja y repetirlo (o hacer dos clics a la vez) deja una sola salida", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "10");
    const caja = await m.cajaAbierta(e);
    const pedido = pedidoDeMostrador(e, caja, a.producto, "2", "2000.00");
    const primera = valorDe(await m.casos.venderYCobrar(e.gerente, pedido));
    expect(primera).toMatchObject({ estado: "COBRADO", yaExistia: false });
    const repetida = valorDe(await m.casos.venderYCobrar(e.gerente, pedido));
    expect(repetida).toMatchObject({ ticketId: primera.ticketId, yaExistia: true });
    const [salida] = await delEjemplar(pedido.ejemplarId, "SALIDA");
    expect(salida).toMatchObject({ fecha: caja.fechaDeNegocio, accion: "cuentas.cerrar" });
    expect(await existencia(dep, a.articulo)).toBe("8.0000");

    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const otro = pedidoDeMostrador(e, caja, a.producto, "1", "1000.00");
      m.armarBarrera(2);
      try {
        const r = await Promise.all([
          firme(() => m.casos.venderYCobrar(e.gerente, otro)),
          firme(() => m.casos.venderYCobrar(e.gerente, otro)),
        ]);
        expect(r.every((x) => x.ok)).toBe(true);
      } finally {
        m.soltarBarrera();
      }
      expect(await delEjemplar(otro.ejemplarId, "SALIDA")).toHaveLength(1);
    }
    expect(await existencia(dep, a.articulo)).toBe(`${8 - RONDAS}.0000`);
  });

  it("venderYCobrar sin depósito de venta cobra igual y queda anotado lo que no se descontó", async () => {
    const e = await m.escenario();
    const a = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    await m.precio({
      empresa: e.empresa,
      producto: a.producto,
      precio: "1000",
      desde: "2026-01-01T00:00:00Z",
    });
    const caja = await m.cajaAbierta(e);
    const r = await m.casos.venderYCobrar(
      e.gerente,
      pedidoDeMostrador(e, caja, a.producto, "1", "1000.00"),
    );
    expect(r).toMatchObject({ ok: true });
    expect(await noDescontadosDe(e.empresa)).toHaveLength(1);
  });

  it("venderYCobrar con una existencia que el control frena (AVISAR sin confirmar) no cobra: ni cuenta, ni ticket, ni movimiento de caja, ni salida", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "1");
    await fijarNivel(e.empresa, "AVISAR");
    const caja = await m.cajaAbierta(e);
    const antes = await sinCambios(e);
    const r = await m.casos.venderYCobrar(
      e.gerente,
      pedidoDeMostrador(e, caja, a.producto, "2", "2000.00"),
    );
    expect(r).toMatchObject({
      ok: false,
      error: { error: "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR" },
    });
    expect(await sinCambios(e)).toEqual(antes);
    expect(await existencia(dep, a.articulo)).toBe("1.0000");
  });

  // ---- aislamiento ----------------------------------------------------------------------------------------------------------------

  it("las empresas no se tocan: dos empresas venden a la vez y cada una descuenta de SU depósito y SU libro", async () => {
    const a = await mundoNuevo();
    const b = await mundoNuevo();
    const deA = await reventa(a, "10");
    const deB = await reventa(b, "10");
    const una = await cuentaCon(a.e, [{ producto: deA.producto, cantidad: "3" }]);
    const otra = await cuentaCon(b.e, [{ producto: deB.producto, cantidad: "5" }]);
    m.armarBarrera(2);
    try {
      const r = await Promise.all([
        firme(() => cerrar(a.e.gerente, una.cuenta)),
        firme(() => cerrar(b.e.gerente, otra.cuenta)),
      ]);
      expect(r.every((x) => x.ok)).toBe(true);
    } finally {
      m.soltarBarrera();
    }
    expect(await existencia(a.dep, deA.articulo)).toBe("7.0000");
    expect(await existencia(b.dep, deB.articulo)).toBe("5.0000");
    expect(
      await m.filas(
        `select distinct empresa_id from movimiento_de_stock where deposito_id = $1 and clase = 'SALIDA'`,
        [a.dep],
      ),
    ).toEqual([{ empresa_id: a.e.empresa }]);
    // La empresa B no puede descontar del depósito de A: el depósito de venta lo busca ventas en SU empresa y sucursal.
    expect(await contar("movimiento_de_stock", b.e.empresa)).toBe(2);
    expect(await contar("movimiento_de_stock", a.e.empresa)).toBe(2);
  });

  it("una sucursal descuenta de SU depósito de venta, no del de la otra de la misma empresa", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const depNorte = await depositoDeBase(
      m.dueno,
      { empresa: e.empresa, sucursal: e.otraSucursal },
      {
        deVenta: true,
      },
    );
    const a = await reventa(mundo, "10");
    valorDe(
      await stock.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId: depNorte,
        motivo: "COMPRA",
        renglones: [{ productoId: a.producto, cantidad: "10", unidadId: "UNIDAD" }],
      }),
    );
    const { cuenta } = await cuentaCon(
      e,
      [{ producto: a.producto, cantidad: "2" }],
      e.gerente,
      e.otraSucursal,
    );
    valorDe(await cerrar(e.gerente, cuenta));
    expect(await existencia(depNorte, a.articulo)).toBe("8.0000");
    expect(await existencia(dep, a.articulo)).toBe("10.0000");
  });

  // ---- el sellado de la variante --------------------------------------------------------------------------------------------------

  /**
   * Un producto de reventa con artículo propio, un tamaño chico (factor 1) y uno grande (factor 1,5, $3000) y un adicional que consume 100 de un
   * insumo y ESCALA con el tamaño; devuelve lo que hace falta para vender y para cambiar el factor del grande después.
   */
  const conTamanos = async ({ e, dep }: Mundo) => {
    const a = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    const insumo = await articuloDeBase(m.dueno, e, { clase: "INSUMO" });
    for (const [articulo, cantidad] of [
      [a, "100"],
      [insumo, "1000"],
    ] as const) {
      valorDe(
        await stock.registrarEntrada(e.gerente, {
          clave: nuevoId(),
          depositoId: dep,
          motivo: "COMPRA",
          renglones: [{ productoId: articulo.producto, cantidad, unidadId: "UNIDAD" }],
        }),
      );
    }
    await m.dueno.query("begin");
    let grande: { opcion: string; version: string };
    let queso: { opcion: string; version: string };
    try {
      const tamano = await grupoDeBase(m.dueno, e.empresa, a.producto, {
        clase: "VARIANTE",
        esTamano: true,
        nombre: "Tamano",
      });
      await opcionDeBase(m.dueno, e.empresa, a.producto, tamano, { nombre: "Chico", factor: "1" });
      grande = await opcionDeBase(m.dueno, e.empresa, a.producto, tamano, {
        nombre: "Grande",
        factor: "1.5",
      });
      const extras = await grupoDeBase(m.dueno, e.empresa, a.producto, {
        clase: "ADICIONAL",
        nombre: "Extras",
      });
      queso = await opcionDeBase(m.dueno, e.empresa, a.producto, extras, { nombre: "Queso" });
      await m.dueno.query(
        "insert into consumo_de_opcion (empresa_id, version_de_opcion_id, numero, insumo_id, cantidad, escala_con_tamano) values ($1, $2, 1, $3, '100', true)",
        [e.empresa, queso.version, insumo.producto],
      );
      await m.dueno.query("commit");
    } catch (error) {
      await m.dueno.query("rollback");
      throw error;
    }
    await m.precio({
      empresa: e.empresa,
      producto: a.producto,
      opcion: grande.opcion,
      precio: "3000",
      desde: "2026-01-01T00:00:00Z",
    });
    /** Sube el factor del tamaño grande: una versión NUEVA (lo ya vendido no se reescribe), la vigente de ahora en más. */
    const cambiarFactorDelGrande = async (numero: number, factor: string) => {
      const version = nuevoId();
      await m.dueno.query(
        `insert into version_de_opcion (id, empresa_id, opcion_id, numero, nombre, recargo, factor_de_tamano, creado_en)
         values ($1, $2, $3, $4, 'Grande', 0, $5, now())`,
        [version, e.empresa, grande.opcion, numero, factor],
      );
      return version;
    };
    return { a, insumo, grande, queso, cambiarFactorDelGrande };
  };

  it("la línea sella la versión del tamaño que se vendió: el consumo usa ESE factor aunque después cambie el vigente, y la venta siguiente usa el nuevo", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const t = await conTamanos(mundo);
    const venta = (cantidad: string) =>
      cuentaCon(e, [
        {
          producto: t.a.producto,
          cantidad,
          extra: { varianteId: t.grande.opcion, opcionIds: [t.queso.opcion] },
        },
      ]);

    // Se agrega la línea con el factor 1,5 vigente y se la deja ABIERTA: el catálogo cambia ANTES de cerrar.
    const abierta = await venta("2");
    const linea = (
      await m.filas<{ v: string | null; vn: string | null }>(
        "select variante_version_de_opcion_id as v, variante_nombre as vn from linea_cuenta where id = $1",
        [abierta.lineas[0]],
      )
    )[0];
    expect(linea).toEqual({ v: t.grande.version, vn: "Grande" });
    const nueva = await t.cambiarFactorDelGrande(2, "2");
    expect(nueva).not.toBe(t.grande.version);
    const ejemplarId = nuevoId();
    valorDe(await cerrar(e.gerente, abierta.cuenta, ejemplarId));

    // queso: 100 × 2 × 1,5 (el factor SELLADO) = 300; con el factor de hoy (2) serían 400. El artículo propio: 2.
    expect(await existencia(dep, t.insumo.articulo)).toBe("700.0000");
    expect(await existencia(dep, t.a.articulo)).toBe("98.0000");
    const [salida] = await delEjemplar(ejemplarId, "SALIDA");
    expect(await renglonesDe((salida as { id: string }).id)).toEqual(
      expect.arrayContaining([{ articulo_id: t.insumo.articulo, cantidad: "-300.0000" }]),
    );

    // Una venta NUEVA sella la versión de hoy (factor 2): 100 × 1 × 2 = 200.
    const otra = await venta("1");
    expect(
      (
        await m.filas<{ v: string }>(
          "select variante_version_de_opcion_id as v from linea_cuenta where id = $1",
          [otra.lineas[0]],
        )
      )[0]?.v,
    ).toBe(nueva);
    valorDe(await cerrar(e.gerente, otra.cuenta));
    expect(await existencia(dep, t.insumo.articulo)).toBe("500.0000");
  });

  it("una línea sin variante no sella versión", async () => {
    const mundo = await mundoNuevo();
    const a = await reventa(mundo, "10");
    const { lineas } = await cuentaCon(mundo.e, [{ producto: a.producto }]);
    expect(
      (
        await m.filas<{ v: string | null }>(
          "select variante_version_de_opcion_id as v from linea_cuenta where id = $1",
          [lineas[0]],
        )
      )[0]?.v,
    ).toBeNull();
  });

  // ---- DEC-STK-011: vender sin existencias avisa y pide confirmar --------------------------------------------------------------------

  /** Los avisos «va a quedar en negativo» que la venta confirmó: quién, cuándo y sobre qué movimiento (con su depósito, producto y existencia resultante). */
  const excepcionesDeNegativo = (empresa: string) =>
    m.filas<{
      actor_persona_id: string | null;
      creado_en: Date;
      entidad: string;
      entidad_id: string;
      despues: {
        control: string;
        nivel: string;
        avisoAceptado: boolean;
        depositoId: string;
        productoId: string;
        existenciaResultante: string;
      };
    }>(
      `select actor_persona_id, creado_en, entidad, entidad_id, despues from auditoria_empresa
        where empresa_id = $1 and accion = 'CONTROL_EXCEPCION' and despues->>'control' = 'stock.existencia_negativa'`,
      [empresa],
    );
  const filasDeNivel = (empresa: string) =>
    m.contar(
      "select count(*) as n from nivel_de_control where empresa_id = $1 and control = 'stock.existencia_negativa'",
      [empresa],
    );

  it("empresa SIN fila de nivel (como nace una nueva): vender sin existencias no cobra nada y pide confirmar; confirmando con el mismo pedido se cobra, queda en negativo y la excepción lleva quién y cuándo", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "0");
    expect(await filasDeNivel(e.empresa)).toBe(0);
    const caja = await m.cajaAbierta(e);
    const antes = await sinCambios(e);
    const pedido = pedidoDeMostrador(e, caja, a.producto, "1", "1000.00");

    expect(await m.casos.venderYCobrar(e.gerente, pedido)).toMatchObject({
      ok: false,
      error: {
        error: "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR",
        detalle: [{ productoId: a.producto, depositoId: dep, existenciaResultante: "-1.0000" }],
      },
    });
    // Ni cuenta, ni ticket, ni cobro, ni movimiento de caja ni de stock, ni auditoría, ni número consumido.
    expect(await sinCambios(e)).toEqual(antes);
    expect(Number(await existencia(dep, a.articulo))).toBe(0);

    // El reenvío con la MISMA clave y los mismos ids, ahora confirmando: el rechazo no consumió la clave.
    const confirmado = { ...pedido, confirmaciones: ["EXISTENCIA_NEGATIVA"] };
    const venta = valorDe(await m.casos.venderYCobrar(e.gerente, confirmado));
    expect(venta).toMatchObject({ estado: "COBRADO", yaExistia: false });
    expect(await existencia(dep, a.articulo)).toBe("-1.0000");
    const [salida] = await delEjemplar(pedido.ejemplarId, "SALIDA");
    const excepciones = await excepcionesDeNegativo(e.empresa);
    expect(excepciones).toHaveLength(1);
    expect(excepciones[0]).toMatchObject({
      actor_persona_id: e.gerente.personaId,
      entidad: "movimiento_de_stock",
      entidad_id: salida?.id,
      despues: {
        nivel: "AVISAR",
        avisoAceptado: true,
        depositoId: dep,
        productoId: a.producto,
        existenciaResultante: "-1.0000",
      },
    });
    // «Cuándo»: la excepción lleva su momento, el mismo del movimiento que dejó la existencia en negativo.
    expect(excepciones[0]?.creado_en).toBeInstanceOf(Date);
    const desfase = await m.filas<{ segundos: number }>(
      `select abs(extract(epoch from (a.creado_en - mv.registrado_en)))::float8 as segundos
         from auditoria_empresa a join movimiento_de_stock mv on mv.id::text = a.entidad_id
        where a.empresa_id = $1 and a.accion = 'CONTROL_EXCEPCION'`,
      [e.empresa],
    );
    expect(desfase).toHaveLength(1);
    expect(desfase[0]?.segundos).toBeLessThan(60);
  });

  it("idempotencia: repetir la venta confirmada (misma clave) y el doble clic en «Confirmar» dejan UNA venta, UN descuento y UNA excepción", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "0");
    const caja = await m.cajaAbierta(e);
    const pedido = {
      ...pedidoDeMostrador(e, caja, a.producto, "1", "1000.00"),
      confirmaciones: ["EXISTENCIA_NEGATIVA"],
    };
    const primera = valorDe(await m.casos.venderYCobrar(e.gerente, pedido));
    const repetida = valorDe(await m.casos.venderYCobrar(e.gerente, pedido));
    expect(repetida).toMatchObject({ ticketId: primera.ticketId, yaExistia: true });

    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const otro = {
        ...pedidoDeMostrador(e, caja, a.producto, "1", "1000.00"),
        confirmaciones: ["EXISTENCIA_NEGATIVA"],
      };
      m.armarBarrera(2);
      try {
        const r = await Promise.all([
          firme(() => m.casos.venderYCobrar(e.gerente, otro)),
          firme(() => m.casos.venderYCobrar(e.gerente, otro)),
        ]);
        expect(r.every((x) => x.ok)).toBe(true);
      } finally {
        m.soltarBarrera();
      }
      expect(await delEjemplar(otro.ejemplarId, "SALIDA")).toHaveLength(1);
    }
    expect(await existencia(dep, a.articulo)).toBe(`${-1 - RONDAS}.0000`);
    expect(await excepcionesDeNegativo(e.empresa)).toHaveLength(1 + RONDAS);
    expect(await contar("ticket", e.empresa)).toBe(1 + RONDAS);
  });

  it("concurrencia: con existencia 1, dos ventas simultáneas del mismo artículo: una pasa sin aviso y la otra pide confirmar; nunca quedan las dos con −1 (50 rondas)", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const caja = await m.cajaAbierta(e);
    for (let ronda = 0; ronda < 50; ronda++) {
      const a = await reventa(mundo, "1");
      const pedidos = [
        pedidoDeMostrador(e, caja, a.producto, "1", "1000.00"),
        pedidoDeMostrador(e, caja, a.producto, "1", "1000.00"),
      ] as const;
      m.armarBarrera(2);
      let r;
      try {
        r = await Promise.all(pedidos.map((p) => firme(() => m.casos.venderYCobrar(e.gerente, p))));
      } finally {
        m.soltarBarrera();
      }
      const pasaron = r.filter((x) => x.ok);
      const avisadas = r.filter(
        (x) =>
          !x.ok && (x.error as { error?: string }).error === "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR",
      );
      expect({ pasaron: pasaron.length, avisadas: avisadas.length }).toEqual({
        pasaron: 1,
        avisadas: 1,
      });
      expect(await existencia(dep, a.articulo)).toBe("0.0000");
    }
    expect(await excepcionesDeNegativo(e.empresa)).toHaveLength(0);
  });

  it("mesa (cerrarYCobrarEnTx): con la cuenta ya cargada también pide confirmar, no escribe nada y con la confirmación cobra una sola vez", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "0");
    const { cuenta } = await cuentaCon(e, [{ producto: a.producto, cantidad: "1" }]);
    const caja = await m.cajaAbierta(e);
    const stockDeVentas = crearStockDeVentas(REGLAS_DE_PRUEBA_CON_STOCK);
    const cobrarMesa = (extra: Record<string, unknown> = {}) =>
      m.entorno.ejecutar({ contexto: e.gerente, reintentos: 20 }, (tx) =>
        cerrarYCobrarEnTx(
          tx,
          e.gerente,
          personaId(e.gerente.personaId as string),
          {
            claveIdempotencia: clave,
            cuentaId: cuenta,
            ejemplarId: ejemplar,
            totalEsperado: monto("1000.00"),
            cobro: {
              cajaId: caja.cajaId,
              cobros: [
                {
                  medioDePagoId: caja.medios["EFECTIVO"] as string,
                  cuentaDeCobroId: null,
                  importe: monto("1000.00"),
                },
              ],
            },
            ...extra,
          },
          { stock: stockDeVentas },
        ),
      );
    const clave = nuevaClave();
    const ejemplar = nuevoId();
    const antes = await sinCambios(e);
    expect(await cobrarMesa()).toMatchObject({
      ok: false,
      error: { error: "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR" },
    });
    expect(await sinCambios(e)).toEqual(antes);
    expect((await cuentaEn(cuenta))?.estado).toBe("ABIERTA");

    const confirmada = valorDe(await cobrarMesa({ confirmaciones: ["EXISTENCIA_NEGATIVA"] }));
    expect(confirmada).toMatchObject({ estado: "COBRADO", yaExistia: false });
    const repetida = valorDe(await cobrarMesa({ confirmaciones: ["EXISTENCIA_NEGATIVA"] }));
    expect(repetida).toMatchObject({ ticketId: confirmada.ticketId, yaExistia: true });
    expect(await existencia(dep, a.articulo)).toBe("-1.0000");
    expect(await excepcionesDeNegativo(e.empresa)).toHaveLength(1);
  });

  it("cerrar la cuenta sin cobro (cerrarCuenta) también pide confirmar y no deja nada a medias", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "0");
    const { cuenta } = await cuentaCon(e, [{ producto: a.producto, cantidad: "1" }]);
    const antes = await sinCambios(e);
    expect(await cerrar(e.gerente, cuenta)).toMatchObject({
      ok: false,
      error: { error: "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR" },
    });
    expect(await sinCambios(e)).toEqual(antes);
    expect(Number(await existencia(dep, a.articulo))).toBe(0);
  });

  it("el servidor no confirma solo: la confirmación se ignora si el nivel es PERMITIR (pasa igual, sin excepción de «aviso aceptado») y una confirmación inventada es un pedido inválido", async () => {
    const mundo = await mundoNuevo();
    const { e, dep } = mundo;
    const a = await reventa(mundo, "0");
    await fijarNivel(e.empresa, "PERMITIR");
    const { cuenta } = await cuentaCon(e, [{ producto: a.producto, cantidad: "1" }]);
    valorDe(await cerrar(e.gerente, cuenta));
    expect(await existencia(dep, a.articulo)).toBe("-1.0000");
    const excepciones = await excepcionesDeNegativo(e.empresa);
    expect(excepciones).toHaveLength(1);
    expect(excepciones[0]?.despues).toMatchObject({ nivel: "PERMITIR", avisoAceptado: false });

    const otra = await cuentaCon(e, [{ producto: a.producto, cantidad: "1" }]);
    expect(
      await m.casos.cerrarCuenta(e.gerente, {
        cuentaId: otra.cuenta,
        ejemplarId: nuevoId(),
        confirmaciones: ["NO_EXISTE"],
      }),
    ).toMatchObject({ ok: false, error: "CONFIRMACION_INVALIDA" });
  });

  it("aislamiento: lo que una empresa eligió o confirmó no cambia a otra; y quien no tiene alcance sobre la sucursal no confirma nada (se rechaza antes de mirar stock)", async () => {
    const a = await mundoNuevo();
    const b = await mundoNuevo();
    const deA = await reventa(a, "0");
    const deB = await reventa(b, "0");
    await fijarNivel(b.e.empresa, "PERMITIR");
    const cuentaA = await cuentaCon(a.e, [{ producto: deA.producto, cantidad: "1" }]);
    const cuentaB = await cuentaCon(b.e, [{ producto: deB.producto, cantidad: "1" }]);
    expect(await cerrar(a.e.gerente, cuentaA.cuenta)).toMatchObject({
      ok: false,
      error: { error: "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR" },
    });
    valorDe(await cerrar(b.e.gerente, cuentaB.cuenta));
    expect(Number(await existencia(a.dep, deA.articulo))).toBe(0);
    expect(await existencia(b.dep, deB.articulo)).toBe("-1.0000");

    // El operador de A solo tiene la sucursal principal: una cuenta de la otra sucursal no la cierra ni confirmando.
    const ajena = await cuentaCon(
      a.e,
      [{ producto: deA.producto, cantidad: "1" }],
      a.e.gerente,
      a.e.otraSucursal,
    );
    const antes = await sinCambios(a.e);
    const r = await m.casos.cerrarCuenta(a.e.operador, {
      cuentaId: ajena.cuenta,
      ejemplarId: nuevoId(),
      confirmaciones: ["EXISTENCIA_NEGATIVA"],
    });
    expect(r.ok).toBe(false);
    expect(r).not.toMatchObject({ error: { error: "EXISTENCIA_NEGATIVA_SIN_CONFIRMAR" } });
    expect(await sinCambios(a.e)).toEqual(antes);
  });

  it("una línea sin artículo que controle stock no pide nada: sin control de stock no hay aviso", async () => {
    const mundo = await mundoNuevo();
    const { e } = mundo;
    const plato = await m.productoVendible(e.empresa, "500");
    const { cuenta } = await cuentaCon(e, [{ producto: plato, cantidad: "1" }]);
    expect(valorDe(await cerrar(e.gerente, cuenta))).toMatchObject({ yaEstabaCerrada: false });
    expect(await excepcionesDeNegativo(e.empresa)).toHaveLength(0);
  });
});
