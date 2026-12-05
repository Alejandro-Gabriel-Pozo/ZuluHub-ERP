import { cajaParaCompras } from "../modulos/caja/publico";
import type { TxDeCaja } from "../modulos/caja/publico";
import type { SalidasDelInformeDeGasto } from "../modulos/compras/publico";
import { importeATexto } from "../primitivas/dinero/importe";

/**
 * Las salidas de Caja que lee el informe «Gasto por rubro y sucursal» (Compras GS-4): compras declara el puerto `SalidasDelInformeDeGasto` y esta composición lo implementa con la lectura que expone el `publico.ts` de caja
 * (compras no importa caja). La transacción de la consulta es, en la aplicación, la compuesta (`TxDeApp`), que trae el repositorio de los actos de dinero sobre la MISMA conexión y el MISMO snapshot: si por un defecto de armado
 * no lo trae, se aborta antes de leer (nunca un informe sin la columna de Caja). Es una lectura: no autoriza (el permiso es el de la consulta de compras) y la empresa sale del contexto.
 */
export function crearSalidasDelInformeDeGasto(): SalidasDelInformeDeGasto {
  return {
    async delPeriodo(tx, contexto, entrada) {
      if (!Object.hasOwn(tx, "movimientosDeDinero")) {
        throw new Error("la transacción de compras no trae la pieza de caja «movimientosDeDinero»");
      }
      const salidas = await cajaParaCompras.salidasDeGastoDelPeriodo(
        tx as unknown as Pick<TxDeCaja, "movimientosDeDinero">,
        contexto,
        entrada,
      );
      return salidas.map((s) => ({
        id: s.id,
        rubroId: s.rubroId,
        sucursalId: s.sucursalId,
        importe: importeATexto(s.importe),
        fechaNegocio: s.fechaNegocio,
      }));
    },
  };
}
