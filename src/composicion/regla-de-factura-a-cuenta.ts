import { REGLAS_DE_EMPRESA } from "../capacidades/permisos/empresa";
import {
  exigirQuePuedaCargarse,
  type TxDeFacturaACuenta,
} from "../modulos/cuenta_corriente/publico";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ReglaDeFacturaACuenta } from "../modulos/fiscal/publico";
import { err, ok } from "../primitivas/resultado/resultado";
import type { DeudaDeLasVentasVinculadas } from "../modulos/venta_sin_emision/publico";
import {
  armarDeudaDeLasVentasVinculadas,
  type PiezasDeLaDeudaVinculada,
} from "./deuda-de-las-ventas-vinculadas";
import { corteDeLaCarga } from "./corte-de-la-carga";
import { sumarCuentaDelComprobante, type ConCuenta } from "./cuenta-del-comprobante-cargado";

/** Lo que la regla usa de la transacción, y nada más. */
type TxDeLaRegla = TxDeFacturaACuenta &
  Readonly<{
    derechos: {
      deLaEmpresa(contexto: ContextoOperativo): Promise<Parameters<typeof corteDeLaCarga>[0]>;
    };
  }>;

/** Lo que se le suma a la transacción de la aplicación a partir de sus propias piezas: el cargo de los comprobantes cargados y la regla de «factura a cuenta». */
export type ConPiezasDerivadas = ConCuenta &
  Readonly<{
    facturaACuenta: ReglaDeFacturaACuenta;
    deudaDeLasVentas: DeudaDeLasVentasVinculadas;
  }>;

export function sumarPiezasDerivadas<
  P extends Parameters<typeof sumarCuentaDelComprobante>[0] & PiezasDeLaDeudaVinculada,
>(piezas: P): P & ConPiezasDerivadas {
  const tx: P & ConPiezasDerivadas = {
    ...sumarCuentaDelComprobante(piezas),
    deudaDeLasVentas: armarDeudaDeLasVentasVinculadas(piezas),
    facturaACuenta: armarReglaDeFacturaACuenta(() => tx as unknown as TxDeLaRegla),
  };
  return tx;
}

/**
 * La regla de «factura a cuenta» que fiscal llama al emitir (0209): exige lo MISMO que la carga a la cuenta (`exigirQuePuedaCargarse`). Solo si la empresa usa la carga (perilla y corte, como el barrido y la
 * pantalla) y tiene el módulo: sin eso «Cuenta Corriente» es solo la condición de venta y no se frena nada.
 */
export function armarReglaDeFacturaACuenta(leer: () => TxDeLaRegla): ReglaDeFacturaACuenta {
  return {
    async exigir(contexto, { clienteId, sucursalId }) {
      const tx = leer();
      const corte = corteDeLaCarga(await tx.derechos.deLaEmpresa(contexto));
      if (corte === null || corte > contexto.ahora) return ok(null);
      // Sin cliente no hay a quién cargarle: se prueba con un id que no es de nadie, así el módulo y el permiso se miran igual.
      const puede = await exigirQuePuedaCargarse(tx, contexto, REGLAS_DE_EMPRESA, {
        clienteId: clienteId ?? "00000000-0000-0000-0000-000000000000",
        sucursalId,
      });
      if (puede.ok) return ok(null);
      switch (puede.error) {
        case "MODULO_EN_DESARROLLO":
        case "MODULO_NO_ACTIVO":
          return ok(null);
        case "SIN_PERMISO":
          return err("CUENTA_CORRIENTE_SIN_PERMISO");
        case "CLIENTE_SIN_CUENTA_HABILITADA":
          return err(
            clienteId === null ? "CUENTA_CORRIENTE_SIN_CLIENTE" : "CUENTA_CORRIENTE_SIN_CUENTA",
          );
        case "CUENTA_SUSPENDIDA":
          return err("CUENTA_CORRIENTE_SUSPENDIDA");
        case "SUCURSAL_FUERA_DE_ALCANCE":
          return err("SUCURSAL_FUERA_DE_ALCANCE");
        default:
          throw new Error(`motivo no previsto al emitir a cuenta: ${JSON.stringify(puede.error)}`);
      }
    },
  };
}
