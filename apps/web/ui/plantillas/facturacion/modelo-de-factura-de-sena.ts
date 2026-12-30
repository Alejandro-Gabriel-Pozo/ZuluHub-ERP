import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearAlicuota, formatearImporte } from "../../patrones/formato-fiscal";
import type { ClienteEscrito, ClientePropuestoParaLaPantalla } from "./eleccion-de-emision";
import { nombreDeLaFila } from "./modelo-de-anulacion";
import {
  clienteDeLaRevision,
  puntoDeVentaDeLaRevision,
  type PuntoParaEmitir,
  type VistaDeLaRevision,
} from "./modelo-de-emision";

/** Lo que la pantalla de «facturar la seña» muestra, tal como lo calculó el servidor: acá no se suma ni se multiplica nada. */
export type SenaParaFacturar = Readonly<{
  total: string;
  descripcion: string;
  clientePropuesto?: ClientePropuestoParaLaPantalla | null;
}>;

/** «Revisar»: el único renglón es la seña, por el importe cobrado. */
export function vistaDeLaRevisionDeLaSena(
  d: DiccionarioResuelto,
  datos: Readonly<{
    sena: SenaParaFacturar;
    cliente: ClienteEscrito;
    /** `""` si el emisor no discrimina IVA. */
    alicuota: string;
    puntos: readonly PuntoParaEmitir[];
    puntoElegido: string;
  }>,
): VistaDeLaRevision {
  const { sena, alicuota } = datos;
  const importe = formatearImporte(sena.total);
  return {
    titulo: texto(d, "fiscal.pantalla.emitir_revisa_y_emiti"),
    cliente: clienteDeLaRevision(d, datos.cliente),
    renglones: {
      rotulo: texto(d, "fiscal.pantalla.rotulo_renglones"),
      filas: [
        {
          id: 0,
          descripcion: sena.descripcion,
          cuenta: texto(d, "fiscal.pantalla.renglon_cuenta", { cantidad: "1", precio: importe }),
          iva: alicuota === "" ? null : nombreDeLaFila(d, alicuota, formatearAlicuota(alicuota)),
          importe,
        },
      ],
      rotuloDelTotal: texto(d, "fiscal.pantalla.rotulo_total"),
      total: importe,
    },
    puntoDeVenta: puntoDeVentaDeLaRevision(d, datos.puntos, datos.puntoElegido),
  };
}
