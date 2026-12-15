import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  descripcionDeCamaDesdeTexto,
  nombreDeCamaDesdeTexto,
} from "../../../primitivas/texto/nombre-de-cama";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { Cama } from "../persistencia/repositorio-de-armados";
import { dejarConstancia, ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type SalidaDeCambioDeCama = Readonly<{ cama: Cama; yaEstaba: boolean }>;

/** La cama tomada `FOR UPDATE`. */
export async function camaBloqueada(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  camaId: string,
): Promise<R<Cama>> {
  const cama = await tx.armados.bloquearCama(contexto.empresaId, camaId);
  return cama === null ? err("CAMA_NO_ENCONTRADA") : ok(cama);
}

export type EntradaDeCrearCama = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la cama y la clave de idempotencia del alta. */
  id: string;
  nombre: string;
  descripcion: string;
}>;
export type SalidaDeCrearCama = Readonly<{ cama: Cama; yaExistia: boolean }>;

/**
 * Crear una cama del catálogo de la empresa (guard `camas.crear`): nombre (único sin distinguir mayúsculas) y una descripción corta («2 camas individuales»). La cama no tiene plazas ni
 * precio: las plazas son del armado. Repetición (`CLAVE_DE_IDEMPOTENCIA`, el id que manda la pantalla): el MISMO pedido devuelve la cama ya creada (`yaExistia`) sin escribir ni auditar; el
 * mismo id con otro contenido es `CLAVE_REUTILIZADA`. Concurrencia: dos altas a la vez con el mismo nombre dejan UNA cama; la otra recibe `CAMA_YA_EXISTE`.
 */
export function armarCrearCama(dependencias: DependenciasDeReservas) {
  return async function crearCama(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearCama,
  ): Promise<R<SalidaDeCrearCama>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
    const nombre = nombreDeCamaDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    const descripcion = descripcionDeCamaDesdeTexto(entrada.descripcion);
    if (!descripcion.ok) return err("DESCRIPCION_INVALIDA");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearCama>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "camas.crear");
          if (!previo.ok) return previo;
          const yaCreada = async (): Promise<R<SalidaDeCrearCama> | null> => {
            const existente = await tx.armados.camaPorId(empresaId, entrada.id);
            if (existente === null) return null;
            return existente.nombre === nombre.valor && existente.descripcion === descripcion.valor
              ? ok({ cama: existente, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          };
          const repetida = await yaCreada();
          if (repetida !== null) return repetida;
          const creada = await tx.armados.insertarCama(empresaId, {
            id: entrada.id,
            nombre: nombre.valor,
            descripcion: descripcion.valor,
            orden: 0,
            creadaPor: previo.valor.persona,
            dadaDeAltaEn: contexto.ahora,
          });
          if (creada === undefined) return (await yaCreada()) ?? err("CAMA_YA_EXISTE");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "CAMA_CREADA",
            entidad: "cama",
            entidadId: creada.id,
            despues: { nombre: creada.nombre, descripcion: creada.descripcion },
          });
          return ok({ cama: creada, yaExistia: false });
        },
      ),
      ["CAMA_YA_EXISTE", "NOMBRE_INVALIDO", "DESCRIPCION_INVALIDA"],
    );
  };
}

export type EntradaDeEditarCama = Readonly<{
  camaId: string;
  versionEsperada: number;
  nombre: string;
  descripcion: string;
}>;

/**
 * Cambiar el nombre y la descripción de una cama (guard `camas.editar`). Repetición (`SIN_CAMBIOS`): editar con lo que ya tiene devuelve `yaEstaba` sin escribir ni auditar, aunque la versión sea
 * vieja. Concurrencia: la cama se toma `FOR UPDATE` y hay control de versión (`VERSION_DESACTUALIZADA`); un nombre ya usado por otra cama es `CAMA_YA_EXISTE`.
 */
export function armarEditarCama(dependencias: DependenciasDeReservas) {
  return async function editarCama(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarCama,
  ): Promise<R<SalidaDeCambioDeCama>> {
    if (!ES_UUID.test(entrada.camaId)) return err("IDENTIFICADOR_INVALIDO");
    if (!Number.isSafeInteger(entrada.versionEsperada) || entrada.versionEsperada < 1) {
      return err("VERSION_DESACTUALIZADA");
    }
    const nombre = nombreDeCamaDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    const descripcion = descripcionDeCamaDesdeTexto(entrada.descripcion);
    if (!descripcion.ok) return err("DESCRIPCION_INVALIDA");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCambioDeCama>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "camas.editar");
          if (!previo.ok) return previo;
          const actual = await camaBloqueada(tx, contexto, entrada.camaId);
          if (!actual.ok) return actual;
          const c = actual.valor;
          if (c.nombre === nombre.valor && c.descripcion === descripcion.valor) {
            return ok({ cama: c, yaEstaba: true });
          }
          if (c.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          const cambiada = await tx.armados.cambiarCama(contexto.empresaId, c.id, c.version, {
            nombre: nombre.valor,
            descripcion: descripcion.valor,
          });
          if (cambiada === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "CAMA_EDITADA",
            entidad: "cama",
            entidadId: c.id,
            antes: { nombre: c.nombre, descripcion: c.descripcion },
            despues: { nombre: cambiada.nombre, descripcion: cambiada.descripcion },
          });
          return ok({ cama: cambiada, yaEstaba: false });
        },
      ),
      ["CAMA_YA_EXISTE", "NOMBRE_INVALIDO", "DESCRIPCION_INVALIDA"],
    );
  };
}

export type EntradaDeCambiarEstadoDeCama = Readonly<{ camaId: string; versionEsperada: number }>;

function armarCambiarEstadoDeCama(
  dependencias: DependenciasDeReservas,
  accion: "camas.desactivar" | "camas.reactivar",
  activa: boolean,
) {
  return async function (
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarEstadoDeCama,
  ): Promise<R<SalidaDeCambioDeCama>> {
    if (!ES_UUID.test(entrada.camaId)) return err("IDENTIFICADOR_INVALIDO");
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCambioDeCama>> => {
        const previo = await prepararCaso(tx, contexto, dependencias.reglas, accion);
        if (!previo.ok) return previo;
        const actual = await camaBloqueada(tx, contexto, entrada.camaId);
        if (!actual.ok) return actual;
        const c = actual.valor;
        if (c.activa === activa) return ok({ cama: c, yaEstaba: true });
        if (c.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
        const cambiada = await tx.armados.cambiarCama(contexto.empresaId, c.id, c.version, {
          activa,
        });
        if (cambiada === null) return err("VERSION_DESACTUALIZADA");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: activa ? "CAMA_REACTIVADA" : "CAMA_DESACTIVADA",
          entidad: "cama",
          entidadId: c.id,
          antes: { activa: c.activa },
          despues: { activa },
        });
        return ok({ cama: cambiada, yaEstaba: false });
      },
    );
  };
}

/** Desactivar una cama (guard `camas.desactivar`): no se borra; deja de ofrecerse en reservas nuevas y lo ya reservado no cambia. Repetición (`YA_ESTABA`): sin escribir ni auditar. */
export const armarDesactivarCama = (dependencias: DependenciasDeReservas) =>
  armarCambiarEstadoDeCama(dependencias, "camas.desactivar", false);

/** Reactivar una cama (guard `camas.reactivar`). Repetición (`YA_ESTABA`): sin escribir ni auditar. */
export const armarReactivarCama = (dependencias: DependenciasDeReservas) =>
  armarCambiarEstadoDeCama(dependencias, "camas.reactivar", true);
