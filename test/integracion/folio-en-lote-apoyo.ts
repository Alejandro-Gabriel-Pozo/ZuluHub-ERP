import type { TxDeApp } from "../../src/composicion/conexiones";
import { estadoDelFolioEnTx, faltaCobrarDeReservas } from "../../src/composicion/estado-del-folio";
import { txConElFolioPrecargado } from "../../src/composicion/precarga-del-folio";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import type { Transacciones } from "../../src/puertos/transacciones";
import { valorDe } from "./ventas-apoyo";

/** El folio de cada estadía leído de las dos maneras dentro de la MISMA foto de la base: de a una y con la tanda precargada. Un atajo que conteste distinto es plata. */
export async function folioDeLasDosManeras(
  transacciones: Transacciones<TxDeApp>,
  contexto: ContextoOperativo,
  sucursalId: string,
  estadiaIds: readonly string[],
) {
  return valorDe(
    await transacciones.ejecutar(
      { contexto, aislamiento: "serializable", soloLectura: true },
      async (tx) => {
        const leer = async (con: TxDeApp) => {
          const estados = [];
          for (const estadiaId of estadiaIds) {
            estados.push(
              await estadoDelFolioEnTx(
                con,
                contexto,
                { estadiaId, sucursalId },
                faltaCobrarDeReservas,
              ),
            );
          }
          return estados;
        };
        const deAUna = await leer(tx);
        const enLote = await leer(await txConElFolioPrecargado(tx, contexto.empresaId, estadiaIds));
        return { ok: true as const, valor: { deAUna, enLote } };
      },
    ),
  );
}
