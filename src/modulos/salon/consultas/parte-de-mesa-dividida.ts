import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import { cuentaPorId, esUuid } from "../../ventas/publico";
import type { DependenciasDeConsultasDeSalon } from "./contrato";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";
import type { ErrorDeConsultaDeSalon } from "./previo";

type R = Resultado<boolean, ErrorDeConsultaDeSalon>;

/**
 * `esParteDeMesaDividida` (dueño, 26/12/2026; DEC-VEN-155): ¿esa cuenta es una de las partes de una mesa dividida? La pregunta quien va a anular su ticket, para avisar antes. Guard `ventas.ver` (el de la ficha
 * del ticket) y no la perilla `salon`: sin salón no hay partes y la respuesta es «no», sin romper la ficha. Una cuenta de una sucursal ajena es «no». Solo lee.
 */
export function crearConsultaDeParteDeMesaDividida(dependencias: DependenciasDeConsultasDeSalon) {
  return {
    esParteDeMesaDividida: async (
      contexto: ContextoOperativo,
      entrada: Readonly<{ cuentaId: string }>,
    ): Promise<R> => {
      if (!esUuid(entrada.cuentaId)) return err("IDENTIFICADOR_INVALIDO");
      return dependencias.transacciones.ejecutar<boolean, ErrorDeConsultaDeSalon>(
        { contexto, aislamiento: "read committed", soloLectura: true },
        async (tx) => {
          const permiso = await exigirAccion(
            dependencias.reglas,
            DECLARACIONES_DE_CONSULTAS.esParteDeMesaDividida.accion,
            () => tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const opera = comprobarQueOpera(
            contexto.empresaId,
            await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
          );
          if (!opera.ok) return opera;
          const cuenta = await cuentaPorId(tx, contexto.empresaId, entrada.cuentaId);
          if (cuenta === null) return ok(false);
          const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
          if (alcance !== "TODAS" && !alcance.includes(cuenta.sucursalId)) return ok(false);
          const parte = await tx.unionesYDivisiones.divisionPorHija(contexto.empresaId, cuenta.id);
          return ok(parte !== null);
        },
      );
    },
  };
}
