import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCasosDeUsoDeComandas } from "../../src/modulos/comandas/publico";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { cuitUnico, sufijoUnico } from "./unicos";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * Las marcas del informe de anulaciones (DEC-PAN-148) contra una base real: «con la cuenta ya mostrada» solo en lo anulado DESPUÉS de mostrarla, y «a cuenta corriente» solo en el ticket que lo estaba.
 * Previene: una marca que acusa a quien anuló antes de mostrar, o un anulado de cuenta corriente que pasa sin señalarse.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("informe de anulaciones: marcas para revisar", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base, { cuentaCorriente: true });
    e = await m.escenario();
    await m.cajaAbierta(e);
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  let proxima = 0;
  const mesaConPlatos = async (platos: number) => {
    const n = ++proxima;
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero: n,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1 + (n - 1) * 2,
        fila: 1,
      }),
    );
    const cuentaId = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    const lineas: string[] = [];
    for (let i = 0; i < platos; i += 1) {
      const lineaId = nuevoId();
      lineas.push(lineaId);
      valorDe(
        await m.salon.agregarAlPedido(e.gerente, {
          cuentaId,
          lineaId,
          productoId: e.producto,
          opcionIds: [],
          cantidad: "1",
        }),
      );
    }
    return { cuentaId, lineas };
  };

  it("marca lo quitado después de mostrar la cuenta y el ticket de cuenta corriente, y nada más", async () => {
    const comandas = crearCasosDeUsoDeComandas({
      transacciones: m.entorno as unknown as Parameters<
        typeof crearCasosDeUsoDeComandas
      >[0]["transacciones"],
      reglas: m.reglas,
    });
    const quitar = async (
      cuentaId: string,
      lineaId: string,
      contexto = e.gerente,
      motivo?: string,
    ) =>
      valorDe(
        await comandas.quitarSinEnviar(contexto, {
          cuentaId,
          lineaId,
          ...(motivo === undefined ? {} : { motivo }),
        }),
      );

    /** El reloj de la prueba está fijo: cada paso posterior ocurre un minuto después. */
    const despues = (minutos: number) => ({
      ...e.gerente,
      ahora: new Date(e.gerente.ahora.getTime() + minutos * 60_000),
    });
    const a = await mesaConPlatos(3);
    await quitar(a.cuentaId, a.lineas[0] as string);
    valorDe(
      await m.salon.registrarCuentaMostrada(despues(1), {
        cuentaId: a.cuentaId,
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    // Con la cuenta mostrada, quitar pide el motivo (DEC-SAL-028): sin él no se quita.
    expect(await quitar(a.cuentaId, a.lineas[1] as string, despues(2))).toMatchObject({
      faltaElMotivo: true,
    });
    await quitar(a.cuentaId, a.lineas[1] as string, despues(2), "Se arrepintió");

    const b = await mesaConPlatos(1);
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: nuevoId(),
        cuentaId: b.cuentaId,
        claveIdempotencia: nuevaClave(),
      }),
    );
    const clienteId = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [clienteId, e.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), e.gerente.personaId],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [e.empresa, clienteId],
    );
    await m.dueno.query(
      `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', $3, $4, $5)`,
      [e.empresa, clienteId, nuevaClave(), "a".repeat(64), e.gerente.personaId],
    );
    valorDe(
      await m.salon.cerrarMesaACuenta(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        cuentaId: b.cuentaId,
        ejemplarId: nuevoId(),
        clienteId,
        totalEsperado: { moneda: "ARS", monto: "1000.00" },
      }),
    );
    const [t] = await m.filas<{ id: string; ejemplar: string }>(
      "select t.id, x.id as ejemplar from ticket t join ticket_ejemplar x on x.ticket_id = t.id where t.cuenta_id = $1",
      [b.cuentaId],
    );
    valorDe(
      await m.casos.anularTicket(e.gerente, {
        claveIdempotencia: nuevaClave(),
        ticketId: t?.id as string,
        ejemplarBaseId: t?.ejemplar as string,
        ejemplarNuevoId: nuevoId(),
        motivo: "Se cargó mal",
        sucursalDeTrabajo: e.sucursal,
      }),
    );

    const [jornada] = await m.filas<{ f: string }>(
      "select fecha_negocio::text as f from jornada_de_sucursal where sucursal_id = $1",
      [e.sucursal],
    );
    const r = valorDe(
      await m.consultas.informeDeAnulaciones(e.gerente, {
        sucursalId: e.sucursal,
        desde: jornada?.f as string,
        hasta: jornada?.f as string,
      }),
    );
    expect(r.detalle.map((d) => [d.tipo, d.cuentaMostrada, d.aCuentaCorriente]).sort()).toEqual([
      ["PRODUCTO", false, false],
      ["PRODUCTO", true, false],
      ["TICKET", false, true],
    ]);
  });
});
