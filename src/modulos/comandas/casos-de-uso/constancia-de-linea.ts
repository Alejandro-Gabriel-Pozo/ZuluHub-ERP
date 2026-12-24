import type { PersonaId } from "../../../primitivas/identificadores/marca";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { TxDeComandas } from "./contrato";

/**
 * La constancia de un cambio en la nota de cocina o en «sale ahora / después» de un plato sin enviar: quién, cuándo y qué plato, en la misma transacción del cambio. De la nota dice SOLO que cambió,
 * sin el texto anterior ni el nuevo: es texto libre (puede nombrar a una persona) y la auditoría no se borra. De la salida dice cuál quedó.
 */
export async function dejarConstanciaDeLinea(
  tx: Pick<TxDeComandas, "auditoria">,
  contexto: ContextoOperativo,
  cambio: Readonly<{ cuentaId: string; lineaId: string; persona: PersonaId | null }> &
    (Readonly<{ que: "NOTA" }> | Readonly<{ que: "SALIDA"; salida: string }>),
): Promise<void> {
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: cambio.persona,
    accion: cambio.que === "NOTA" ? "NOTA_DE_COCINA_CAMBIADA" : "SALIDA_DE_PLATO_CAMBIADA",
    entidad: "linea_cuenta",
    entidadId: cambio.lineaId,
    despues: {
      cuentaId: cambio.cuentaId,
      ...(cambio.que === "SALIDA" ? { salida: cambio.salida } : {}),
    },
  });
}
