import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { DeclaracionDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import {
  exigirPerilla,
  valorDePerilla,
  type ErrorDePerilla,
} from "../../../capacidades/planes/derechos";
import {
  CLAVES_DE_INTERRUPTOR,
  EN_CONSTRUCCION,
  esInterruptorDelNegocio,
  INTERRUPTORES_DEL_NEGOCIO,
  OCULTAS_SIN_PLAN,
  type ClaveDeInterruptor,
} from "../../../capacidades/planes/interruptores-del-negocio";
import type { ClavePerilla } from "../../../capacidades/planes/perillas";
import { estaEncendida } from "../../../capacidades/planes/valores";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera, type EmpresaNoOpera } from "../../../contexto/estados";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { Auditoria } from "../../../puertos/auditoria";
import type { CargaDeAutorizacion } from "../../../puertos/autorizacion";
import type { LecturaDeDerechosDeUso } from "../../../puertos/derechos-de-uso";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../casos-de-uso/comun";
import type { LecturaDeEstados } from "../casos-de-uso/contrato";
import { PERMISOS_DE_LAS_FUNCIONES } from "../casos-de-uso/permisos-de-las-funciones";
import { traducirErrores } from "../casos-de-uso/traducir";
import type { RepositorioDeInterruptores } from "../persistencia/repositorio-de-interruptores";

/** La configuración que decide el negocio: lo que puede encender y apagar, dentro de lo que su plan incluye (DEC-RES-137). */
export const DECLARACIONES_DE_CONFIGURACION = {
  cambiarInterruptor: {
    // La que se declara; cada función de la lista exige la suya (`INTERRUPTORES_DEL_NEGOCIO`).
    accion: "reservas.configurar_cobro_de_senas",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/reservas-interruptor-casos.ts",
        it: "repetir lo que ya está no escribe, y dos cambios a la vez dejan una sola fila",
      },
    },
  },
  // Cada función se muestra solo a quien tiene SU acción.
  interruptoresDeLaEmpresa: { accion: "permisos.ver_propios" },
} as const satisfies Record<string, DeclaracionDeCaso | { accion: string; repeticion: unknown }>;

export type TxDeConfiguracion = LecturaDeEstados &
  Readonly<{
    autorizacion: CargaDeAutorizacion;
    auditoria: Auditoria;
    /** Lo que el plan incluye: el tope de lo que el negocio puede encender. */
    derechos: Pick<LecturaDeDerechosDeUso, "deLaEmpresa">;
    interruptoresDeEmpresa: RepositorioDeInterruptores;
  }>;

export type DependenciasDeConfiguracion = Readonly<{
  transacciones: Transacciones<TxDeConfiguracion>;
  reglas: ReglasDeEmpresa;
}>;

export type EntradaDeCambiarInterruptor = Readonly<{
  clave: string;
  encendido: boolean;
  /** El número del último cambio que veía la pantalla (0 si nunca se tocó). */
  numeroVisto: number;
}>;

export type SalidaDeCambiarInterruptor = Readonly<{ numero: number; yaEstaba: boolean }>;

export type InterruptorParaConfigurar = Readonly<{
  clave: ClaveDeInterruptor;
  /** Si el plan la incluye: sin eso no se puede encender. */
  incluida: boolean;
  encendida: boolean;
  /** El número del último cambio (0 si nunca se tocó): viaja al cambiarla. */
  numero: number;
}>;

type Fallo =
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDePerilla<ClavePerilla>
  | "INTERRUPTOR_DESCONOCIDO"
  | "VERSION_DESACTUALIZADA";

/**
 * Encender o apagar una función (guard: la acción de ESA función). Encender exige que el plan la incluya; apagar, no. Repetir lo que ya está es `yaEstaba` y no escribe ni audita. Si cambió desde que la
 * pantalla la leyó, `VERSION_DESACTUALIZADA`. Concurrencia: dos cambios a la vez chocan en el número correlativo (índice único): entra uno y el otro relee. La fila y la constancia van juntas.
 */
function armarCambiarInterruptor({ transacciones, reglas }: DependenciasDeConfiguracion) {
  return async function cambiarInterruptor(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarInterruptor,
  ): Promise<Resultado<SalidaDeCambiarInterruptor, Fallo | ErrorDePersistencia>> {
    const clave = entrada.clave;
    if (!esInterruptorDelNegocio(clave) || EN_CONSTRUCCION.has(clave)) {
      return err("INTERRUPTOR_DESCONOCIDO");
    }
    const correr = () =>
      transacciones.ejecutar(
        { contexto },
        async (tx): Promise<Resultado<SalidaDeCambiarInterruptor, Fallo>> => {
          const permiso = await exigirAccion(reglas, PERMISOS_DE_LAS_FUNCIONES[clave].accion, () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!permiso.ok) return permiso;
          const { empresaId, personaId } = contexto;
          const opera = comprobarQueOpera(empresaId, await cargarEstadosDeLaEmpresa(tx, empresaId));
          if (!opera.ok) return opera;
          if (personaId === null) return err("SIN_PERMISO");
          const ultimo = await tx.interruptoresDeEmpresa.ultimo(empresaId, clave);
          const numero = ultimo?.numero ?? 0;
          if (
            (ultimo?.encendido ?? INTERRUPTORES_DEL_NEGOCIO[clave].porDefecto) === entrada.encendido
          ) {
            return ok({ numero, yaEstaba: true });
          }
          if (numero !== entrada.numeroVisto) return err("VERSION_DESACTUALIZADA");
          const { perilla } = INTERRUPTORES_DEL_NEGOCIO[clave];
          if (entrada.encendido && perilla !== null) {
            const derechos = await tx.derechos.deLaEmpresa(contexto);
            const incluida = exigirPerilla(derechos, perilla, { empresaId });
            if (!incluida.ok) return incluida;
          }
          await tx.interruptoresDeEmpresa.insertar(empresaId, {
            clave,
            numero: numero + 1,
            encendido: entrada.encendido,
            cambiadoPor: personaId,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: personaId,
            accion: entrada.encendido ? "FUNCION_ENCENDIDA" : "FUNCION_APAGADA",
            entidad: "empresa",
            entidadId: empresaId,
            antes: { funcion: clave, encendido: !entrada.encendido },
            despues: { funcion: clave, encendido: entrada.encendido },
          });
          return ok({ numero: numero + 1, yaEstaba: false });
        },
      );
    let hecho = await correr();
    // Perdió la carrera: al releer es «ya estaba» o «cambió».
    if (!hecho.ok && typeof hecho.error === "object" && "restriccion" in hecho.error) {
      if (hecho.error.restriccion === "interruptor_de_empresa_numero_uk") hecho = await correr();
    }
    return traducirErrores(hecho, []);
  };
}

export function crearConfiguracionDeLaEmpresa(d: DependenciasDeConfiguracion) {
  const leer = <S>(
    contexto: ContextoOperativo,
    trabajo: (tx: TxDeConfiguracion) => Promise<Resultado<S, MotivoDeRechazo>>,
  ) => d.transacciones.ejecutar({ contexto, soloLectura: true }, trabajo);
  return {
    cambiarInterruptor: armarCambiarInterruptor(d),

    /** Las funciones que ESTA persona puede configurar, con cómo están. Solo lee. */
    interruptoresDeLaEmpresa: (contexto: ContextoOperativo) =>
      leer<readonly InterruptorParaConfigurar[]>(contexto, async (tx) => {
        const actor = await tx.autorizacion.delActor(contexto);
        const delActor = () => Promise.resolve(actor);
        const permiso = await exigirAccion(
          d.reglas,
          DECLARACIONES_DE_CONFIGURACION.interruptoresDeLaEmpresa.accion,
          delActor,
        );
        if (!permiso.ok) return permiso;
        const derechos = await tx.derechos.deLaEmpresa(contexto);
        const lista: InterruptorParaConfigurar[] = [];
        for (const clave of CLAVES_DE_INTERRUPTOR) {
          if (EN_CONSTRUCCION.has(clave)) continue;
          const puede = await exigirAccion(
            d.reglas,
            PERMISOS_DE_LAS_FUNCIONES[clave].accion,
            delActor,
          );
          if (!puede.ok) continue;
          const ultimo = await tx.interruptoresDeEmpresa.ultimo(contexto.empresaId, clave);
          const { perilla } = INTERRUPTORES_DEL_NEGOCIO[clave];
          const incluida = perilla === null || estaEncendida(valorDePerilla(derechos, perilla));
          const encendida = ultimo?.encendido ?? INTERRUPTORES_DEL_NEGOCIO[clave].porDefecto;
          // Sin plan y apagada ni se muestra; encendida se muestra igual, para poder apagarla.
          if (OCULTAS_SIN_PLAN[clave] !== undefined && !incluida && !encendida) continue;
          lista.push({
            clave,
            incluida,
            encendida,
            numero: ultimo?.numero ?? 0,
          });
        }
        return ok(lista);
      }),
  };
}
