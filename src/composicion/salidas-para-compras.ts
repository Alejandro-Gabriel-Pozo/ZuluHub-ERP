import { cajaParaCompras } from "../modulos/caja/publico";
import type { TxDeCaja } from "../modulos/caja/publico";
import type {
  SalidasParaCompras,
  TxDeCompras,
  TxDeConsultasDeCompras,
} from "../modulos/compras/publico";
import { importeATexto, importeDesdeTexto } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { sucursalId } from "../primitivas/identificadores/marca";
import type { FechaCivil } from "../primitivas/tiempo/fecha-civil";

/**
 * Las salidas de Caja para marcar contra un gasto (Compras GS-MARCA, «Esa salida ya tiene factura»): compras declara el puerto `SalidasParaCompras` y esta composición lo implementa con la lectura que expone el
 * `publico.ts` de caja (compras no importa caja, caja no importa compras). La transacción de compras es, en la aplicación, la compuesta (`TxDeApp`), que trae el repositorio de los actos de dinero sobre la MISMA
 * conexión: si por un defecto de armado no lo trae, se aborta antes de leer (nunca se marca contra nada). Son lecturas: no autorizan (el permiso es el de la acción de compras) y la empresa sale del contexto.
 */
function comoTxParaLeerSalidas(
  tx: TxDeCompras | TxDeConsultasDeCompras,
): Pick<TxDeCaja, "movimientosDeDinero"> {
  if (!Object.hasOwn(tx, "movimientosDeDinero")) {
    throw new Error("la transacción de compras no trae la pieza de caja «movimientosDeDinero»");
  }
  return tx as unknown as Pick<TxDeCaja, "movimientosDeDinero">;
}

type SalidaDeCaja = NonNullable<Awaited<ReturnType<typeof cajaParaCompras.salidaConRubro>>>;

const aSalidaParaMarcar = (s: SalidaDeCaja) => ({
  id: s.id,
  sucursalId: s.sucursalId,
  importe: importeATexto(s.importe),
  fechaNegocio: s.fechaNegocio,
  categoria: s.categoria,
  rubroId: s.rubroId,
  motivo: s.motivo,
  anulada: s.anulada,
});

export function crearSalidasParaCompras(): SalidasParaCompras {
  return {
    async candidatas(tx, contexto, entrada) {
      const salidas = await cajaParaCompras.salidasConRubroParaMarcar(
        comoTxParaLeerSalidas(tx),
        contexto,
        {
          importe: importeDesdeTexto(ARS, entrada.importe),
          sucursales: entrada.sucursalIds.map(sucursalId),
          fecha: entrada.fecha as FechaCivil,
          dias: entrada.dias,
          limite: entrada.limite,
        },
      );
      return salidas.map(aSalidaParaMarcar);
    },
    async obtener(tx, contexto, entrada) {
      const salida = await cajaParaCompras.salidaConRubro(
        comoTxParaLeerSalidas(tx),
        contexto,
        entrada,
      );
      return salida === null ? null : aSalidaParaMarcar(salida);
    },
  };
}
