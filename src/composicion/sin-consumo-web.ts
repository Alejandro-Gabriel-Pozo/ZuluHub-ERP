import type { ContextoOperativo } from "../contexto/contexto";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { CasosDeUsoDeSalon } from "../modulos/salon/publico";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { leerElPedidoDeCerrarSinConsumo } from "./entradas-de-cuenta-de-mesa";
import { accionDelSalon } from "./errores-de-salon";

/**
 * «Cerrar cuenta sin consumo» desde la ficha de la mesa (DEC-SAL-022). La sucursal la pone el servidor; que la cuenta sea de ella, el permiso, el estado de la cuenta y los platos
 * vistos los decide el caso de uso dentro de su transacción. Sale solo lo necesario para imprimir los avisos a cocina: nada de importes.
 */
export type DependenciasDeSinConsumoWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeSalon, "cerrarSinConsumo">;
  respuesta: DependenciasDeRespuesta;
}>;

export type CierreSinConsumoParaLaPantalla = Readonly<{
  avisos: readonly Readonly<{ avisoId: string; trabajoId: string; sinImpresora: boolean }>[];
  yaExistia: boolean;
}>;

export function cerrarLaCuentaSinConsumo(
  d: DependenciasDeSinConsumoWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<CierreSinConsumoParaLaPantalla>> {
  return accionDelSalon(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCerrarSinConsumo,
    // Sin mirar el mapa: repetido, la cuenta ya anulada no figura y debe devolver `yaExistia`; la sucursal de la cuenta la valida el caso de uso.
    (pedido) =>
      d.casosDeUso().cerrarSinConsumo(contexto, { ...pedido, sucursalDeTrabajo: sucursalId }),
    (s) => ({
      avisos: s.avisos.map((a) => ({
        avisoId: a.avisoId,
        trabajoId: a.trabajoId,
        sinImpresora: a.sinImpresora,
      })),
      yaExistia: s.yaExistia,
    }),
  );
}
