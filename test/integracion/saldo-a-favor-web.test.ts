import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearApoyoDeLaExportacionDeCuentaCorriente } from "../../src/composicion/apoyo-de-exportacion-de-cuenta-corriente";
import {
  crearCobranzaACuenta,
  crearConsultasDeLaCobranzaACuenta,
  crearLecturasDeSenasAplicadas,
} from "../../src/composicion/cobranza-a-cuenta";
import {
  cobrarACuentaDelCliente,
  type DependenciasDeCobranzaACuentaWeb,
} from "../../src/composicion/cobranza-a-cuenta-web";
import { crearCobroACuenta } from "../../src/composicion/cobro-a-cuenta";
import type { TxDeApp } from "../../src/composicion/conexiones";
import {
  anularLaCobranzaACuenta,
  aplicarElSaldoAFavor,
  deshacerLaAplicacion,
  hojaDelSaldoAFavor,
  type DependenciasDeSaldoAFavorWeb,
} from "../../src/composicion/saldo-a-favor-web";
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
 * «Aplicar saldo a favor», «Deshacer» y «Anular cobranza a cuenta» por la composición web (T1b-2b), con base real y roles reales. Previene: aplicar más saldo a favor del que hay (dos aplicaciones a
 * la vez), aplicar o deshacer dos veces por un reintento, deshacer un par que no es del cliente o con un importe del navegador, y anular una cobranza cuyo saldo a favor ya se aplicó.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const GENERICO = { ok: false, error: { codigo: "CAJA_ACCION_NO_PERMITIDA" } };

describe.skipIf(base === null)(
  "composición web: saldo a favor y anular la cobranza (T1b-2b)",
  () => {
    let m: MundoDeVentas;
    let e: EscenarioDeVentas;
    let otra: EscenarioDeVentas;
    let cobranza: DependenciasDeCobranzaACuentaWeb;
    let d: DependenciasDeSaldoAFavorWeb;
    const registrados: string[] = [];

    beforeAll(async () => {
      if (base === null) return;
      m = await montarVentas(base, { conexiones: 16, cuentaCorriente: true });
      e = await m.escenario();
      otra = await m.escenario();
      const transacciones = m.entorno as unknown as Transacciones<TxDeApp>;
      const reglas = REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE;
      const cuenta = () =>
        crearConsultasDeCuentaCorriente({
          transacciones,
          reglas,
          apoyo: crearApoyoDeLaExportacionDeCuentaCorriente(),
        });
      const respuesta = { registrar: (x: string) => registrados.push(x) };
      cobranza = {
        cobranza: () => crearCobranzaACuenta({ transacciones, reglas }),
        consultasDeLaCobranza: () => crearConsultasDeLaCobranzaACuenta({ transacciones, reglas }),
        cuenta,
        cajas: () => m.consultas,
        cobro: () => crearCobroACuenta({ transacciones, reglas }),
        respuesta,
      };
      d = {
        cobranza: () => crearCobranzaACuenta({ transacciones, reglas }),
        consultasDeLaCobranza: () => crearConsultasDeLaCobranzaACuenta({ transacciones, reglas }),
        lecturasDeSenas: () => crearLecturasDeSenasAplicadas({ transacciones, reglas }),
        respuesta,
      };
    });
    afterAll(async () => {
      if (base !== null) await m.cerrar();
    });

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
    /** Un cliente con $500 a favor (cobró $1.500 contra una deuda de $1.000) y una deuda nueva de $1.000 abierta. */
    const conSaldoAFavorYUnaDeuda = async (de: EscenarioDeVentas = e) => {
      const c = await cliente(de);
      await aCuenta(c, de);
      const caja = await m.cajaAbierta(de);
      const cobrado = await cobrarACuentaDelCliente(cobranza, de.gerente, {
        claveIdempotencia: nuevaClave(),
        clienteId: c,
        cajaId: caja.cajaId,
        cobros: [
          { medioDePagoId: caja.medios["EFECTIVO"], cuentaDeCobroId: null, monto: "1500.00" },
        ],
      });
      if (!cobrado.ok) throw new Error("no cobró");
      await aCuenta(c, de);
      const hoja = await hojaDelSaldoAFavor(d, de.gerente, { parteId: c });
      if (!hoja.ok) throw new Error("sin hoja");
      const deuda = hoja.dato.deudas[0];
      if (deuda === undefined) throw new Error("sin deuda");
      return { clienteId: c, cargoId: deuda.cargoId, ingresoId: cobrado.dato.ingresoId };
    };
    const creditoDe = async (clienteId: string, de: EscenarioDeVentas = e): Promise<string> => {
      const h = await hojaDelSaldoAFavor(d, de.gerente, { parteId: clienteId });
      if (!h.ok)
        throw new Error("sin hoja " + JSON.stringify(hoja) + registrados.join("|").slice(0, 900));
      const c = h.dato.creditos[0];
      if (c === undefined) throw new Error("sin saldo a favor");
      return c.creditoId;
    };
    const hoja = async (clienteId: string) => {
      const h = await hojaDelSaldoAFavor(d, e.gerente, { parteId: clienteId });
      if (!h.ok)
        throw new Error("sin hoja " + JSON.stringify(hoja) + registrados.join("|").slice(0, 900));
      return h.dato;
    };

    it("RECEPCIÓN (A-119): ve la hoja, aplica con doble clic una sola vez y no puede deshacer; el gerente sí", async () => {
      const { clienteId, cargoId } = await conSaldoAFavorYUnaDeuda();
      const creditoId = await creditoDe(clienteId);
      const laHoja = await hojaDelSaldoAFavor(d, e.operador, { parteId: clienteId });
      expect(laHoja.ok && laHoja.dato.saldoAFavor.monto).toBe("500.00");
      const pedido = {
        claveIdempotencia: nuevaClave(),
        clienteId,
        creditoId,
        cargoId,
        monto: "300.00",
      };
      const [a, b] = await Promise.all([
        aplicarElSaldoAFavor(d, e.operador, pedido),
        aplicarElSaldoAFavor(d, e.operador, pedido),
      ]);
      expect([a.ok, b.ok]).toEqual([true, true]);
      expect((await hoja(clienteId)).saldoAFavor.monto).toBe("200.00");
      const deshacer = { claveIdempotencia: nuevaClave(), clienteId, creditoId, cargoId };
      expect((await deshacerLaAplicacion(d, e.operador, deshacer)).ok).toBe(false);
      expect((await hoja(clienteId)).saldoAFavor.monto).toBe("200.00");
      expect((await deshacerLaAplicacion(d, e.gerente, deshacer)).ok).toBe(true);
    });

    it("RECEPCIÓN: dos personas a la vez sobre el mismo saldo no aplican más de lo que hay", async () => {
      const { clienteId, cargoId } = await conSaldoAFavorYUnaDeuda();
      const creditoId = await creditoDe(clienteId);
      const pedido = () => ({
        claveIdempotencia: nuevaClave(),
        clienteId,
        creditoId,
        cargoId,
        monto: "400.00",
      });
      const [a, b] = await Promise.all([
        aplicarElSaldoAFavor(d, e.operador, pedido()),
        aplicarElSaldoAFavor(d, e.gerente, pedido()),
      ]);
      expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
      expect((await hoja(clienteId)).saldoAFavor.monto).toBe("100.00");
    });

    it("RECEPCIÓN de otra sucursal: no ve las deudas ni el saldo, y no puede aplicarlos; otra empresa tampoco", async () => {
      const { clienteId, cargoId } = await conSaldoAFavorYUnaDeuda();
      const creditoId = await creditoDe(clienteId);
      // La misma persona de recepción, ahora asignada solo a la otra sucursal.
      await m.dueno.query(
        "update asignacion_sucursal set sucursal_id = $1 where empresa_id = $2 and persona_id = $3",
        [e.otraSucursal, e.empresa, e.personaDelOperador],
      );
      const otra = e.operador;
      const h = await hojaDelSaldoAFavor(d, otra, { parteId: clienteId });
      expect(h.ok && [h.dato.saldoAFavor.monto, h.dato.deudas, h.dato.creditos]).toEqual([
        "0.00",
        [],
        [],
      ]);
      const pedido = {
        claveIdempotencia: nuevaClave(),
        clienteId,
        creditoId,
        cargoId,
        monto: "100.00",
      };
      expect((await aplicarElSaldoAFavor(d, otra, pedido)).ok).toBe(false);
      const ajena = await m.escenario();
      expect((await hojaDelSaldoAFavor(d, ajena.operador, { parteId: clienteId })).ok).toBe(false);
      expect((await aplicarElSaldoAFavor(d, ajena.operador, pedido)).ok).toBe(false);
      expect((await hoja(clienteId)).saldoAFavor.monto).toBe("500.00");
      await m.dueno.query(
        "update asignacion_sucursal set sucursal_id = $1 where empresa_id = $2 and persona_id = $3",
        [e.sucursal, e.empresa, e.personaDelOperador],
      );
    });

    it("aplicar: baja el saldo a favor y la deuda; la misma clave otra vez no aplica dos veces; deshacer devuelve todo", async () => {
      const { clienteId, cargoId } = await conSaldoAFavorYUnaDeuda();
      expect((await hoja(clienteId)).saldoAFavor.monto).toBe("500.00");
      const creditoId = await creditoDe(clienteId);
      const pedido = {
        claveIdempotencia: nuevaClave(),
        clienteId,
        creditoId,
        cargoId,
        monto: "300.00",
      };
      const r = await aplicarElSaldoAFavor(d, e.gerente, pedido);
      expect(r).toEqual({ ok: true, dato: { yaExistia: false } });
      expect(await aplicarElSaldoAFavor(d, e.gerente, pedido)).toEqual({
        ok: true,
        dato: { yaExistia: true },
      });
      const despues = await hoja(clienteId);
      expect(despues.saldoAFavor.monto).toBe("200.00");
      expect(despues.deudas.find((x) => x.cargoId === cargoId)?.pendiente.monto).toBe("700.00");
      expect(despues.aplicaciones.map((a) => [a.cargoId, a.importe.monto])).toEqual([
        [cargoId, "300.00"],
      ]);
      expect(despues.aplicaciones[0]?.deuda?.ticket).not.toBeNull();

      const aplicacion = despues.aplicaciones[0];
      if (aplicacion === undefined) return;
      const deshacer = {
        claveIdempotencia: nuevaClave(),
        clienteId,
        creditoId: aplicacion.creditoId,
        cargoId,
      };
      expect(await deshacerLaAplicacion(d, e.gerente, deshacer)).toEqual({
        ok: true,
        dato: { yaExistia: false },
      });
      const deshecho = await hoja(clienteId);
      expect(deshecho.saldoAFavor.monto).toBe("500.00");
      expect(deshecho.aplicaciones).toEqual([]);
      // Repetir el «Deshacer» (ya no hay aplicación vigente): no deshace dos veces.
      expect((await deshacerLaAplicacion(d, e.gerente, deshacer)).ok).toBe(false);
      expect((await hoja(clienteId)).saldoAFavor.monto).toBe("500.00");
    });

    it("IDEMPOTENCIA: aplicar el saldo a favor ENTERO y repetir el mismo pedido devuelve lo hecho (el saldo ya no figura abierto) y no aplica dos veces", async () => {
      const { clienteId, cargoId } = await conSaldoAFavorYUnaDeuda();
      const pedido = {
        claveIdempotencia: nuevaClave(),
        clienteId,
        creditoId: await creditoDe(clienteId),
        cargoId,
        monto: "500.00",
      };
      expect(await aplicarElSaldoAFavor(d, e.gerente, pedido)).toEqual({
        ok: true,
        dato: { yaExistia: false },
      });
      expect((await hoja(clienteId)).creditos).toEqual([]);
      expect(await aplicarElSaldoAFavor(d, e.gerente, pedido)).toEqual({
        ok: true,
        dato: { yaExistia: true },
      });
      const despues = await hoja(clienteId);
      expect(despues.saldoAFavor.monto).toBe("0.00");
      expect(despues.aplicaciones.map((a) => a.importe.monto)).toEqual(["500.00"]);
    });

    it("CONCURRENCIA: dos aplicaciones a la vez que juntas pasan el saldo a favor: una sola entra", async () => {
      const { clienteId, cargoId } = await conSaldoAFavorYUnaDeuda();
      const creditoId = await creditoDe(clienteId);
      const pedido = () => ({
        claveIdempotencia: nuevaClave(),
        clienteId,
        creditoId,
        cargoId,
        monto: "400.00",
      });
      const [a, b] = await Promise.all([
        aplicarElSaldoAFavor(d, e.gerente, pedido()),
        aplicarElSaldoAFavor(d, e.gerente, pedido()),
      ]);
      expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
      expect((await hoja(clienteId)).saldoAFavor.monto).toBe("100.00");
    });

    it("no se aplica más que el saldo a favor; un pedido con claves de más o un deshacer con importe es el genérico", async () => {
      const { clienteId, cargoId } = await conSaldoAFavorYUnaDeuda();
      const creditoId = await creditoDe(clienteId);
      const deMas = await aplicarElSaldoAFavor(d, e.gerente, {
        claveIdempotencia: nuevaClave(),
        clienteId,
        creditoId,
        cargoId,
        monto: "600.00",
      });
      expect(deMas.ok).toBe(false);
      expect(
        await aplicarElSaldoAFavor(d, e.gerente, {
          claveIdempotencia: nuevaClave(),
          clienteId,
          creditoId,
          cargoId,
          monto: "10.00",
          sucursalId: randomUUID(),
        }),
      ).toMatchObject(GENERICO);
      expect(
        await deshacerLaAplicacion(d, e.gerente, {
          claveIdempotencia: nuevaClave(),
          clienteId,
          creditoId: randomUUID(),
          cargoId,
          importe: { moneda: "ARS", monto: "1.00" },
        }),
      ).toMatchObject(GENERICO);
      expect((await hoja(clienteId)).saldoAFavor.monto).toBe("500.00");
    });

    it("anular: rechazado con el saldo a favor aplicado; deshecho, anula una sola vez y las deudas vuelven a quedar abiertas", async () => {
      const { clienteId, cargoId, ingresoId } = await conSaldoAFavorYUnaDeuda();
      await aplicarElSaldoAFavor(d, e.gerente, {
        claveIdempotencia: nuevaClave(),
        clienteId,
        creditoId: await creditoDe(clienteId),
        cargoId,
        monto: "100.00",
      });
      const anular = { claveIdempotencia: nuevaClave(), ingresoId, motivo: "Se cobró por error" };
      expect((await anularLaCobranzaACuenta(d, e.gerente, anular)).ok).toBe(false);

      const [aplicacion] = (await hoja(clienteId)).aplicaciones;
      if (aplicacion === undefined) throw new Error("sin aplicación");
      await deshacerLaAplicacion(d, e.gerente, {
        claveIdempotencia: nuevaClave(),
        clienteId,
        creditoId: aplicacion.creditoId,
        cargoId,
      });
      const otraClave = { ...anular, claveIdempotencia: nuevaClave() };
      const [a, b] = await Promise.all([
        anularLaCobranzaACuenta(d, e.gerente, otraClave),
        anularLaCobranzaACuenta(d, e.gerente, otraClave),
      ]);
      expect(a.ok && b.ok).toBe(true);
      expect([a.ok && a.dato.yaExistia, b.ok && b.dato.yaExistia].sort()).toEqual([false, true]);
      const despues = await hoja(clienteId);
      expect(despues.saldoAFavor.monto).toBe("0.00");
      expect(despues.deudas.map((x) => x.pendiente.monto)).toEqual(["1000.00", "1000.00"]);
    });

    it("aislamiento: la hoja y aplicar sobre un cliente de otra empresa son el genérico", async () => {
      const ajeno = await cliente(otra);
      expect((await hojaDelSaldoAFavor(d, e.gerente, { parteId: ajeno })).ok).toBe(false);
      const r = await aplicarElSaldoAFavor(d, e.gerente, {
        claveIdempotencia: nuevaClave(),
        clienteId: ajeno,
        creditoId: randomUUID(),
        cargoId: randomUUID(),
        monto: "10.00",
      });
      expect(r.ok).toBe(false);
    });

    it("elegir un saldo a favor que no es del cliente (de otro cliente o de otra empresa) es el genérico y no mueve nada", async () => {
      const { clienteId, cargoId } = await conSaldoAFavorYUnaDeuda();
      const otroCliente = await conSaldoAFavorYUnaDeuda();
      const deOtraEmpresa = await conSaldoAFavorYUnaDeuda(otra);
      const ajenos = [
        await creditoDe(otroCliente.clienteId),
        await creditoDe(deOtraEmpresa.clienteId, otra),
      ];
      for (const creditoId of ajenos) {
        expect(
          await aplicarElSaldoAFavor(d, e.gerente, {
            claveIdempotencia: nuevaClave(),
            clienteId,
            creditoId,
            cargoId,
            monto: "100.00",
          }),
        ).toMatchObject(GENERICO);
      }
      expect((await hoja(clienteId)).saldoAFavor.monto).toBe("500.00");
      expect((await hoja(otroCliente.clienteId)).saldoAFavor.monto).toBe("500.00");
      const ajena = await hojaDelSaldoAFavor(d, otra.gerente, { parteId: deOtraEmpresa.clienteId });
      expect(ajena.ok && ajena.dato.saldoAFavor.monto).toBe("500.00");
    });

    it("elegir un saldo a favor que no alcanza es rechazado aunque otro del cliente sí alcance: no se elige solo", async () => {
      const { clienteId, cargoId } = await conSaldoAFavorYUnaDeuda();
      // Un segundo saldo a favor, más chico ($200): el cobro de $1.200 salda la deuda abierta y deja $200 a favor; después nace una deuda nueva.
      const caja = await m.cajaAbierta(e);
      const segundo = await cobrarACuentaDelCliente(cobranza, e.gerente, {
        claveIdempotencia: nuevaClave(),
        clienteId,
        cajaId: caja.cajaId,
        cobros: [
          { medioDePagoId: caja.medios["EFECTIVO"], cuentaDeCobroId: null, monto: "1200.00" },
        ],
      });
      expect(segundo.ok).toBe(true);
      await aCuenta(clienteId);
      const antes = await hoja(clienteId);
      const chico = antes.creditos.find((c) => c.pendiente.monto === "200.00");
      const grande = antes.creditos.find((c) => c.pendiente.monto === "500.00");
      const deuda = antes.deudas[0];
      if (chico === undefined || grande === undefined || deuda === undefined) {
        throw new Error("faltan los dos saldos a favor o la deuda");
      }
      expect(cargoId).not.toBe(deuda.cargoId);
      const pedido = (creditoId: string) => ({
        claveIdempotencia: nuevaClave(),
        clienteId,
        creditoId,
        cargoId: deuda.cargoId,
        monto: "300.00",
      });
      expect(await aplicarElSaldoAFavor(d, e.gerente, pedido(chico.creditoId))).toMatchObject(
        GENERICO,
      );
      expect((await hoja(clienteId)).saldoAFavor.monto).toBe(antes.saldoAFavor.monto);
      // El que alcanza, elegido a mano, sí se aplica.
      expect(await aplicarElSaldoAFavor(d, e.gerente, pedido(grande.creditoId))).toEqual({
        ok: true,
        dato: { yaExistia: false },
      });
      expect((await hoja(clienteId)).saldoAFavor.monto).toBe("400.00");
    });
  },
);
