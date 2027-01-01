import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { crearCobranzaACuenta } from "../../src/composicion/cobranza-a-cuenta";
import type { TxDeApp } from "../../src/composicion/conexiones";
import { crearLecturaDeOrigenesDeCobros } from "../../src/composicion/origenes-de-cobros";
import { crearApoyoDeLaExportacionDeCuentaCorriente } from "../../src/composicion/apoyo-de-exportacion-de-cuenta-corriente";
import { crearReferenciasDeLaCuenta } from "../../src/composicion/referencias-de-la-cuenta";
import { crearSaldoInicial } from "../../src/composicion/saldo-inicial";
import {
  cargarFacturaEnTx,
  crearConsultasDeCuentaCorriente,
  type TxDeFacturaACuenta,
} from "../../src/modulos/cuenta_corriente/publico";
import {
  crearLecturaDeLosCargosDeUnSaldante,
  crearLecturaDelHistorialDeUnCargo,
  type SaldosDb,
} from "../../src/modulos/saldos_de_partes/publico";
import {
  crearLecturaDeNumerosDeComprobantesCargados,
  type VentaSinEmisionDb,
} from "../../src/modulos/venta_sin_emision/publico";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { fechaCivilDesdeTexto } from "../../src/primitivas/tiempo/fecha-civil";
import type { Transacciones } from "../../src/puertos/transacciones";
import { HUELLA, claveNueva } from "./caja-apoyo";
import {
  asegurarSerie,
  cerrarSerie,
  crearEscenario,
  datosDeComprobante,
  entrarEnValidacion,
  insertarComprobante,
  marcarAutorizado,
  reservarSerie,
  serieDe,
  viaDueno,
} from "./facturacion-apoyo";
import { acepta } from "./fiscal-apoyo";
import { cuitUnico, sufijoUnico } from "./unicos";
import {
  REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
  montarVentas,
  nuevaClave,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";

/**
 * De qué es cada movimiento y cada cobro (pantalla 2 de cobros y facturas), con base real: la ficha dice qué factura cubrió cada cobro y cuánto quedó a favor, lo anulado sigue a la vista sin
 * sumar, el cierre nombra la factura y otra empresa no ve nada. Los registra `cuenta-corriente-cobranza-a-cuenta.test.ts`.
 */
const ars = (t: string) => importeDesdeTexto(ARS, t);
const pesos = (monto: string) => ({ moneda: "ARS", monto });

export function casosDeLasReferencias(): void {
  const base = inject("baseDePruebas");

  describe.skipIf(base === null)("cuenta corriente: qué cubrió cada cobro", () => {
    let m: MundoDeVentas;
    const transacciones = () => m.entorno as unknown as Transacciones<TxDeApp>;

    beforeAll(async () => {
      if (base === null) return;
      m = await montarVentas(base, {
        cuentaCorriente: true,
        facturacion: true,
        ajustarTx: (tx) => ({
          ...tx,
          historialDeCargos: crearLecturaDelHistorialDeUnCargo(tx.db.withTables<SaldosDb>()),
          cargosDeSaldantes: crearLecturaDeLosCargosDeUnSaldante(tx.db.withTables<SaldosDb>()),
          numerosDeComprobantesCargados: crearLecturaDeNumerosDeComprobantesCargados(
            tx.db.withTables<VentaSinEmisionDb>(),
          ),
        }),
      });
    });
    afterAll(async () => {
      if (base !== null) await m.cerrar();
    });

    /** Una empresa con datos fiscales y punto de venta, y un cliente con cuenta corriente. */
    const mundo = async () => {
      const e: EscenarioDeVentas = await m.escenario();
      const persona = e.gerente.personaId as string;
      const fila = (
        await m.filas<{ tenant: string; cuit: string; emisor: string }>(
          "select tenant_id as tenant, cuit, (select id from emisor where empresa_id = empresa.id) as emisor from empresa where id = $1",
          [e.empresa],
        )
      )[0] as { tenant: string; cuit: string; emisor: string };
      const fiscal = await crearEscenario(m.dueno, {
        mundo: { ...fila, empresa: e.empresa, sucursal: e.sucursal, persona },
      });
      const clienteId = randomUUID();
      await m.dueno.query(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, $2, gen_random_uuid(), 'JURIDICA', $3, 'CUIT', $4, $5)`,
        [clienteId, e.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), persona],
      );
      await m.dueno.query(
        "insert into parte_rol (empresa_id, parte_id, rol, activo) values ($1, $2, 'CUSTOMER', true)",
        [e.empresa, clienteId],
      );
      await m.dueno.query(
        `insert into cuenta_del_cliente (empresa_id, parte_id, plazo_dias, limite, clave_idempotencia, huella, habilitada_por)
       values ($1, $2, 30, '100000.00', $3, $4, $5)`,
        [e.empresa, clienteId, claveNueva(), HUELLA, persona],
      );
      /** Un comprobante AUTORIZADO al cliente: por omisión, una factura B de 121,00. */
      const comprobante = async (
        n: number,
        cambios: Record<string, unknown> = {},
      ): Promise<string> => {
        const ej = viaDueno(m.dueno);
        const datos = datosDeComprobante(fiscal, {
          receptor_parte_id: clienteId,
          condicion_de_venta: ["CUENTA_CORRIENTE"],
          ...cambios,
        });
        const id = datos["id"] as string;
        const serie = serieDe(fiscal, datos["tipo_comprobante"] as string);
        await m.dueno.query("begin");
        acepta(await insertarComprobante(ej, datos));
        acepta(await asegurarSerie(ej, serie));
        acepta(await reservarSerie(ej, serie, id));
        acepta(await entrarEnValidacion(ej, id, String(n)));
        acepta(await marcarAutorizado(ej, id));
        acepta(await cerrarSerie(ej, serie, true));
        await m.dueno.query("commit");
        return id;
      };

      const facturaId = await comprobante(1);
      const fecha = fechaCivilDesdeTexto("2026-12-18");
      if (!fecha.ok) throw new Error("fecha");
      valorDe(
        await transacciones().ejecutar({ contexto: e.gerente }, (tx) =>
          cargarFacturaEnTx(
            tx as unknown as TxDeFacturaACuenta,
            e.gerente,
            REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
            {
              comprobanteId: facturaId,
              clienteId,
              total: ars("121.00"),
              sucursalId: e.sucursal,
              fechaDeEmision: fecha.valor,
              vencimientoDePago: null,
            },
          ),
        ),
      );
      const caja = await m.cajaAbierta(e, { fondo: "0.00" });
      const cobranza = crearCobranzaACuenta({
        transacciones: transacciones(),
        reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
      });
      const cobrar = async (monto: string) =>
        valorDe(
          await cobranza.cobrarACuenta(e.gerente, {
            claveDeIdempotencia: nuevaClave(),
            clienteId,
            cajaId: caja.cajaId,
            cobros: [
              {
                medioDePagoId: caja.medios["EFECTIVO"] as string,
                cuentaDeCobroId: null,
                importe: pesos(monto),
              },
            ],
          }),
        );
      const ficha = async () =>
        valorDe(
          await crearConsultasDeCuentaCorriente({
            transacciones: transacciones(),
            reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
            apoyo: crearApoyoDeLaExportacionDeCuentaCorriente(),
            referencias: crearReferenciasDeLaCuenta(REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE),
          }).verEstadoDeCuenta(e.gerente, { parteId: clienteId }),
        ).lineas;
      /** El saldo que el cliente ya debía antes de usar el sistema: un cargo sin comprobante ni ticket. */
      const cargarSaldoInicial = async (monto: string) =>
        valorDe(
          await crearSaldoInicial({
            transacciones: transacciones(),
            reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
          }).cargarSaldoInicial(e.gerente, {
            claveDeIdempotencia: randomUUID(),
            clienteId,
            sucursalId: e.sucursal,
            importe: ars(monto),
          }),
        );
      return { e, clienteId, facturaId, cobranza, cobrar, ficha, cargarSaldoInicial };
    };

    it("la factura se nombra, el cobro dice que la cubrió y lo que sobró queda a favor; anulado, sigue a la vista sin sumar", async () => {
      const w = await mundo();
      const { ingresoId } = await w.cobrar("150.00");
      const antes = await w.ficha();
      const factura = {
        destino: "FACTURA",
        id: w.facturaId,
        tipo: "FACTURA_B",
        numero: expect.stringMatching(/^\d{5}-\d{8}$/) as string,
        enlace: true,
      };
      const de = (lineas: typeof antes, tipo: string) =>
        lineas.find((l) => l.tipo === tipo)?.referencias;
      expect(de(antes, "FACTURA_A_CUENTA")?.documento).toEqual(factura);
      expect(de(antes, "COBRANZA")).toEqual({
        documento: null,
        cubre: [{ documento: factura, importe: pesos("121.00"), vigente: true }],
        quedaAFavor: null,
      });
      expect(de(antes, "SALDO_A_FAVOR")).toEqual({
        documento: null,
        cubre: [],
        quedaAFavor: pesos("29.00"),
      });

      const origenes = valorDe(
        await crearLecturaDeOrigenesDeCobros({
          transacciones: () => transacciones(),
          reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
        })(w.e.gerente, [{ tipo: "caja.movimiento_de_dinero", id: ingresoId }]),
      );
      expect(origenes.porOrigen.get(ingresoId)?.facturas).toEqual([factura]);

      valorDe(
        await w.cobranza.anularCobranzaACuenta(w.e.gerente, {
          claveDeIdempotencia: nuevaClave(),
          ingresoId,
          motivo: "se cargó mal",
        }),
      );
      const despues = await w.ficha();
      expect(de(despues, "COBRANZA")).toEqual({
        documento: null,
        cubre: [{ documento: factura, importe: pesos("121.00"), vigente: false }],
        quedaAFavor: null,
      });
      expect(de(despues, "SALDO_A_FAVOR")?.quedaAFavor).toBeNull();
    });

    it("un cobro que también paga el saldo inicial lo nombra: lo que cubrió más lo que quedó a favor cierra con la plata que entró", async () => {
      const w = await mundo();
      await w.cargarSaldoInicial("700.00");
      await w.cobrar("1000.00");
      const lineas = await w.ficha();
      const pagos = lineas.filter((l) => l.tipo === "COBRANZA" || l.tipo === "SALDO_A_FAVOR");
      const centavos = (t: string) => importeDesdeTexto(ARS, t).unidades;
      for (const l of pagos) {
        const cubierto = (l.referencias?.cubre ?? []).reduce(
          (a, c) => a + centavos(c.importe.monto),
          centavos(l.referencias?.quedaAFavor?.monto ?? "0.00"),
        );
        expect(cubierto).toBe(-centavos(l.importe.monto));
      }
      const cobro = lineas.find((l) => l.tipo === "COBRANZA")?.referencias;
      expect(
        cobro?.cubre.map((c) => [c.documento.destino, c.documento.tipo, c.importe.monto]).sort(),
      ).toEqual([
        ["FACTURA", "FACTURA_B", "121.00"],
        ["SIN_DOCUMENTO", "SALDO_INICIAL", "700.00"],
      ]);
    });

    it("otra empresa no ve la ficha ni, por lo tanto, sus referencias", async () => {
      const w = await mundo();
      const ajena = await mundo();
      const r = await crearConsultasDeCuentaCorriente({
        transacciones: transacciones(),
        reglas: REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE,
        referencias: crearReferenciasDeLaCuenta(REGLAS_DE_PRUEBA_CON_CUENTA_CORRIENTE),
      }).verEstadoDeCuenta(ajena.e.gerente, { parteId: w.clienteId });
      expect(r).toEqual({ ok: false, error: "CUENTA_NO_ENCONTRADA" });
    });
  });
}
