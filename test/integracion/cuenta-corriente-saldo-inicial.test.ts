import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { crearSaldoInicial } from "../../src/composicion/saldo-inicial";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { imputarEnTx, registrarAsientoEnTx } from "../../src/modulos/saldos_de_partes/publico";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import type { Transacciones } from "../../src/puertos/transacciones";
import { cuitUnico, sufijoUnico } from "./unicos";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  montarVentas,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * El saldo inicial de un cliente (0277; dueño, 29/12/2026, A-115), con una base real: una sola carga vigente por cliente (doble clic y dos personas a la vez), permiso, aislamiento por empresa, anulación con espejo
 * y sin borrar, y las cerraduras de la base. NO corre sin Postgres 18.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const ars = (t: string) => importeDesdeTexto(ARS, t);

describe.skipIf(base === null)("cuenta corriente: saldo inicial del cliente (0277)", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  let otra: EscenarioDeVentas;
  let casos: ReturnType<typeof crearSaldoInicial>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 16, cuentaCorriente: true });
    e = await m.escenario();
    otra = await m.escenario();
    casos = crearSaldoInicial({
      transacciones: m.entorno as unknown as Transacciones<TxDeApp>,
      reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
    });
  });
  afterAll(async () => {
    if (base === null) return;
    await m.cerrar();
  });

  const cliente = async (conCuenta = true): Promise<string> => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [id, e.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), e.gerente.personaId],
    );
    await m.dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
      [e.empresa, id],
    );
    if (conCuenta) {
      await m.dueno.query("begin");
      await m.dueno.query("set local session_replication_role = replica");
      await m.dueno.query(
        `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
         values ($1, $2, 30, '100000.00', gen_random_uuid(), repeat('a', 64), $3)`,
        [e.empresa, id, e.gerente.personaId],
      );
      await m.dueno.query("commit");
    }
    return id;
  };
  const pedido = (clienteId: string, importe = "1500.00", clave = randomUUID()) => ({
    claveDeIdempotencia: clave,
    clienteId,
    sucursalId: e.sucursal,
    importe: ars(importe),
  });
  const cargar = (p: ReturnType<typeof pedido>, contexto: ContextoOperativo = e.gerente) =>
    casos.cargarSaldoInicial(contexto, p);
  const vigenteDe = async (parteId: string) =>
    (
      await m.filas<{ id: string }>(
        "select id from saldo_inicial_del_cliente where parte_id = $1 and anulado_en is null",
        [parteId],
      )
    )[0]?.id ?? randomUUID();
  const anular = async (
    clienteId: string,
    clave = randomUUID(),
    contexto = e.gerente,
    visto?: string,
  ) =>
    casos.anularSaldoInicial(contexto, {
      saldoInicialId: visto ?? (await vigenteDe(clienteId)),
      claveDeIdempotencia: clave,
      clienteId,
      motivo: "Importe mal cargado",
    });
  const resultado = (r: { ok: boolean }) =>
    r.ok ? "ok" : (r as unknown as { error: unknown }).error;
  const asientos = (parteId: string) =>
    m.filas<{ clase: string; naturaleza: string; importe: string }>(
      "select clase, naturaleza, importe::text from asiento_de_saldo where parte_id = $1 order by registrado_en, id",
      [parteId],
    );
  const vigentes = (parteId: string) =>
    m.contar(
      "select count(*) as n from saldo_inicial_del_cliente where parte_id = $1 and anulado_en is null",
      [parteId],
    );

  it("el mismo pedido dos veces a la vez deja un solo cargo; con otro importe la misma clave se rechaza", async () => {
    const p = await cliente();
    const uno = pedido(p);
    const dos = await Promise.all([cargar(uno), cargar(uno)]);
    expect(dos.map(resultado)).toEqual(["ok", "ok"]);
    expect(await asientos(p)).toEqual([
      { clase: "SALDO_INICIAL", naturaleza: "ORIGINAL", importe: "1500.00" },
    ]);
    expect(resultado(await cargar({ ...uno, importe: ars("2.00") }))).toBe("CLAVE_REUTILIZADA");
    expect(await vigentes(p)).toBe(1);
  });

  it("dos personas a la vez con pedidos distintos: entra una sola y la otra se entera", async () => {
    const p = await cliente();
    const dos = await Promise.all([cargar(pedido(p, "100.00")), cargar(pedido(p, "200.00"))]);
    expect(dos.map(resultado).sort()).toEqual(["SALDO_INICIAL_YA_CARGADO", "ok"].sort());
    expect((await asientos(p)).length).toBe(1);
    expect(await vigentes(p)).toBe(1);
  });

  it("anular deja el espejo y permite cargar de nuevo; repetir la anulación no duplica el espejo", async () => {
    const p = await cliente();
    await cargar(pedido(p, "1500.00"));
    const clave = randomUUID();
    const visto = await vigenteDe(p);
    const dos = await Promise.all([
      anular(p, clave, e.gerente, visto),
      anular(p, clave, e.gerente, visto),
    ]);
    expect(dos.map(resultado)).toEqual(["ok", "ok"]);
    expect((await asientos(p)).map((a) => a.naturaleza)).toEqual(["ORIGINAL", "ANULACION"]);
    expect(resultado(await anular(p))).toBe("SALDO_INICIAL_NO_ENCONTRADO");
    expect(resultado(await cargar(pedido(p, "900.00")))).toBe("ok");
    expect(await vigentes(p)).toBe(1);
  });

  it("dos pestañas: la que quedó con el saldo viejo no anula el nuevo", async () => {
    const p = await cliente();
    await cargar(pedido(p, "1500.00"));
    const visto = await vigenteDe(p);
    await anular(p);
    await cargar(pedido(p, "800.00"));
    expect(resultado(await anular(p, randomUUID(), e.gerente, visto))).toBe("SALDO_INICIAL_CAMBIO");
    expect(await vigentes(p)).toBe(1);
  });

  it("permiso, empresa, cuenta e importe: nada se escribe", async () => {
    const p = await cliente();
    const sinCuenta = await cliente(false);
    expect(resultado(await cargar(pedido(p), e.operador))).toBe("SIN_PERMISO");
    expect(resultado(await cargar(pedido(p), otra.gerente))).not.toBe("ok");
    expect(resultado(await cargar(pedido(sinCuenta)))).toBe("CLIENTE_SIN_CUENTA_HABILITADA");
    expect(resultado(await cargar(pedido(p, "0.00")))).toBe("DATOS_INVALIDOS");
    expect(await asientos(p)).toEqual([]);
    await cargar(pedido(p));
    expect(resultado(await anular(p, randomUUID(), e.operador))).toBe("SIN_PERMISO");
    expect(resultado(await anular(p, randomUUID(), otra.gerente))).not.toBe("ok");
    expect(await vigentes(p)).toBe(1);
  });

  it("con un cobro aplicado no se anula: la deuda y lo cobrado quedan como estaban", async () => {
    const p = await cliente();
    await cargar(pedido(p, "1000.00"));
    const [cargo] = await m.filas<{ id: string }>(
      "select id from asiento_de_saldo where parte_id = $1 and clase = 'SALDO_INICIAL'",
      [p],
    );
    const cobro = await m.entorno.ejecutar({ contexto: e.gerente }, async (tx) => {
      const asiento = await registrarAsientoEnTx(tx as unknown as TxDeApp, e.gerente, {
        parteId: p,
        sentido: "A_COBRAR",
        clase: "COBRANZA",
        importe: ars("-400.00"),
        origen: { tipo: "pruebas.cobro", id: randomUUID(), orden: 1 },
        venceEl: null,
        clave: randomUUID(),
        hechoEn: e.gerente.ahora,
        distribucion: [{ centroDeCosto: e.sucursal, importe: ars("-400.00") }],
      });
      if (!asiento.ok) return asiento;
      return imputarEnTx(tx as unknown as TxDeApp, e.gerente, {
        saldanteId: asiento.valor.asientoId,
        repartos: [{ saldadoId: cargo?.id as string, importe: ars("400.00") }],
        clave: randomUUID(),
      });
    });
    expect(cobro.ok, JSON.stringify(cobro)).toBe(true);
    expect(resultado(await anular(p))).toBe("SALDO_INICIAL_CON_COBROS");
    expect(await vigentes(p)).toBe(1);
  });

  it("la base no deja borrar ni cambiar lo cargado", async () => {
    const p = await cliente();
    await cargar(pedido(p));
    for (const sql of [
      "delete from saldo_inicial_del_cliente where parte_id = $1",
      "update saldo_inicial_del_cliente set importe = 1 where parte_id = $1",
    ]) {
      await expect(m.dueno.query(sql, [p])).rejects.toThrow();
    }
  });
});
