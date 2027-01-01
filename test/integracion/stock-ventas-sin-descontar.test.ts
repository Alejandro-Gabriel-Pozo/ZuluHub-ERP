import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCasosDeUsoDeStock,
  crearConsultasDeStock,
  type CasosDeUsoDeStock,
  type TxDeConsultasDeStock,
  type TxDeStock,
} from "../../src/modulos/stock/publico";
import type { Transacciones } from "../../src/puertos/transacciones";
import { diaDeNegocio } from "./reloj-de-la-corrida";
import { RONDAS, firme } from "./stock-casos-apoyo";
import { articuloDeBase, depositoDeBase, existenciaDe } from "./stock-apoyo";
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
 * «Ventas sin descontar» (DEC-STK-030): lo vendido sin depósito de venta queda pendiente y se descuenta UNA vez al corregirlo, o se marca como ajustado; anular el ticket lo cierra (y devuelve lo ya descontado).
 * Contra la base real y con el rol de la aplicación, con dos personas a la vez.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("stock: ventas sin descontar", () => {
  let m: MundoDeVentas;
  let stock: CasosDeUsoDeStock;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { stock: true, conexiones: 16 });
    stock = crearCasosDeUsoDeStock({
      transacciones: m.entorno as unknown as Transacciones<TxDeStock>,
      reglas: REGLAS_DE_PRUEBA_CON_STOCK,
    });
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const consultas = () =>
    crearConsultasDeStock({
      transacciones: m.entorno as unknown as Transacciones<TxDeConsultasDeStock>,
      reglas: REGLAS_DE_PRUEBA_CON_STOCK,
    });
  const lista = async (e: EscenarioDeVentas, quien = e.gerente, sucursal = e.sucursal) =>
    valorDe(await consultas().pendientesDeDescontar(quien, { sucursalId: sucursal }));

  /** Un artículo con 10 en un depósito que todavía NO es el de venta, vendido (las líneas pedidas) y por eso sin descontar. `ponerDeVenta` corrige el error. */
  const vendidoSinDeposito = async (cantidades: readonly string[] = ["2"]) => {
    const e = await m.escenario();
    const deposito = await depositoDeBase(m.dueno, e, { deVenta: false });
    const a = await articuloDeBase(m.dueno, e, { clase: "REVENTA" });
    await m.precio({
      empresa: e.empresa,
      producto: a.producto,
      precio: "100",
      desde: "2026-01-01T00:00:00Z",
    });
    valorDe(
      await stock.registrarEntrada(e.gerente, {
        clave: nuevoId(),
        depositoId: deposito,
        motivo: "COMPRA",
        renglones: [{ productoId: a.producto, cantidad: "10", unidadId: "UNIDAD" }],
      }),
    );
    const cuentaId = nuevoId();
    valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId, sucursalId: e.sucursal }));
    for (const cantidad of cantidades) {
      valorDe(
        await m.casos.agregarLinea(e.gerente, {
          cuentaId,
          lineaId: nuevoId(),
          productoId: a.producto,
          opcionIds: [],
          cantidad,
        }),
      );
    }
    const ejemplarId = nuevoId();
    const ticket = valorDe(await m.casos.cerrarCuenta(e.gerente, { cuentaId, ejemplarId }));
    const ponerDeVenta = () =>
      m.dueno.query("update deposito set de_venta = true where id = $1", [deposito]);
    const existencia = () => existenciaDe(m.dueno, deposito, a.articulo);
    const anular = () =>
      firme(() =>
        m.casos.anularTicket(e.gerente, {
          sucursalDeTrabajo: e.sucursal,
          claveIdempotencia: nuevaClave(),
          ticketId: ticket.ticketId,
          ejemplarBaseId: ejemplarId,
          ejemplarNuevoId: nuevoId(),
          motivo: "Error del cajero",
        }),
      );
    return { e, deposito, articulo: a.articulo, ejemplarId, ponerDeVenta, existencia, anular };
  };
  const marcas = (empresa: string) =>
    m.contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = 'STOCK_SIN_DESCONTAR_RESUELTO'",
      [empresa],
    );

  it("queda pendiente por renglón (el mismo producto dos veces son dos) y cada uno se descuenta por separado", async () => {
    const v = await vendidoSinDeposito(["2", "3"]);
    const antes = await lista(v.e);
    expect(antes.filas.map((f) => [f.cantidad, f.motivo, f.sePuedeDescontar])).toEqual([
      ["2.0000", "SIN_DEPOSITO_DE_VENTA", true],
      ["3.0000", "SIN_DEPOSITO_DE_VENTA", true],
    ]);
    expect(antes.hayMas).toBe(false);
    await v.ponerDeVenta();
    valorDe(await stock.descontarPendiente(v.e.gerente, { pendienteId: antes.filas[0]!.id }));
    expect(await v.existencia()).toBe("8.0000");
    valorDe(await stock.descontarPendiente(v.e.gerente, { pendienteId: antes.filas[1]!.id }));
    expect(await v.existencia()).toBe("5.0000");
    expect((await lista(v.e)).filas).toEqual([]);
  });

  it("descontar dos veces el mismo pendiente, seguidas o a la vez, descuenta una sola vez", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const v = await vendidoSinDeposito();
      await v.ponerDeVenta();
      const pendienteId = (await lista(v.e)).filas[0]!.id;
      const pedir = () => firme(() => stock.descontarPendiente(v.e.gerente, { pendienteId }));
      const juntas = await Promise.all([pedir(), pedir()]);
      expect(juntas.filter((r) => r.ok).length, `ronda ${ronda}`).toBeGreaterThanOrEqual(1);
      // El que llega segundo recibe «hecho» o «ya estaba resuelto», nunca un error crudo de la base.
      for (const r of juntas) if (!r.ok) expect(r.error).toBe("PENDIENTE_YA_RESUELTO");
      expect(valorDe(await pedir())).toEqual({ yaEstaba: true });
      expect(await v.existencia(), `ronda ${ronda}`).toBe("8.0000");
      expect(await marcas(v.e.empresa)).toBe(1);
    }
  });

  it("«Ya lo ajusté» dos veces, seguidas o a la vez, deja una sola constancia y no mueve stock", async () => {
    const v = await vendidoSinDeposito();
    await v.ponerDeVenta();
    const pendienteId = (await lista(v.e)).filas[0]!.id;
    const pedir = () => firme(() => stock.ajustarPendiente(v.e.gerente, { pendienteId }));
    const juntas = await Promise.all([pedir(), pedir()]);
    expect(juntas.filter((r) => r.ok).length).toBeGreaterThanOrEqual(1);
    for (const r of juntas) if (!r.ok) expect(r.error).toBe("PENDIENTE_YA_RESUELTO");
    expect(valorDe(await pedir())).toEqual({ yaEstaba: true });
    expect(await marcas(v.e.empresa)).toBe(1);
    expect(await v.existencia()).toBe("10.0000");
    expect((await lista(v.e)).filas).toEqual([]);
    expect(await stock.descontarPendiente(v.e.gerente, { pendienteId })).toEqual({
      ok: false,
      error: "PENDIENTE_YA_RESUELTO",
    });
  });

  it("la base deja resolver una sola vez aunque a la constancia le falte un campo", async () => {
    const v = await vendidoSinDeposito();
    const resolver = () =>
      m.dueno.query(
        `insert into auditoria_empresa (empresa_id, actor_persona_id, accion, entidad, entidad_id, despues)
         select empresa_id, actor_persona_id, 'STOCK_SIN_DESCONTAR_RESUELTO', entidad, entidad_id, '{"como":"AJUSTADO_A_MANO"}'::jsonb
           from auditoria_empresa where empresa_id = $1 and accion = 'STOCK_NO_DESCONTADO' limit 1`,
        [v.e.empresa],
      );
    await resolver();
    await expect(resolver()).rejects.toMatchObject({
      constraint: "auditoria_empresa_sin_descontar_resuelto_uk",
    });
  });

  it("la fecha del conteo posterior es la jornada de la sucursal: a las 23:30 es ese día y a las 02:00, antes del corte, el anterior", async () => {
    const v = await vendidoSinDeposito();
    await v.ponerDeVenta();
    await m.dueno.query("update sucursal set hora_de_corte = '04:00' where id = $1", [
      v.e.sucursal,
    ]);
    // Un conteo nace abierto y después se aplica.
    const conteo = async (cuando: string) => {
      const id = nuevoId();
      await m.dueno.query(
        "insert into conteo_fisico (id, empresa_id, deposito_id, abierto_por, abierto_en) values ($1, $2, $3, $4, $5)",
        [id, v.e.empresa, v.deposito, v.e.gerente.personaId, cuando],
      );
      await m.dueno.query(
        "insert into conteo_registro (id, empresa_id, conteo_id, articulo_id, cantidad_contada, existencia_al_registrar, registrado_por, registrado_en) values ($1, $2, $3, $4, 10, 10, $5, $6)",
        [nuevoId(), v.e.empresa, id, v.articulo, v.e.gerente.personaId, cuando],
      );
      await m.dueno.query(
        "update conteo_fisico set estado = 'APLICADO', resuelto_por = $2, resuelto_en = $3 where id = $1",
        [id, v.e.gerente.personaId, cuando],
      );
    };
    const fecha = async () => (await lista(v.e)).filas[0]!.conteoPosterior;
    // El conteo tiene que ser posterior a la venta, que queda con la hora real: los días salen del reloj de la corrida, desde mañana.
    // 23:30 de mañana en Argentina (02:30 del día siguiente en UTC).
    await conteo(`${diaDeNegocio(2)}T02:30:00Z`);
    expect(await fecha()).toBe(diaDeNegocio(1));
    // 02:00 del tercer día en Argentina: todavía la jornada del segundo.
    await conteo(`${diaDeNegocio(3)}T05:00:00Z`);
    expect(await fecha()).toBe(diaDeNegocio(2));
  });

  it("si sigue sin depósito de venta, «Descontar» dice por qué y no escribe nada", async () => {
    const v = await vendidoSinDeposito();
    const pendienteId = (await lista(v.e)).filas[0]!.id;
    expect(await stock.descontarPendiente(v.e.gerente, { pendienteId })).toEqual({
      ok: false,
      error: "DEPOSITO_NO_ENCONTRADO",
    });
    expect(await marcas(v.e.empresa)).toBe(0);
    expect((await lista(v.e)).filas).toHaveLength(1);
  });

  it("anular el ticket antes de descontar lo cierra: sale de la lista, no se puede descontar y la existencia no cambia", async () => {
    const v = await vendidoSinDeposito();
    const pendienteId = (await lista(v.e)).filas[0]!.id;
    valorDe(await v.anular());
    await v.ponerDeVenta();
    expect((await lista(v.e)).filas).toEqual([]);
    expect(await stock.descontarPendiente(v.e.gerente, { pendienteId })).toEqual({
      ok: false,
      error: "PENDIENTE_YA_RESUELTO",
    });
    expect(await v.existencia()).toBe("10.0000");
  });

  it("anular el ticket después de descontar devuelve lo descontado desde la lista", async () => {
    const v = await vendidoSinDeposito();
    await v.ponerDeVenta();
    const pendienteId = (await lista(v.e)).filas[0]!.id;
    valorDe(await stock.descontarPendiente(v.e.gerente, { pendienteId }));
    expect(await v.existencia()).toBe("8.0000");
    valorDe(await v.anular());
    expect(await v.existencia()).toBe("10.0000");
  });

  it("descontar mientras otra persona anula el ticket: nunca queda descontado sin devolver", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const v = await vendidoSinDeposito();
      await v.ponerDeVenta();
      const pendienteId = (await lista(v.e)).filas[0]!.id;
      const [, anulado] = await Promise.all([
        firme(() => stock.descontarPendiente(v.e.gerente, { pendienteId })),
        v.anular(),
      ]);
      expect(anulado.ok, `ronda ${ronda}`).toBe(true);
      expect(await v.existencia(), `ronda ${ronda}`).toBe("10.0000");
      expect((await lista(v.e)).filas).toEqual([]);
    }
  });

  it("el operador la mira pero no puede descontar ni marcar; otra empresa no ve nada ni puede resolverlo", async () => {
    const v = await vendidoSinDeposito();
    await v.ponerDeVenta();
    const pendienteId = (await lista(v.e)).filas[0]!.id;
    expect((await lista(v.e, v.e.operador)).filas).toHaveLength(1);
    expect((await stock.descontarPendiente(v.e.operador, { pendienteId })).ok).toBe(false);
    expect((await stock.ajustarPendiente(v.e.operador, { pendienteId })).ok).toBe(false);
    expect((await lista(v.e, v.e.operador, v.e.otraSucursal)).filas).toEqual([]);
    const ajena = await m.escenario();
    expect((await lista(ajena, ajena.gerente, v.e.sucursal)).filas).toEqual([]);
    expect((await stock.descontarPendiente(ajena.gerente, { pendienteId })).ok).toBe(false);
    expect((await stock.ajustarPendiente(ajena.gerente, { pendienteId })).ok).toBe(false);
    expect(await v.existencia()).toBe("10.0000");
    expect(await marcas(v.e.empresa)).toBe(0);
  });

  it("lo anotado antes, sin el detalle de la venta, figura sin «Descontar» y sale con «Ya lo ajusté»", async () => {
    const v = await vendidoSinDeposito();
    await m.dueno.query(
      `insert into auditoria_empresa (empresa_id, actor_persona_id, accion, entidad, entidad_id, despues)
       select empresa_id, actor_persona_id, accion, entidad, $2, despues - 'renglon' - 'venta'
         from auditoria_empresa where empresa_id = $1 and accion = 'STOCK_NO_DESCONTADO'`,
      [v.e.empresa, nuevoId()],
    );
    const vieja = (await lista(v.e)).filas.find((f) => !f.sePuedeDescontar)!;
    expect(await stock.descontarPendiente(v.e.gerente, { pendienteId: vieja.id })).toEqual({
      ok: false,
      error: "PENDIENTE_NO_RECALCULABLE",
    });
    valorDe(await stock.ajustarPendiente(v.e.gerente, { pendienteId: vieja.id }));
    expect((await lista(v.e)).filas).toHaveLength(1);
  });
});
