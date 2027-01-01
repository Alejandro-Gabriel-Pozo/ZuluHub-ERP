import { crearReferenciasDeLaCuenta } from "./referencias-de-la-cuenta";
import type { ContextoOperativo } from "../contexto/contexto";
import { ok } from "../primitivas/resultado/resultado";
import { corteDeLaCarga } from "./barrido-de-facturas-a-cuenta";
import {
  crearCasosDeUsoDeCuentaCorriente,
  crearConsultasDeCuentaCorriente,
} from "../modulos/cuenta_corriente/publico";
import { crearApoyoDeLaExportacionDeCuentaCorriente } from "./apoyo-de-exportacion-de-cuenta-corriente";
import {
  crearCobranzaACuenta,
  crearConsultasDeLaCobranzaACuenta,
  crearLecturasDeCobrarDeuda,
  crearLecturasDeSenasAplicadas,
} from "./cobranza-a-cuenta";
import { crearCobroACuenta } from "./cobro-a-cuenta";
import { crearVerComoSeCubrioLaFactura } from "./cobertura-de-la-factura";
import { crearCompensacion, crearConsultasDeLaCompensacion } from "./compensacion";
import { crearSaldoInicial } from "./saldo-inicial";
import { crearCuentasDeConsumoParaVender } from "./cuentas-de-consumo-para-vender";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeCuentaCorriente({ conexiones, reglas }: BaseDeWeb) {
  return {
    /** Con qué se cubrió una factura a cuenta: lo lee el detalle del comprobante. */
    comoSeCubrioLaFactura: perezoso(() =>
      crearVerComoSeCubrioLaFactura({ transacciones: conexiones.transaccionesDeApp, reglas }),
    ),
    /**
     * Cuenta corriente de clientes (CC-5, A1): las consultas de la lista de clientes con cuenta y de la ficha con su estado de cuenta, cada una con SU acción (`cuenta_corriente.ver`). El apoyo de
     * ventas, caja y empresas (el ticket de cada movimiento, el medio de cada cobro y el nombre de las sucursales) lo arma esta composición: es el único lugar donde se tocan los módulos. Los casos
     * de uso de la ficha (habilitar, suspender, reactivar y cambiar condiciones; A2) corren cada uno con su acción (`cuenta_corriente.administrar`); los que corren dentro de la transacción de ventas no salen por acá.
     */
    consultasDeCuentaCorriente: perezoso(() =>
      crearConsultasDeCuentaCorriente({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        apoyo: crearApoyoDeLaExportacionDeCuentaCorriente(),
        referencias: crearReferenciasDeLaCuenta(reglas),
      }),
    ),
    casosDeUsoDeCuentaCorriente: perezoso(() => {
      const casos = crearCasosDeUsoDeCuentaCorriente({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        // El apoyo de ventas, caja y empresas que necesita la exportación (CC-5 D); sin él `exportarCuentaCorriente` se rechaza (nace cerrado).
        apoyoDeLaExportacion: crearApoyoDeLaExportacionDeCuentaCorriente(),
        // La cuenta de consumo abierta que se está vendiendo (CC-5, B1a): sin ella el saldo por cuenta se rechaza (nace cerrado); por sucursal no la necesita.
        cuentasDeConsumoParaVender: crearCuentasDeConsumoParaVender(),
      });
      // Solo los de la ficha, la exportación a Excel y el saldo de UN cliente al vender a cuenta (B1a), que tienen guard propio: los que corren en la transacción de ventas (cargar, cobrar, anular) no salen a la web.
      return {
        habilitarCuentaDelCliente: casos.habilitarCuentaDelCliente,
        cambiarCondicionesDeLaCuenta: casos.cambiarCondicionesDeLaCuenta,
        suspenderCuentaDelCliente: casos.suspenderCuentaDelCliente,
        reactivarCuentaDelCliente: casos.reactivarCuentaDelCliente,
        exportarCuentaCorriente: casos.exportarCuentaCorriente,
        verClienteParaVender: casos.verClienteParaVender,
      };
    }),
    /**
     * Las lecturas del libro de «Cobrar un ticket a cuenta» (CC-5 B2a): el cargo pendiente más antiguo de un cliente y su saldo, cada una con SU acción (`cuenta_corriente.ver`). El cobro mismo es
     * `cobrar` de ventas (`casosDeUsoDeVentas`): esta composición solo une las dos piezas en `cobrar-a-cuenta-web.ts`.
     */
    cobroACuenta: perezoso(() =>
      crearCobroACuenta({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    /**
     * «Cobrar a cuenta» (T1b-2a) y el saldo a favor (T1b-2b): la cobranza de un cliente sin ticket, aplicar y deshacer su saldo a favor, anular la cobranza, y las lecturas de sus hojas.
     */
    cobranzaACuenta: perezoso(() => {
      const casos = crearCobranzaACuenta({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
      });
      return {
        cobrarACuenta: casos.cobrarACuenta,
        cobrarDeuda: casos.cobrarDeuda,
        aplicarSaldoAFavor: casos.aplicarSaldoAFavor,
        deshacerAplicacionDeSaldoAFavor: casos.deshacerAplicacionDeSaldoAFavor,
        deshacerSenaAplicada: casos.deshacerSenaAplicada,
        anularCobranzaACuenta: casos.anularCobranzaACuenta,
      };
    }),
    /** Las lecturas de «Cobrar deuda» (DEC-CCL-030): buscar quién debe y su hoja. */
    lecturasDeCobrarDeuda: perezoso(() =>
      crearLecturasDeCobrarDeuda({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    lecturasDeSenasAplicadas: perezoso(() =>
      crearLecturasDeSenasAplicadas({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    consultasDeLaCobranzaACuenta: perezoso(() =>
      crearConsultasDeLaCobranzaACuenta({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    /**
     * «Compensar cuentas» (D): compensar las dos cuentas de una parte y anular una compensación (cada caso con SU acción, `cuenta_corriente.compensar`), y la hoja de la pantalla (`cuenta_corriente.ver`).
     */
    compensacion: perezoso(() => {
      const casos = crearCompensacion({ transacciones: conexiones.transaccionesDeApp(), reglas });
      return {
        compensarCuentas: casos.compensarCuentas,
        anularCompensacion: casos.anularCompensacion,
      };
    }),
    /** El saldo inicial de un cliente (0277): cargar y anular (`cuenta_corriente.cargar_saldo_inicial`). */
    saldoInicial: perezoso(() =>
      crearSaldoInicial({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    /** ¿Una factura emitida hoy se cargaría sola a la cuenta? Sin eso, «Emitir» no ofrece cuenta ni importe. */
    cargaDeFacturas: perezoso(() => ({
      seCargan: async (contexto: ContextoOperativo): Promise<boolean> => {
        const r = await conexiones.transaccionesDeApp().ejecutar({ contexto }, async (tx) => {
          const corte = corteDeLaCarga(await tx.derechos.deLaEmpresa(contexto));
          return ok(corte !== null && corte <= contexto.ahora);
        });
        return r.ok && r.valor;
      },
    })),
    consultasDeLaCompensacion: perezoso(() =>
      crearConsultasDeLaCompensacion({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
