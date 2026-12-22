import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { fuenteDeSaldoDelLibro } from "../../src/composicion/anonimizacion-de-partes";
import { crearApoyoDeLaExportacionDeCuentaCorriente } from "../../src/composicion/apoyo-de-exportacion-de-cuenta-corriente";
import {
  crearCasosDeUsoDeCuentaCorriente,
  crearConsultasDeCuentaCorriente,
} from "../../src/modulos/cuenta_corriente/publico";
import {
  anularAsientoEnTx,
  imputarEnTx,
  registrarAsientoEnTx,
  saldoDeParte,
  saldosDeLasPartes,
  estadoDeCuenta,
  movimientosDeLasPartes,
  type TxDeSaldos,
} from "../../src/modulos/saldos_de_partes/publico";
import { importeAJson, importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import type { TxDeApp } from "../../src/composicion/conexiones";
import type { Transacciones } from "../../src/puertos/transacciones";
import { HUELLA, claveNueva } from "./caja-apoyo";
import { cuitUnico, sufijoUnico } from "./unicos";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  cuentaConLinea,
  montarVentas,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * DEC-CCL-025 (dueño, 22/12/2026): la seña retenida NO suma en el saldo de la cuenta corriente. No baja la deuda, no sube lo disponible y no abre lugar en el límite; cuenta recién lo que se
 * aplica a una deuda. Con la base real: el saldo, las consultas, el control del límite al vender, el estado de cuenta y los movimientos de la exportación dicen lo mismo.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

type Tx = TxDeApp & TxDeSaldos;

describe.skipIf(base === null)("cuenta corriente: la seña retenida no suma en el saldo", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeVentas;
  let transacciones!: Transacciones<Tx>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { conexiones: 16, cuentaCorriente: true });
    e = await m.escenario();
    transacciones = m.entorno as unknown as Transacciones<Tx>;
  });
  afterAll(async () => {
    if (base !== null) await m.cerrar();
  });

  const cliente = async (limite: string): Promise<string> => {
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
    await m.dueno.query(
      `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, $3, $4, $5, $6)`,
      [e.empresa, id, limite, claveNueva(), HUELLA, e.gerente.personaId],
    );
    return id;
  };
  const enTx = <T>(f: (tx: Tx) => Promise<T>) =>
    transacciones.ejecutar({ contexto: e.gerente }, async (tx) => ({
      ok: true as const,
      valor: await f(tx),
    }));
  /** Un asiento del cliente por el libro: la deuda (positiva) o la seña (negativa). */
  const asentar = async (
    parteId: string,
    clase: "CARGO_DE_VENTA_A_CUENTA" | "SENA",
    monto: string,
    clave = claveNueva(),
    origenId: string = randomUUID(),
  ) =>
    valorDe(
      await transacciones.ejecutar({ contexto: e.gerente }, (tx) =>
        registrarAsientoEnTx(tx, e.gerente, {
          parteId,
          sentido: "A_COBRAR",
          clase,
          importe: importeDesdeTexto(ARS, monto),
          origen: { tipo: "prueba.sena", id: origenId, orden: 1 },
          clave,
          hechoEn: e.gerente.ahora,
          distribucion: [{ centroDeCosto: e.sucursal, importe: importeDesdeTexto(ARS, monto) }],
        }),
      ),
    ).asientoId;

  const consultas = () =>
    crearConsultasDeCuentaCorriente({
      transacciones: transacciones,
      reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
      apoyo: crearApoyoDeLaExportacionDeCuentaCorriente(),
    });
  const pesos = (monto: string) => importeAJson(importeDesdeTexto(ARS, monto));

  /** Todo lo que lee el saldo dice lo mismo. */
  const esperar = async (parteId: string, saldo: string, disponible: string) => {
    const c = consultas();
    const estado = valorDe(await c.verEstadoDeCuenta(e.gerente, { parteId }));
    expect(estado.saldo).toEqual(pesos(saldo));
    expect(estado.disponible).toEqual(pesos(disponible));
    expect(estado.lineas.at(-1)?.saldoAcumulado).toEqual(pesos(saldo));
    const ficha = valorDe(await c.verCuentaDelCliente(e.gerente, { parteId }));
    expect(ficha.saldo).toEqual(pesos(saldo));
    expect(ficha.disponible).toEqual(pesos(disponible));
    const fila = valorDe(await c.listarClientesConCuenta(e.gerente)).clientes.find(
      (x) => x.cuenta.parteId === parteId,
    );
    expect(fila?.saldo).toEqual(pesos(saldo));
    expect(fila?.disponible).toEqual(pesos(disponible));
    const libro = valorDe(
      await enTx(async (tx) => ({
        uno: await saldoDeParte(tx, e.gerente, parteId, "A_COBRAR"),
        varios: await saldosDeLasPartes(tx, e.gerente, [parteId], "A_COBRAR"),
        lineas: await estadoDeCuenta(tx, e.gerente, parteId, "A_COBRAR"),
        movimientos: await movimientosDeLasPartes(tx, e.gerente, [parteId], "A_COBRAR", 100),
      })),
    );
    const esperado = importeDesdeTexto(ARS, saldo);
    expect(libro.uno).toEqual(esperado);
    expect(libro.varios).toEqual([{ parteId, saldo: esperado }]);
    const suma = (filas: readonly { importe: { unidades: bigint } }[]) =>
      filas.reduce((s, f) => s + f.importe.unidades, 0n);
    expect(suma(libro.lineas)).toBe(esperado.unidades);
    // Los movimientos son lo que arma la exportación: suman el saldo.
    expect(suma(libro.movimientos)).toBe(esperado.unidades);
  };

  const venderACuenta = async (parteId: string) => {
    const { cuenta } = await cuentaConLinea(m, e, e.gerente);
    return m.casos.cerrarCuenta(e.gerente, {
      cuentaId: cuenta,
      ejemplarId: nuevoId(),
      clienteId: parteId,
      totalEsperado: { moneda: "ARS", monto: "1000.00" },
    });
  };

  it("deuda $60.000, seña $50.000 y límite $100.000: el disponible es $40.000 (no $90.000); repetir la seña, o dos a la vez, no cambia nada", async () => {
    const c = await cliente("100000.00");
    await asentar(c, "CARGO_DE_VENTA_A_CUENTA", "60000.00");
    await esperar(c, "60000.00", "40000.00");
    const clave = claveNueva();
    const origen = randomUUID();
    const sena = await asentar(c, "SENA", "-50000.00", clave, origen);
    await esperar(c, "60000.00", "40000.00");
    expect(await asentar(c, "SENA", "-50000.00", clave, origen)).toBe(sena);
    await esperar(c, "60000.00", "40000.00");
    await Promise.all([asentar(c, "SENA", "-10000.00"), asentar(c, "SENA", "-20000.00")]);
    await esperar(c, "60000.00", "40000.00");
    const estado = valorDe(await consultas().verEstadoDeCuenta(e.gerente, { parteId: c }));
    expect(estado.lineas.map((l) => l.clase)).toEqual(["CARGO_DE_VENTA_A_CUENTA"]);
  });

  it("LÍMITE: la seña no abre lugar para vender a cuenta, tampoco con dos ventas a la vez", async () => {
    const c = await cliente("61000.00");
    await asentar(c, "CARGO_DE_VENTA_A_CUENTA", "60000.00");
    await asentar(c, "SENA", "-50000.00");
    const resultados = await Promise.all([venderACuenta(c), venderACuenta(c)]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    await esperar(c, "61000.00", "0.00");
    expect((await venderACuenta(c)).ok).toBe(false);
    await esperar(c, "61000.00", "0.00");
  });

  it("lo APLICADO de una seña sí cuenta (y una seña anulada no mueve nada)", async () => {
    const c = await cliente("100000.00");
    const cargo = await asentar(c, "CARGO_DE_VENTA_A_CUENTA", "60000.00");
    const sena = await asentar(c, "SENA", "-50000.00");
    valorDe(
      await transacciones.ejecutar({ contexto: e.gerente }, (tx) =>
        imputarEnTx(tx, e.gerente, {
          saldanteId: sena,
          repartos: [{ saldadoId: cargo, importe: importeDesdeTexto(ARS, "30000.00") }],
          clave: claveNueva(),
        }),
      ),
    );
    await esperar(c, "30000.00", "70000.00");

    const otra = await asentar(c, "SENA", "-5000.00");
    valorDe(
      await transacciones.ejecutar({ contexto: e.gerente }, (tx) =>
        anularAsientoEnTx(tx, e.gerente, {
          asientoId: otra,
          detalle: "PRUEBA",
          clave: claveNueva(),
        }),
      ),
    );
    await esperar(c, "30000.00", "70000.00");
  });

  it("una seña retenida sigue bloqueando la anonimización, aunque el saldo que se muestra sea cero", async () => {
    const c = await cliente("100000.00");
    await asentar(c, "SENA", "-50000.00");
    const mostrado = valorDe(await enTx((tx) => saldoDeParte(tx, e.gerente, c, "A_COBRAR")));
    expect(mostrado).toEqual(importeDesdeTexto(ARS, "0.00"));
    const impedimentos = valorDe(
      await enTx((tx) => fuenteDeSaldoDelLibro(tx.saldos)(e.gerente.empresaId, c)),
    );
    expect(impedimentos).toEqual([
      { modulo: "saldos_de_partes", motivo: "SALDO_DISTINTO_DE_CERO" },
    ]);
  });

  it("la exportación sigue disponible para un cliente con señas", async () => {
    const c = await cliente("100000.00");
    await asentar(c, "SENA", "-50000.00");
    const casos = crearCasosDeUsoDeCuentaCorriente({
      transacciones: transacciones,
      reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
      apoyoDeLaExportacion: crearApoyoDeLaExportacionDeCuentaCorriente(),
    });
    expect((await casos.exportarCuentaCorriente(e.gerente)).ok).toBe(true);
  });
});
