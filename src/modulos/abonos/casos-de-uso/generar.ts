import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto } from "../../../primitivas/dinero/importe";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { mesCalendarioDesdeTexto } from "../../../primitivas/tiempo/mes-calendario";
import { importeDeLaCuota } from "../dominio/importe-de-la-cuota";
import { esMesDeAbono } from "../dominio/meses";
import { esId, exigirLaSucursal, prepararCaso, type R } from "./comun";
import type { DependenciasDeAbonos } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

export type EntradaDeGenerarCuotas = Readonly<{
  sucursalId: string;
  /** `AAAA-MM`. */
  mes: string;
}>;
export type SalidaDeGenerarCuotas = Readonly<{
  generadas: number;
  yaEstaban: number;
  /** Los abonos cuyo plan no tiene hoy un precio que sirva: no se generó su cuota (se vuelve a pedir después de cargarlo). */
  sinPrecio: readonly string[];
}>;

/**
 * Generar las cuotas de un mes en una sucursal (guard `abonos.gestionar`; la sucursal en el alcance), en UNA transacción: una cuota por cada abono que cobra ese mes, al precio vigente del plan en
 * ese momento (DEC-RES-195: queda congelado). Un plan sin precio no frena a los demás: se informa en `sinPrecio`. Repetición (`YA_ESTABA`): las que ya existen no se tocan ni se auditan.
 * Concurrencia: dos pedidos a la vez dejan una sola cuota por abono (el único de 0441); una baja a la vez la ordena el bloqueo del abono.
 */
export function armarGenerarCuotasDelMes(dependencias: DependenciasDeAbonos) {
  return async function generarCuotasDelMes(
    contexto: ContextoOperativo,
    entrada: EntradaDeGenerarCuotas,
  ): Promise<R<SalidaDeGenerarCuotas>> {
    if (!esId(entrada.sucursalId)) return err("IDENTIFICADOR_INVALIDO");
    const mes = mesCalendarioDesdeTexto(entrada.mes);
    if (!mes.ok || !esMesDeAbono(mes.valor)) return err("MES_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeGenerarCuotas>> => {
        const { empresaId } = contexto;
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          DECLARACIONES.generarCuotasDelMes,
        );
        if (!previo.ok) return previo;
        const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
        if (!alcance.ok) return alcance;

        let generadas = 0;
        let yaEstaban = 0;
        const sinPrecio: string[] = [];
        for (const abono of await tx.abonos.queCobran(empresaId, entrada.sucursalId, mes.valor)) {
          if (abono.generada) {
            yaEstaban += 1;
            continue;
          }
          const vigente = await tx.precios.vigente(
            empresaId,
            abono.productoId,
            null,
            entrada.sucursalId,
            contexto.ahora,
          );
          const importe = importeDeLaCuota(vigente?.precio ?? null);
          if (importe === null) {
            sinPrecio.push(abono.abonoId);
            continue;
          }
          const cuotaId = await tx.abonos.insertarCuota(empresaId, {
            sucursalId: entrada.sucursalId,
            abonoId: abono.abonoId,
            mes: mes.valor,
            importe: importeATexto(importe),
            persona: previo.valor.persona,
            ahora: contexto.ahora,
          });
          if (cuotaId === null) {
            yaEstaban += 1;
            continue;
          }
          generadas += 1;
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: previo.valor.persona,
            accion: "CUOTA_GENERADA",
            entidad: "cuota_de_abono",
            entidadId: cuotaId,
            antes: null,
            despues: {
              abonoId: abono.abonoId,
              mes: mes.valor,
              importe: importeATexto(importe),
              moneda: importe.moneda,
            },
          });
        }
        return ok({ generadas, yaEstaban, sinPrecio });
      },
    );
  };
}
