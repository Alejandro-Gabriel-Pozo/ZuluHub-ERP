import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  decidirArqueo,
  hayDiferenciaDeArqueo,
  type ConteoDeEfectivo,
  type ErrorDeArqueo,
  type TotalDeclarado,
} from "../dominio/arqueo";
import { ACCION_DE_CONTEO_DECLARADO, conteoComparable } from "../dominio/conteo-ciego";
import { exigirClave, type ErrorDeClave } from "../dominio/idempotencia-de-operacion";
import {
  conteoCiegoEncendido,
  declaradosDelCierre,
} from "../persistencia/lectura-del-conteo-ciego";
import { lineaDeSalida, type LineaDeArqueoDeSalida } from "./cerrar-sesion";
import {
  cargarSesionBloqueada,
  dejarConstancia,
  prepararCaso,
  REINTENTOS_EN_LA_SESION_DE_CAJA,
} from "./comun";
import type { DependenciasDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

export type EntradaDeDeclararConteo = Readonly<{
  sesionId: string;
  /** La clave del intento: la genera la pantalla por cada toque de «Confirmar conteo»; repetirlo no suma otro conteo. */
  intento: string;
  /** Cuántos conteos de este cierre había cuando la pantalla se armó: si ya hay otros, los datos cambiaron. */
  declaracionesVistas: number;
  conteo: ConteoDeEfectivo | null;
  otros: readonly TotalDeclarado[];
}>;

export type SalidaDeDeclararConteo = Readonly<{
  /** El arqueo con lo esperado y la diferencia: recién ahora se muestran. */
  arqueo: readonly LineaDeArqueoDeSalida[];
  declaraciones: number;
  /** `true`: ese intento ya estaba anotado; no se escribió nada. */
  yaEstabaDeclarado: boolean;
}>;

type ErrorPropio =
  | "SESION_NO_ENCONTRADA"
  | "SESION_CERRADA"
  | "CONTEO_CAMBIO"
  | "CONFORME_NO_ADMITIDO_EN_EFECTIVO"
  | ErrorDeClave
  | ErrorDeArqueo;

export type ErrorAlDeclararConteo =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance | ErrorDePersistencia;

/**
 * Confirmar lo contado en el conteo ciego (DEC-AUD-015, DEC-AUD-017): anota el conteo y devuelve recién entonces lo esperado. No cierra ni mueve plata. La sesión queda bloqueada (`FOR UPDATE`) hasta
 * anotar: dos personas que confirman a la vez se turnan, la primera queda como primer conteo y la otra recibe `CONTEO_CAMBIO`. Cada conteo es una fila de auditoría que no se borra.
 */
export function armarDeclararConteo({ transacciones, reglas }: DependenciasDeCaja) {
  return async function declararConteo(
    contexto: ContextoOperativo,
    entrada: EntradaDeDeclararConteo,
  ): Promise<Resultado<SalidaDeDeclararConteo, ErrorAlDeclararConteo>> {
    const { empresaId, ahora } = contexto;
    return transacciones.ejecutar(
      { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
      async (
        tx,
      ): Promise<
        Resultado<SalidaDeDeclararConteo, Exclude<ErrorAlDeclararConteo, ErrorDePersistencia>>
      > => {
        const previo = await prepararCaso(
          tx,
          contexto,
          reglas,
          DECLARACIONES.declararConteo.accion,
        );
        if (!previo.ok) return previo;
        const clave = exigirClave(entrada.intento);
        if (!clave.ok) return clave;
        const sesion = await cargarSesionBloqueada(tx, contexto, entrada.sesionId);
        if (!sesion.ok) return sesion;
        const { id, estado, abiertaPor, cierreIniciadoEn } = sesion.valor;
        if (abiertaPor !== previo.valor.persona) {
          const deOtros = await exigirAccion(reglas, "sesiones_caja.cerrar_de_otros", () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!deOtros.ok) return deOtros;
        }
        if (estado === "CERRADA") return err("SESION_CERRADA");
        // Sin cierre en curso o con el conteo ciego ya apagado, la pantalla quedó vieja.
        if (estado !== "EN_CIERRE" || cierreIniciadoEn === null) return err("CONTEO_CAMBIO");
        if (!(await conteoCiegoEncendido(tx, empresaId))) return err("CONTEO_CAMBIO");

        const efectivo = await tx.mediosDePago.obtenerEfectivo(empresaId);
        if (efectivo === null) throw new Error("invariante rota: una sesión sin medio efectivo");
        const decision = decidirArqueo({
          efectivoId: efectivo.id,
          movimientos: await tx.movimientos.paraSumar(empresaId, id),
          conteo: entrada.conteo,
          otros: entrada.otros,
          // Aceptar «lo registrado» sin verlo no es contar.
          conformeGeneral: false,
          observacion: null,
          cierraPor: previo.valor.persona,
          cierraEn: ahora,
        });
        if (!decision.ok) return decision;
        const arqueo = decision.valor.lineas.map(lineaDeSalida);
        const contado = conteoComparable(decision.valor);

        const previas = await declaradosDelCierre(tx, empresaId, sesion.valor);
        const repetido = previas.find((d) => d.intento === JSON.stringify(clave.valor));
        if (repetido !== undefined) {
          return repetido.contado === JSON.stringify(contado)
            ? ok({ arqueo, declaraciones: previas.length, yaEstabaDeclarado: true })
            : err("CONTEO_CAMBIO");
        }
        if (previas.length !== entrada.declaracionesVistas) return err("CONTEO_CAMBIO");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: ACCION_DE_CONTEO_DECLARADO,
          entidad: "sesion_caja",
          entidadId: id,
          despues: {
            cierre: cierreIniciadoEn.toISOString(),
            intento: clave.valor,
            contado,
            conDiferencia: hayDiferenciaDeArqueo(decision.valor.lineas),
          },
        });
        return ok({ arqueo, declaraciones: previas.length + 1, yaEstabaDeclarado: false });
      },
    );
  };
}
