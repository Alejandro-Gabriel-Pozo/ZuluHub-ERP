import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import { crearApoyoDeLaCompensacion } from "./apoyo-de-compensacion";
import { crearApoyoDeLaExportacionDeCuentaCorriente } from "./apoyo-de-exportacion-de-cuenta-corriente";
import {
  crearCasosDeCobranzaACuenta,
  crearConsultasDeCobrarDeuda,
  crearConsultasDeCobranzaACuenta,
  crearConsultasDeSenasAplicadas,
} from "../modulos/cuenta_corriente/publico";
import type { Transacciones } from "../puertos/transacciones";
import { crearCajaParaCuentaCorriente } from "./caja-para-cuenta-corriente";
import type { TxDeApp } from "./conexiones";

/**
 * La cobranza a cuenta del cliente y su saldo a favor (T1b), armados sobre la transacción de la app: la cuenta corriente, el libro y Caja sobre la MISMA conexión, así el ingreso de dinero
 * y los asientos van juntos o no va nada. La pantalla «Cobrar a cuenta» los usa por `cobranza-a-cuenta-web.ts`.
 */
export function crearCobranzaACuenta(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  return crearCasosDeCobranzaACuenta<TxDeApp>({
    transacciones: d.transacciones,
    reglas: d.reglas,
    caja: crearCajaParaCuentaCorriente<TxDeApp>(),
  });
}

/** Las lecturas de la hoja de «Cobrar a cuenta» (T1b-2a): la vista previa del reparto y el saldo a favor del cliente, cada una con SU acción. */
export function crearConsultasDeLaCobranzaACuenta(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  return crearConsultasDeCobranzaACuenta<TxDeApp>({
    transacciones: d.transacciones,
    apoyo: crearApoyoDeLaExportacionDeCuentaCorriente(),
    reglas: d.reglas,
    caja: crearCajaParaCuentaCorriente<TxDeApp>(),
  });
}

/** Las señas aplicadas a facturas de un cliente, para deshacerlas (acción de ver la cuenta). */
export function crearLecturasDeSenasAplicadas(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  return crearConsultasDeSenasAplicadas<TxDeApp>({
    transacciones: d.transacciones,
    reglas: d.reglas,
    apoyo: crearApoyoDeLaCompensacion(),
    caja: crearCajaParaCuentaCorriente<TxDeApp>(),
  });
}

/** Las lecturas de «Cobrar deuda»: buscar quién debe y su hoja. Nombra cada cargo con el mismo apoyo que «Compensar cuentas» (ticket, factura de venta). */
export function crearLecturasDeCobrarDeuda(
  d: Readonly<{ transacciones: Transacciones<TxDeApp>; reglas: ReglasDeEmpresa }>,
) {
  return crearConsultasDeCobrarDeuda<TxDeApp>({
    transacciones: d.transacciones,
    reglas: d.reglas,
    apoyo: crearApoyoDeLaCompensacion(),
    ingresoPorClave: async (tx, empresa, clave) => {
      const acto = await tx.movimientosDeDinero.porClave(empresa, clave);
      return acto === null ? null : { ingresoId: acto.id, sucursalId: acto.sucursalId };
    },
    nombreDeLaSucursal: async (tx, empresa, sucursal) =>
      (await tx.sucursales.obtener(empresa, sucursal))?.nombre ?? null,
  });
}
