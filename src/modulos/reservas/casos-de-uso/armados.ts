import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { nombreDeArmadoDesdeTexto } from "../../../primitivas/texto/nombre-de-armado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { PLAZAS_DE_UN_ARMADO } from "../dominio/armados";
import type { Armado } from "../persistencia/repositorio-de-armados";
import { dejarConstancia, ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type SalidaDeCambioDeArmado = Readonly<{ armado: Armado; yaEstaba: boolean }>;

/** El armado tomado `FOR UPDATE`. */
export async function armadoBloqueado(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  armadoId: string,
): Promise<R<Armado>> {
  const armado = await tx.armados.bloquearArmado(contexto.empresaId, armadoId);
  return armado === null ? err("ARMADO_NO_ENCONTRADO") : ok(armado);
}

export type EntradaDeCrearArmado = Readonly<{
  /** Lo genera la pantalla por intento: es el id del armado y la clave de idempotencia del alta. */
  id: string;
  nombre: string;
  /** Las plazas no cambian nunca: cambiarlas es crear otro armado. */
  plazas: number;
}>;
export type SalidaDeCrearArmado = Readonly<{ armado: Armado; yaExistia: boolean }>;

/**
 * Crear un armado del catálogo de la empresa (guard `armados.crear`): nombre (único sin distinguir mayúsculas) y plazas (de 1 a 99; no cambian nunca). Repetición
 * (`CLAVE_DE_IDEMPOTENCIA`, el id que manda la pantalla): el MISMO pedido otra vez devuelve el armado ya creado (`yaExistia`) sin escribir ni auditar; el mismo id con otro contenido es
 * `CLAVE_REUTILIZADA`. Concurrencia: dos altas a la vez con el mismo nombre dejan UN armado (`INSERT ... ON CONFLICT DO NOTHING` sobre las únicas de la base); la otra recibe `ARMADO_YA_EXISTE`.
 */
export function armarCrearArmado(dependencias: DependenciasDeReservas) {
  return async function crearArmado(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearArmado,
  ): Promise<R<SalidaDeCrearArmado>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
    const nombre = nombreDeArmadoDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    if (
      !Number.isInteger(entrada.plazas) ||
      entrada.plazas < PLAZAS_DE_UN_ARMADO.minimo ||
      entrada.plazas > PLAZAS_DE_UN_ARMADO.maximo
    ) {
      return err("PLAZAS_INVALIDAS");
    }
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearArmado>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "armados.crear");
          if (!previo.ok) return previo;
          const yaCreado = async (): Promise<R<SalidaDeCrearArmado> | null> => {
            const existente = await tx.armados.armadoPorId(empresaId, entrada.id);
            if (existente === null) return null;
            return existente.nombre === nombre.valor && existente.plazas === entrada.plazas
              ? ok({ armado: existente, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          };
          const repetido = await yaCreado();
          if (repetido !== null) return repetido;
          const creado = await tx.armados.insertarArmado(empresaId, {
            id: entrada.id,
            nombre: nombre.valor,
            plazas: entrada.plazas,
            orden: 0,
            creadoPor: previo.valor.persona,
            dadoDeAltaEn: contexto.ahora,
          });
          if (creado === undefined) return (await yaCreado()) ?? err("ARMADO_YA_EXISTE");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ARMADO_CREADO",
            entidad: "armado",
            entidadId: creado.id,
            despues: { nombre: creado.nombre, plazas: creado.plazas },
          });
          return ok({ armado: creado, yaExistia: false });
        },
      ),
      ["ARMADO_YA_EXISTE", "NOMBRE_INVALIDO", "PLAZAS_INVALIDAS"],
    );
  };
}

export type EntradaDeEditarArmado = Readonly<{
  armadoId: string;
  versionEsperada: number;
  nombre: string;
}>;

/**
 * Cambiar el nombre de un armado (guard `armados.editar`); las plazas no se cambian. Repetición (`SIN_CAMBIOS`): editar con el nombre que ya tiene devuelve `yaEstaba` sin escribir ni
 * auditar, aunque la versión sea vieja. Concurrencia: el armado se toma `FOR UPDATE` y hay control de versión (`VERSION_DESACTUALIZADA`); un nombre ya usado por otro armado es `ARMADO_YA_EXISTE`.
 */
export function armarEditarArmado(dependencias: DependenciasDeReservas) {
  return async function editarArmado(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarArmado,
  ): Promise<R<SalidaDeCambioDeArmado>> {
    if (!ES_UUID.test(entrada.armadoId)) return err("IDENTIFICADOR_INVALIDO");
    if (!Number.isSafeInteger(entrada.versionEsperada) || entrada.versionEsperada < 1) {
      return err("VERSION_DESACTUALIZADA");
    }
    const nombre = nombreDeArmadoDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCambioDeArmado>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "armados.editar");
          if (!previo.ok) return previo;
          const actual = await armadoBloqueado(tx, contexto, entrada.armadoId);
          if (!actual.ok) return actual;
          const a = actual.valor;
          if (a.nombre === nombre.valor) return ok({ armado: a, yaEstaba: true });
          if (a.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          const cambiado = await tx.armados.cambiarArmado(contexto.empresaId, a.id, a.version, {
            nombre: nombre.valor,
          });
          if (cambiado === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "ARMADO_EDITADO",
            entidad: "armado",
            entidadId: a.id,
            antes: { nombre: a.nombre },
            despues: { nombre: cambiado.nombre },
          });
          return ok({ armado: cambiado, yaEstaba: false });
        },
      ),
      ["ARMADO_YA_EXISTE", "NOMBRE_INVALIDO"],
    );
  };
}

export type EntradaDeCambiarEstadoDeArmado = Readonly<{
  armadoId: string;
  versionEsperada: number;
}>;

function armarCambiarEstadoDeArmado(
  dependencias: DependenciasDeReservas,
  accion: "armados.desactivar" | "armados.reactivar",
  activo: boolean,
) {
  return async function (
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarEstadoDeArmado,
  ): Promise<R<SalidaDeCambioDeArmado>> {
    if (!ES_UUID.test(entrada.armadoId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCambioDeArmado>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, accion);
        if (!previo.ok) return previo;
        const actual = await armadoBloqueado(tx, contexto, entrada.armadoId);
        if (!actual.ok) return actual;
        const a = actual.valor;
        if (a.activo === activo) return ok({ armado: a, yaEstaba: true });
        if (a.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
        const cambiado = await tx.armados.cambiarArmado(contexto.empresaId, a.id, a.version, {
          activo,
        });
        if (cambiado === null) return err("VERSION_DESACTUALIZADA");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: activo ? "ARMADO_REACTIVADO" : "ARMADO_DESACTIVADO",
          entidad: "armado",
          entidadId: a.id,
          antes: { activo: a.activo },
          despues: { activo },
        });
        return ok({ armado: cambiado, yaEstaba: false });
      },
    );
  };
}

/**
 * Desactivar un armado (guard `armados.desactivar`): no se borra; deja de ofrecerse para reservas nuevas y de poder admitirse en habitaciones, y lo ya reservado no cambia. Repetición
 * (`YA_ESTABA`): desactivar uno ya inactivo devuelve lo vigente, sin escribir ni auditar.
 */
export const armarDesactivarArmado = (dependencias: DependenciasDeReservas) =>
  armarCambiarEstadoDeArmado(dependencias, "armados.desactivar", false);

/** Reactivar un armado (guard `armados.reactivar`). Repetición (`YA_ESTABA`): reactivar uno ya activo devuelve lo vigente, sin escribir ni auditar. */
export const armarReactivarArmado = (dependencias: DependenciasDeReservas) =>
  armarCambiarEstadoDeArmado(dependencias, "armados.reactivar", true);
