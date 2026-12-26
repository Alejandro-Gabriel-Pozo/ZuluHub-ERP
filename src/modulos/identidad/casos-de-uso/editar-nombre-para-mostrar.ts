import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import { elRolTieneAlcanceTotal } from "./alcance-del-invitador";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera, type EmpresaNoOpera } from "../../../contexto/estados";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { nombreParaMostrarDesdeTexto } from "../../../primitivas/texto/nombre-para-mostrar";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEmpresas } from "./comun";
import type { DependenciasDeIdentidad } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

export type EntradaDeEditarNombreParaMostrar = Readonly<{
  personaId: PersonaId;
  /** Lo escrito; vacío borra el nombre. La forma la decide la primitiva. */
  nombre: string;
  /** La versión de la membresía que vio quien edita. */
  versionEsperada: number;
}>;

export type SalidaDeEditarNombreParaMostrar = Readonly<{ cambiado: boolean }>;

type ErrorPropio =
  | "MEMBRESIA_NO_ENCONTRADA"
  | "MEMBRESIA_INACTIVA"
  | "NOMBRE_PARA_MOSTRAR_INVALIDO"
  | "NOMBRE_PARA_MOSTRAR_DESACTUALIZADO";

type ErrorDeNegocio = ErrorPropio | ErrorDeAlcance | MotivoDeRechazo | EmpresaNoOpera;

export type ErrorAlEditarNombreParaMostrar = ErrorDeNegocio | ErrorDePersistencia;

/**
 * Cambiar el nombre para mostrar de un miembro ACTIVO de la empresa (también el gerente). Contexto OPERATIVO con persona. En una transacción serializable: el guard
 * (`usuarios.editar_nombre`, de fábrica gerente y administrador; nadie edita ni el propio sin él), la empresa opera, el miembro es de ESTA empresa y está activo, y el mismo alcance por sucursal
 * que desactivar (H2): con alcance parcial no se toca a quien tiene alcance total ni a quien trabaja fuera de las sucursales propias.
 *
 * Pedir lo que ya hay es `cambiado: false`, sin escribir (también con la versión vieja: el doble toque no falla). Con otro valor, una versión que ya no es la de la membresía es
 * `NOMBRE_PARA_MOSTRAR_DESACTUALIZADO`. El historial (quién, cuándo, antes y después) lo deja la base en la misma transacción (disparador de 0291): acá no se audita de nuevo.
 */
export function crearEditarNombreParaMostrar({ transacciones, reglas }: DependenciasDeIdentidad) {
  return async function editarNombreParaMostrar(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarNombreParaMostrar,
  ): Promise<Resultado<SalidaDeEditarNombreParaMostrar, ErrorAlEditarNombreParaMostrar>> {
    const { empresaId } = contexto;
    return transacciones.ejecutar(
      { contexto },
      async (tx): Promise<Resultado<SalidaDeEditarNombreParaMostrar, ErrorDeNegocio>> => {
        const permiso = await exigirAccion(
          reglas,
          DECLARACIONES.editarNombreParaMostrar.accion,
          () => tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        const { estados } = await cargarEmpresas(tx, [empresaId]);
        const opera = comprobarQueOpera(empresaId, estados);
        if (!opera.ok) return opera;

        const miembro = await tx.membresias.obtener(empresaId, entrada.personaId);
        if (miembro === null) return err("MEMBRESIA_NO_ENCONTRADA");
        if (!miembro.activo) return err("MEMBRESIA_INACTIVA");

        const alcance = await tx.autorizacion.sucursalesDelActor(contexto, {
          incluirDesactivadas: true,
        });
        if (alcance !== "TODAS") {
          if (elRolTieneAlcanceTotal(miembro.rol)) return err("SUCURSAL_FUERA_DE_ALCANCE");
          const asignaciones = await tx.asignaciones.deLaPersona(empresaId, miembro.personaId);
          for (const asignacion of asignaciones.filter((a) => a.activa)) {
            const dentro = exigirSucursal(alcance, asignacion.sucursalId);
            if (!dentro.ok) return dentro;
          }
        }

        const nombre = nombreParaMostrarDesdeTexto(entrada.nombre);
        if (!nombre.ok) return err("NOMBRE_PARA_MOSTRAR_INVALIDO");
        const [guardado] = await tx.membresias.nombresParaMostrar(empresaId, [miembro.personaId]);
        if ((guardado?.nombre ?? null) === nombre.valor) return ok({ cambiado: false });
        const escrito = await tx.membresias.cambiarNombreParaMostrar(
          empresaId,
          miembro.personaId,
          entrada.versionEsperada,
          nombre.valor,
        );
        return escrito ? ok({ cambiado: true }) : err("NOMBRE_PARA_MOSTRAR_DESACTUALIZADO");
      },
    );
  };
}
