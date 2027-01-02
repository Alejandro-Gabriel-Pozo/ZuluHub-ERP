import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import { ultimoMesAlDarDeBaja } from "../dominio/meses";
import type { Abono } from "../persistencia/repositorio-de-abonos";
import { dejarConstancia, esId, exigirLaSucursal, prepararCaso, type R } from "./comun";
import type { DependenciasDeAbonos } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

export type EntradaDeDarDeBajaAbono = Readonly<{ abonoId: string; versionEsperada: number }>;
export type SalidaDeBaja = Readonly<{ abono: Abono; yaEstaba: boolean }>;

/**
 * Dar de baja un abono (guard `abonos.gestionar`; su sucursal en el alcance): el mes en curso se cobra y desde el siguiente no (uno que todavía no empezó no cobra ninguno). No borra nada.
 * Repetición (`YA_ESTABA`): devuelve lo vigente sin escribir ni auditar, aunque la versión sea vieja. Con un mes posterior ya cobrado, `ABONO_CON_MES_COBRADO` (la base lo impide además, 0441).
 */
export function armarDarDeBajaAbono(dependencias: DependenciasDeAbonos) {
  return async function darDeBajaAbono(
    contexto: ContextoOperativo,
    entrada: EntradaDeDarDeBajaAbono,
  ): Promise<R<SalidaDeBaja>> {
    if (!esId(entrada.abonoId)) return err("IDENTIFICADOR_INVALIDO");
    if (!Number.isSafeInteger(entrada.versionEsperada) || entrada.versionEsperada < 1) {
      return err("VERSION_DESACTUALIZADA");
    }
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeBaja>> => {
        const { empresaId } = contexto;
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          DECLARACIONES.darDeBajaAbono,
        );
        if (!previo.ok) return previo;
        const abono = await tx.abonos.bloquear(empresaId, entrada.abonoId);
        if (abono === null) return err("ABONO_NO_ENCONTRADO");
        const alcance = await exigirLaSucursal(tx, contexto, abono.sucursalId);
        if (!alcance.ok) return alcance;
        if (abono.hastaMes !== null) return ok({ abono, yaEstaba: true });
        if (abono.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");

        const hoy = hoyEnArgentina(contexto.ahora);
        if (!hoy.ok) throw new Error("no se puede saber qué día es en Argentina");
        const hasta = ultimoMesAlDarDeBaja(abono.desdeMes, hoy.valor);
        if (!hasta.ok) return err("MES_INVALIDO");
        const cobrado = await tx.abonos.ultimoMesCobrado(empresaId, abono.id);
        if (cobrado !== null && cobrado > hasta.valor) return err("ABONO_CON_MES_COBRADO");

        const baja = await tx.abonos.darDeBaja(empresaId, abono, {
          hastaMes: hasta.valor,
          persona: previo.valor.persona,
          ahora: contexto.ahora,
        });
        if (baja === null) return err("VERSION_DESACTUALIZADA");
        await dejarConstancia(tx, contexto, previo.valor.persona, "ABONO_DADO_DE_BAJA", baja, {
          hastaMes: null,
        });
        return ok({ abono: baja, yaEstaba: false });
      },
    );
  };
}
