import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { LoContadoAlSalir } from "./cancelar-cierre";
import { cargarSesion, prepararCaso, REINTENTOS_EN_LA_SESION_DE_CAJA } from "./comun";
import type { DependenciasDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

export type EntradaDeAnotarConteo = Readonly<{ sesionId: string; contado: LoContadoAlSalir }>;

export type ErrorAlAnotarConteo =
  "SESION_NO_ENCONTRADA" | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance | ErrorDePersistencia;

/**
 * Deja en la auditoría lo que se lleva contado MIENTRAS se cuenta, porque recargar o cerrar la pestaña no garantizan un último envío (DEC-CAJ-176). No mueve nada ni cambia la sesión. Una constancia
 * por intento de cierre y contenido (el intento es el momento en que se inició): repetirlo o volver al mismo número no suma filas. Con la sesión que ya no está en cierre no escribe.
 */
export function armarAnotarConteo({ transacciones, reglas }: DependenciasDeCaja) {
  return async function anotarConteo(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnotarConteo,
  ): Promise<Resultado<null, ErrorAlAnotarConteo>> {
    return transacciones.ejecutar(
      { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
      async (tx): Promise<Resultado<null, Exclude<ErrorAlAnotarConteo, ErrorDePersistencia>>> => {
        const previo = await prepararCaso(tx, contexto, reglas, DECLARACIONES.anotarConteo.accion);
        if (!previo.ok) return previo;
        const sesion = await cargarSesion(tx, contexto, entrada.sesionId);
        if (!sesion.ok) return sesion;
        const { estado, cierreIniciadoEn, id } = sesion.valor;
        if (estado !== "EN_CIERRE" || cierreIniciadoEn === null) return ok(null);
        await tx.constancias.registrarSiNoConsta({
          empresaId: contexto.empresaId,
          actorPersonaId: previo.valor.persona,
          accion: "SESION_CAJA_CONTEO_ANOTADO",
          entidad: "sesion_caja",
          entidadId: id,
          despues: { cierre: cierreIniciadoEn.toISOString(), contado: entrada.contado },
        });
        return ok(null);
      },
    );
  };
}
