import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { registrarEgresoEnTx } from "../../src/modulos/caja/egreso/egreso-por-origen";
import { registrarIngresoEnTx } from "../../src/modulos/caja/egreso/ingreso-por-origen";
import { armarCaja, crearEntornoDeCaja } from "./caja-configuracion-apoyo";
import { cobrarComoVentas, crearMundoDeCobro, entradaDeCobro, importe } from "./caja-cobrar-apoyo";
import { claveNueva, conAhora, instanteLocal, pesos } from "./caja-operacion-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";

/**
 * Cómo se llaman los egresos en la lista de movimientos de la caja (PR-CAJ-2, F-06) con una base real: la consulta `movimientosDeSesion` devuelve, junto a la clase, el NOMBRE del movimiento, y el de un egreso
 * sale de su origen: un pago a proveedor (la auditoría de su alta), una salida de dinero y una devolución (su fila en `movimiento_de_dinero`, que las distingue por la categoría) o, sin origen conocido, «egreso manual».
 * Cubre: los cuatro egresos en la misma sesión, que una devolución NUNCA salga como salida de dinero, el aislamiento por empresa (una auditoría de otra empresa que cita el mismo movimiento no cambia el nombre),
 * que un ingreso por el reintegro de un proveedor salga como tal (y que repetirlo no duplique el movimiento), que sin fila de auditoría legible el egreso sea «egreso manual» y que la lista no cambie lo que ya hace (los demás movimientos conservan su nombre).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(base === null)("caja: el nombre de cada movimiento de la lista", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 8);
    caja = armarCaja(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const en = (minutos = 0) => new Date(instanteLocal(1, "10:00").getTime() + minutos * 60_000);
  const mundo = () => crearMundoDeCobro(entornoBase, dueno, caja, { rol: "GERENTE" });

  /** Una sesión con $ 10.000 de fondo, un cobro en efectivo de $ 500 y los cuatro egresos. Devuelve los ids por nombre esperado. */
  async function sesionConEgresos() {
    const m = await mundo();
    const ctx = (minutos: number) => conAhora(m.ctx(), en(minutos));
    const abierta = await caja.casos.abrirSesion(ctx(0), {
      claveDeIdempotencia: claveNueva(),
      sucursalId: m.sucursal,
      cajaId: m.cajaId,
      fondoInicial: pesos("10000.00"),
    });
    if (!abierta.ok) throw new Error(`no se pudo abrir: ${JSON.stringify(abierta.error)}`);
    const sesionId = abierta.valor.sesionId;

    // Un cobro en efectivo (la devolución sale de él).
    const cobranzaId = randomUUID();
    const cobrado = await cobrarComoVentas(
      entorno,
      ctx(1),
      entradaDeCobro(m, {
        origen: { tipo: "ventas.cobranza_de_ticket", id: cobranzaId },
        origenOrden: 1,
        medioDePagoId: m.medios.EFECTIVO,
        importe: importe("500.00"),
      }),
    );
    if (!cobrado.ok) throw new Error(`no se pudo cobrar: ${JSON.stringify(cobrado.error)}`);

    // 1) Egreso manual: sin origen.
    const manual = await caja.casos.registrarMovimientoManual(ctx(2), {
      claveDeIdempotencia: claveNueva(),
      sesionId,
      sentido: "EGRESO",
      importe: pesos("10.00"),
      motivo: "Compra de hielo",
    });
    if (!manual.ok) throw new Error(`manual: ${JSON.stringify(manual.error)}`);

    // 2) Pago a proveedor: el egreso por origen que usa compras (la auditoría de su alta lleva el origen).
    const pago = await entorno.ejecutar({ contexto: ctx(3) }, (tx) =>
      registrarEgresoEnTx(tx, ctx(3), {
        cajaId: m.cajaId,
        sucursalId: m.sucursal,
        origen: { tipo: "PAGO_A_PROVEEDOR", id: randomUUID() },
        importe: pesos("20.00"),
        motivo: "Pago de factura",
      }),
    );
    if (!pago.ok) throw new Error(`pago: ${JSON.stringify(pago)}`);

    // 3) Salida de dinero: su fila en `movimiento_de_dinero`.
    const salida = await caja.casos.registrarSalidaDeDinero(ctx(4), {
      claveDeIdempotencia: claveNueva(),
      cajaId: m.cajaId,
      medioDePagoId: m.medios.EFECTIVO,
      cuentaDeCobroId: null,
      categoria: "RETIRO_DEL_DUENO",
      importe: pesos("30.00"),
      motivo: "Retiro",
      tercero: null,
    });
    if (!salida.ok) throw new Error(`salida: ${JSON.stringify(salida.error)}`);

    // 4) Devolución de un cobro: sale por el mismo egreso por origen que la salida, pero su fila lleva la categoría de devolución.
    const devolucion = await caja.casos.devolverDinero(ctx(5), {
      claveDeIdempotencia: claveNueva(),
      cajaId: m.cajaId,
      cobranzaId,
      lineas: [
        { medioDePagoId: m.medios.EFECTIVO, cuentaDeCobroId: null, importe: pesos("40.00") },
      ],
      motivo: "Producto en mal estado",
    });
    if (!devolucion.ok) throw new Error(`devolución: ${JSON.stringify(devolucion.error)}`);

    // 5) Ingreso por reintegro del proveedor: el ingreso por origen que usa compras (CP-4b), con el origen en la auditoría de su alta.
    const reintegroId = randomUUID();
    const ingresar = () =>
      entorno.ejecutar({ contexto: ctx(6) }, (tx) =>
        registrarIngresoEnTx(tx, ctx(6), {
          cajaId: m.cajaId,
          sucursalId: m.sucursal,
          origen: { tipo: "REINTEGRO_DE_PROVEEDOR", id: reintegroId },
          importe: pesos("50.00"),
          motivo: "Reintegro del proveedor por mercadería devuelta",
        }),
      );
    const ingreso = await ingresar();
    if (!ingreso.ok) throw new Error(`ingreso: ${JSON.stringify(ingreso)}`);
    // Idempotencia: repetir el mismo reintegro devuelve el mismo movimiento y no mete la plata dos veces.
    const repetido = await ingresar();
    if (!repetido.ok) throw new Error(`ingreso repetido: ${JSON.stringify(repetido)}`);
    expect(repetido.valor.movimientoId).toBe(ingreso.valor.movimientoId);

    const ids = async (motivo: string): Promise<string> =>
      (
        await dueno.query<{ id: string }>(
          "select id from movimiento_caja where empresa_id = $1 and sesion_id = $2 and motivo = $3 and clase = 'EGRESO_MANUAL'",
          [m.empresa, sesionId, motivo],
        )
      ).rows[0]?.id as string;
    return {
      m,
      ctx,
      sesionId,
      manualId: manual.valor.movimientoId,
      pagoId: await ids("Pago de factura"),
      reintegroId: ingreso.valor.movimientoId,
      salidaId: salida.valor.movimientoId,
      devolucionId: (
        await dueno.query<{ id: string }>(
          "select movimiento_id as id from movimiento_de_dinero where empresa_id = $1 and sesion_id = $2 and categoria = 'DEVOLUCION_DE_UN_COBRO'",
          [m.empresa, sesionId],
        )
      ).rows[0]?.id as string,
    };
  }

  const lista = async (
    s: Awaited<ReturnType<typeof sesionConEgresos>>,
  ): Promise<Map<string, { clase: string; nombre: string }>> => {
    const r = await caja.consultas.movimientosDeSesion(s.ctx(10), { sesionId: s.sesionId });
    if (!r.ok) throw new Error(`lista: ${JSON.stringify(r.error)}`);
    return new Map(r.valor.movimientos.map((x) => [x.id, { clase: x.clase, nombre: x.nombre }]));
  };

  it("cada egreso lleva el nombre de su origen y los demás movimientos conservan el suyo", async () => {
    const s = await sesionConEgresos();
    const movimientos = await lista(s);
    expect(movimientos.get(s.manualId)).toEqual({
      clase: "EGRESO_MANUAL",
      nombre: "EGRESO_MANUAL",
    });
    expect(movimientos.get(s.pagoId)).toEqual({
      clase: "EGRESO_MANUAL",
      nombre: "PAGO_A_PROVEEDOR",
    });
    expect(movimientos.get(s.salidaId)).toEqual({
      clase: "EGRESO_MANUAL",
      nombre: "SALIDA_DE_DINERO",
    });
    expect(movimientos.get(s.devolucionId)).toEqual({
      clase: "EGRESO_MANUAL",
      nombre: "DEVOLUCION",
    });
    expect(movimientos.get(s.reintegroId)).toEqual({
      clase: "INGRESO_MANUAL",
      nombre: "REINTEGRO_DE_PROVEEDOR",
    });
    const otros = [...movimientos.values()].filter(
      (x) => x.clase !== "EGRESO_MANUAL" && x.clase !== "INGRESO_MANUAL",
    );
    expect(otros.map((x) => x.nombre).sort()).toEqual(["COBRO", "FONDO_INICIAL"]);
  });

  it("un reintegro repetido deja un solo movimiento de ingreso en la lista", async () => {
    const s = await sesionConEgresos();
    const ingresos = [...(await lista(s)).values()].filter((x) => x.clase === "INGRESO_MANUAL");
    expect(ingresos).toHaveLength(1);
  });

  it("aislamiento: la auditoría de OTRA empresa que cita un ingreso manual como reintegro no le cambia el nombre", async () => {
    const s = await sesionConEgresos();
    const otra = await mundo();
    const manualIngreso = await caja.casos.registrarMovimientoManual(s.ctx(7), {
      claveDeIdempotencia: claveNueva(),
      sesionId: s.sesionId,
      sentido: "INGRESO",
      importe: pesos("5.00"),
      motivo: "Ingreso suelto",
    });
    if (!manualIngreso.ok)
      throw new Error(`ingreso manual: ${JSON.stringify(manualIngreso.error)}`);
    await dueno.query(
      "insert into auditoria_empresa (empresa_id, accion, entidad, entidad_id, despues) values ($1, 'MOVIMIENTO_MANUAL_REGISTRADO', 'movimiento_caja', $2, $3)",
      [
        otra.empresa,
        manualIngreso.valor.movimientoId,
        JSON.stringify({ origenTipo: "REINTEGRO_DE_PROVEEDOR" }),
      ],
    );
    expect((await lista(s)).get(manualIngreso.valor.movimientoId)?.nombre).toBe("INGRESO_MANUAL");
  });

  it("una devolución nunca sale como «Salida de dinero» (comparten el origen en la auditoría)", async () => {
    const s = await sesionConEgresos();
    const auditado = await dueno.query<{ origen: string | null }>(
      "select despues ->> 'origenTipo' as origen from auditoria_empresa where empresa_id = $1 and entidad_id = $2 and accion = 'MOVIMIENTO_MANUAL_REGISTRADO'",
      [s.m.empresa, s.devolucionId],
    );
    expect(auditado.rows.map((f) => f.origen)).toEqual(["SALIDA_DE_DINERO"]);
    expect((await lista(s)).get(s.devolucionId)?.nombre).toBe("DEVOLUCION");
  });

  it("aislamiento: la auditoría de OTRA empresa que cita el mismo movimiento no le cambia el nombre", async () => {
    const s = await sesionConEgresos();
    const otra = await mundo();
    // Un registro de otra empresa que dice «pago a proveedor» sobre el egreso manual de esta.
    await dueno.query(
      "insert into auditoria_empresa (empresa_id, accion, entidad, entidad_id, despues) values ($1, 'MOVIMIENTO_MANUAL_REGISTRADO', 'movimiento_caja', $2, $3)",
      [otra.empresa, s.manualId, JSON.stringify({ origenTipo: "PAGO_A_PROVEEDOR" })],
    );
    expect((await lista(s)).get(s.manualId)?.nombre).toBe("EGRESO_MANUAL");
  });

  it("sin auditoría legible el egreso es «egreso manual»: nunca se adivina el origen", async () => {
    const s = await sesionConEgresos();
    await dueno.query("begin");
    try {
      await dueno.query("set local session_replication_role = replica");
      await dueno.query(
        "update auditoria_empresa set despues = '{}'::jsonb where empresa_id = $1 and entidad_id = $2 and accion = 'MOVIMIENTO_MANUAL_REGISTRADO'",
        [s.m.empresa, s.pagoId],
      );
      await dueno.query("commit");
    } catch (error) {
      await dueno.query("rollback");
      throw error;
    }
    expect((await lista(s)).get(s.pagoId)?.nombre).toBe("EGRESO_MANUAL");
  });
});
