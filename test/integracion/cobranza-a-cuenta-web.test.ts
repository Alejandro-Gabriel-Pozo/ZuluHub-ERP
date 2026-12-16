import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearApoyoDeLaExportacionDeCuentaCorriente } from "../../src/composicion/apoyo-de-exportacion-de-cuenta-corriente";
import {
  crearCobranzaACuenta,
  crearConsultasDeLaCobranzaACuenta,
} from "../../src/composicion/cobranza-a-cuenta";
import {
  cobrarACuentaDelCliente,
  hojaDeLaCobranzaACuenta,
  previsualizarLaCobranzaACuenta,
  type DependenciasDeCobranzaACuentaWeb,
} from "../../src/composicion/cobranza-a-cuenta-web";
import { crearCobroACuenta } from "../../src/composicion/cobro-a-cuenta";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { crearConsultasDeCuentaCorriente } from "../../src/modulos/cuenta_corriente/publico";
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
 * «Cobrar a cuenta» de punta a punta por la composición web (T1b-2a), con base real y roles reales: la hoja (saldo, saldo a favor, deudas con su ticket, cajas y medios de la sucursal), la vista previa
 * (el reparto lo calcula el servidor, igual que el cobro) y el cobro con varios medios. Previene: un reparto distinto entre lo que se ve y lo que se cobra, un cobro doble por un reintento o por dos
 * pedidos a la vez, un pedido con claves de más (una sucursal, una moneda) y un cliente de otra empresa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const GENERICO = { ok: false, error: { codigo: "CAJA_ACCION_NO_PERMITIDA" } };

describe.skipIf(base === null)("composición web: cobrar a cuenta (T1b-2a)", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  let otra: EscenarioDeVentas;
  let d: DependenciasDeCobranzaACuentaWeb;
  const registrados: string[] = [];

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 16, cuentaCorriente: true });
    e = await m.escenario();
    otra = await m.escenario();
    const transacciones = m.entorno as unknown as Transacciones<TxDeApp>;
    const reglas = REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE;
    d = {
      cobranza: () => crearCobranzaACuenta({ transacciones, reglas }),
      consultasDeLaCobranza: () => crearConsultasDeLaCobranzaACuenta({ transacciones, reglas }),
      cuenta: () =>
        crearConsultasDeCuentaCorriente({
          transacciones,
          reglas,
          apoyo: crearApoyoDeLaExportacionDeCuentaCorriente(),
        }),
      cajas: () => m.consultas,
      cobro: () => crearCobroACuenta({ transacciones, reglas }),
      respuesta: { registrar: (x) => registrados.push(x) },
    };
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  /** Un cliente con ficha (30 días de plazo). */
  const cliente = async (de: EscenarioDeVentas = e): Promise<string> => {
    const id = randomUUID();
    await m.dueno.query(
      `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
      [id, de.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), de.gerente.personaId],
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
  /** Un ticket de $1000 cargado a la cuenta del cliente. */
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
  const pedido = async (
    clienteId: string,
    cobros: readonly Readonly<{ medio: string; monto: string }>[],
    o: Partial<{ clave: string; extra: object }> = {},
  ) => {
    const caja = await m.cajaAbierta(e);
    return {
      claveIdempotencia: o.clave ?? nuevaClave(),
      clienteId,
      cajaId: caja.cajaId,
      cobros: cobros.map((c) => ({
        medioDePagoId: caja.medios[c.medio] as string,
        cuentaDeCobroId: null,
        monto: c.monto,
      })),
      ...(o.extra ?? {}),
    };
  };
  const ingresosDe = (clienteId: string) =>
    m.contar(
      `select count(distinct origen_id) as n from asiento_de_saldo where parte_id = $1 and origen_tipo = 'caja.movimiento_de_dinero'`,
      [clienteId],
    );

  it("la hoja: saldo, saldo a favor en cero, las deudas con su ticket y las cajas de la sucursal", async () => {
    const c = await cliente();
    await aCuenta(c);
    await aCuenta(c);
    await m.cajaAbierta(e);
    const hoja = await hojaDeLaCobranzaACuenta(d, e.gerente, e.sucursal, { parteId: c });
    expect(hoja.ok).toBe(true);
    if (!hoja.ok) return;
    expect(hoja.dato.saldo).toEqual({ moneda: "ARS", monto: "2000.00" });
    expect(hoja.dato.saldoAFavor).toEqual({ moneda: "ARS", monto: "0.00" });
    expect(hoja.dato.deudas).toHaveLength(2);
    expect(hoja.dato.deudas.every((x) => x.ticket !== null)).toBe(true);
    expect(hoja.dato.cajas.some((x) => x.estado === "ABIERTA")).toBe(true);
    expect(hoja.dato.opciones?.medios.length).toBeGreaterThan(0);
    expect(Object.keys(hoja.dato).sort()).toEqual(
      [
        "cajas",
        "cliente",
        "deudas",
        "disponible",
        "jornadaActual",
        "opciones",
        "saldo",
        "saldoAFavor",
        "sucursal",
      ].sort(),
    );
  });

  it("la vista previa y el cobro reparten lo mismo; con dos medios, un ingreso, y repetir con la misma clave devuelve lo hecho", async () => {
    const c = await cliente();
    await aCuenta(c);
    await aCuenta(c);
    const vista = await previsualizarLaCobranzaACuenta(d, e.gerente, {
      clienteId: c,
      monto: "2500.00",
    });
    expect(vista.ok).toBe(true);
    if (!vista.ok) return;
    expect(vista.dato.imputaciones.map((i) => i.seImputa.monto)).toEqual(["1000.00", "1000.00"]);
    expect(vista.dato.aFavor).toEqual({ moneda: "ARS", monto: "500.00" });

    const p = await pedido(c, [
      { medio: "EFECTIVO", monto: "1500.00" },
      { medio: "TRANSFERENCIA", monto: "1000.00" },
    ]);
    const hecho = await cobrarACuentaDelCliente(d, e.gerente, p);
    expect(hecho.ok).toBe(true);
    if (!hecho.ok) return;
    expect(hecho.dato.total).toEqual({ moneda: "ARS", monto: "2500.00" });
    expect(hecho.dato.imputado).toEqual({ moneda: "ARS", monto: "2000.00" });
    expect(hecho.dato.deudasImputadas).toBe(2);
    expect(hecho.dato.aFavor).toEqual(vista.dato.aFavor);
    expect(hecho.dato.saldoDelCliente).toEqual({ moneda: "ARS", monto: "-500.00" });
    expect(hecho.dato.yaExistia).toBe(false);

    const otraVez = await cobrarACuentaDelCliente(d, e.gerente, p);
    expect(otraVez.ok && otraVez.dato.yaExistia).toBe(true);
    expect(otraVez.ok && otraVez.dato.ingresoId).toBe(hecho.dato.ingresoId);
    expect(await ingresosDe(c)).toBe(1);

    const hoja = await hojaDeLaCobranzaACuenta(d, e.gerente, e.sucursal, { parteId: c });
    expect(hoja.ok && hoja.dato.saldoAFavor).toEqual({ moneda: "ARS", monto: "500.00" });

    // El estado de cuenta de la ficha: la cobranza con sus dos medios y el saldo a favor, los dos con origen «cobro a cuenta».
    const estado = await d.cuenta().verEstadoDeCuenta(e.gerente, { parteId: c });
    expect(estado.ok).toBe(true);
    if (!estado.ok) return;
    // Los dos asientos son del mismo instante: el orden entre ellos no importa, se ordenan por tipo.
    const delCobro = estado.valor.lineas
      .filter((l) => l.cobroACuenta)
      .sort((a, b) => a.tipo.localeCompare(b.tipo));
    expect(delCobro.map((l) => [l.tipo, l.importe.monto, l.mediosDePago])).toEqual([
      ["COBRANZA", "-2000.00", ["EFECTIVO", "TRANSFERENCIA"]],
      ["SALDO_A_FAVOR", "-500.00", ["EFECTIVO", "TRANSFERENCIA"]],
    ]);
    expect(delCobro.every((l) => l.ticket === null && l.medioDePago === null)).toBe(true);
  });

  it("CONCURRENCIA: el mismo pedido dos veces a la vez (doble clic) deja un solo ingreso", async () => {
    const c = await cliente();
    await aCuenta(c);
    const p = await pedido(c, [{ medio: "EFECTIVO", monto: "1000.00" }]);
    const [a, b] = await Promise.all([
      cobrarACuentaDelCliente(d, e.gerente, p),
      cobrarACuentaDelCliente(d, e.gerente, p),
    ]);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.dato.ingresoId).toBe(b.dato.ingresoId);
    expect([a.dato.yaExistia, b.dato.yaExistia].sort()).toEqual([false, true]);
    expect(await ingresosDe(c)).toBe(1);
  });

  it("un pedido con claves de más (una sucursal, una moneda) o un cliente de otra empresa: el genérico y no cobra nada", async () => {
    const c = await cliente();
    await aCuenta(c);
    const conSucursal = await pedido(c, [{ medio: "EFECTIVO", monto: "100.00" }], {
      extra: { sucursalId: e.sucursal },
    });
    expect(await cobrarACuentaDelCliente(d, e.gerente, conSucursal)).toMatchObject(GENERICO);
    const p = await pedido(c, [{ medio: "EFECTIVO", monto: "100.00" }]);
    const conMoneda = {
      ...p,
      cobros: p.cobros.map((x) => ({ ...x, moneda: "USD" })),
    };
    expect(await cobrarACuentaDelCliente(d, e.gerente, conMoneda)).toMatchObject(GENERICO);
    expect(
      await previsualizarLaCobranzaACuenta(d, e.gerente, { clienteId: c, monto: "1.00", x: 1 }),
    ).toMatchObject(GENERICO);
    expect(await ingresosDe(c)).toBe(0);

    const ajeno = await cliente(otra);
    const ajena = await hojaDeLaCobranzaACuenta(d, e.gerente, e.sucursal, { parteId: ajeno });
    expect(ajena.ok).toBe(false);
    const cobroAjeno = await cobrarACuentaDelCliente(
      d,
      e.gerente,
      await pedido(ajeno, [{ medio: "EFECTIVO", monto: "100.00" }]),
    );
    expect(cobroAjeno.ok).toBe(false);
    expect(await ingresosDe(ajeno)).toBe(0);
  });
});
