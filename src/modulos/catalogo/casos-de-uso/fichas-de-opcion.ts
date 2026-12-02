import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  laFichaCorrespondeALaOpcion,
  validarDescripcionDeOpcion,
  validarFichaDeOpcion,
} from "../dominio/ficha-de-opcion";
import { esUuid } from "../dominio/identificadores";
import { autorizar, exigirAlcanceTotal, traducir } from "./comun";
import type { DependenciasDeCatalogo } from "./contrato";
import type { ErrorDeCatalogo } from "./errores";

type R<S> = Resultado<S, ErrorDeCatalogo>;

export type EntradaDeCrearFichaDeOpcion = Readonly<{
  /** Lo manda la aplicación: es la clave de idempotencia del alta. */
  id: string;
  /** El nombre del grupo («Salsa»): la ficha vale para las opciones de un grupo con ese nombre (por clave). */
  grupo: string;
  /** El nombre de la opción («Rosa»). */
  nombre: string;
  descripcion: string;
}>;
export type SalidaDeCrearFichaDeOpcion = Readonly<{
  fichaId: string;
  version: number;
  yaExistia: boolean;
}>;

export type EntradaDeEditarFichaDeOpcion = Readonly<{
  fichaId: string;
  versionEsperada: number;
  /** Cada campo, si viene, es el ESTADO que se quiere (no «alternar»). */
  descripcion?: string;
  activa?: boolean;
}>;
export type SalidaDeEditarFichaDeOpcion = Readonly<{ version: number; yaEstaba: boolean }>;

export type EntradaDeVincularFichaDeOpcion = Readonly<{
  productoId: string;
  opcionId: string;
  /** La ficha que se quiere; `null` saca la que tenga. */
  fichaId: string | null;
  versionDeOpcionesEsperada: number;
}>;
export type SalidaDeVincularFichaDeOpcion = Readonly<{
  versionDeOpciones: number;
  yaEstaba: boolean;
}>;

/**
 * Crear la ficha de una opción (0126). Acción `opciones.editar`, alcance TODAS: la ficha es de la empresa. El `id` lo manda la aplicación: repetir con el mismo contenido
 * (mismo grupo, nombre y descripción) es `yaExistia` sin escribir ni auditar; con otro contenido, `ID_REUTILIZADO`. Un (grupo, nombre) que ya tiene ficha con otro `id` lo
 * rechaza la base (`FICHA_DE_OPCION_DUPLICADA`). Valida con la lista de permitidos de los textos de catálogo (descripción de 1 a 120). Audita en la misma transacción.
 */
export function armarCrearFichaDeOpcion(dependencias: DependenciasDeCatalogo) {
  return async function crearFichaDeOpcion(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearFichaDeOpcion,
  ): Promise<R<SalidaDeCrearFichaDeOpcion>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCrearFichaDeOpcion>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, ["opciones.editar"]);
        if (!permiso.ok) return permiso;
        const alcance = await exigirAlcanceTotal(tx, contexto);
        if (!alcance.ok) return alcance;
        if (!esUuid(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
        const ficha = validarFichaDeOpcion(entrada);
        if (!ficha.ok) return ficha;
        const insertada = await tx.fichasDeOpcion.insertar(empresaId, {
          id: entrada.id,
          ...ficha.valor,
          creadoPor: contexto.personaId,
        });
        if (!insertada) {
          const guardada = await tx.fichasDeOpcion.obtener(empresaId, entrada.id);
          const igual =
            guardada !== null &&
            guardada.grupoClave === ficha.valor.grupoClave &&
            guardada.nombreClave === ficha.valor.nombreClave &&
            guardada.descripcion === ficha.valor.descripcion;
          return igual
            ? ok({ fichaId: guardada.id, version: guardada.version, yaExistia: true })
            : err("ID_REUTILIZADO");
        }
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: contexto.personaId,
          accion: "FICHA_DE_OPCION_CREADA",
          entidad: "ficha_de_opcion",
          entidadId: entrada.id,
          despues: {
            grupo: ficha.valor.grupoClave,
            nombre: ficha.valor.nombre,
            descripcion: ficha.valor.descripcion,
          },
        });
        return ok({ fichaId: entrada.id, version: 1, yaExistia: false });
      },
    );
    return traducir(resultado);
  };
}

/**
 * Editar una ficha: reescribir la descripción o activarla/desactivarla. Acción `opciones.editar`, alcance TODAS. Pide el ESTADO deseado: si la ficha ya está así, es `yaEstaba`
 * sin escribir ni auditar (aunque la versión sea vieja: repetir lo ya aplicado). Si no, compara la versión (`VERSION_DESACTUALIZADA`). La ficha se toma `FOR UPDATE`: dos
 * ediciones a la vez se ponen en fila. El grupo y el nombre no se editan (identifican la ficha). Desactivar NO desvincula las opciones: la carta pública deja de mostrar el texto.
 */
export function armarEditarFichaDeOpcion(dependencias: DependenciasDeCatalogo) {
  return async function editarFichaDeOpcion(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarFichaDeOpcion,
  ): Promise<R<SalidaDeEditarFichaDeOpcion>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeEditarFichaDeOpcion>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, ["opciones.editar"]);
        if (!permiso.ok) return permiso;
        const alcance = await exigirAlcanceTotal(tx, contexto);
        if (!alcance.ok) return alcance;
        if (!esUuid(entrada.fichaId)) return err("IDENTIFICADOR_INVALIDO");
        if (!Number.isInteger(entrada.versionEsperada) || entrada.versionEsperada < 1)
          return err("VERSION_DESACTUALIZADA");
        const descripcion =
          entrada.descripcion === undefined
            ? null
            : validarDescripcionDeOpcion(entrada.descripcion);
        if (descripcion !== null && !descripcion.ok) return descripcion;
        const actual = await tx.fichasDeOpcion.bloquear(empresaId, entrada.fichaId);
        if (actual === null) return err("FICHA_DE_OPCION_NO_ENCONTRADA");
        const deseada = {
          descripcion: descripcion === null ? actual.descripcion : descripcion.valor,
          activa: entrada.activa ?? actual.activa,
        };
        if (deseada.descripcion === actual.descripcion && deseada.activa === actual.activa)
          return ok({ version: actual.version, yaEstaba: true });
        if (actual.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
        const nueva = await tx.fichasDeOpcion.actualizar(
          empresaId,
          actual.id,
          entrada.versionEsperada,
          deseada,
        );
        if (nueva === null) return err("VERSION_DESACTUALIZADA");
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: contexto.personaId,
          accion: "FICHA_DE_OPCION_EDITADA",
          entidad: "ficha_de_opcion",
          entidadId: actual.id,
          antes: { descripcion: actual.descripcion, activa: actual.activa },
          despues: { descripcion: nueva.descripcion, activa: nueva.activa },
        });
        return ok({ version: nueva.version, yaEstaba: false });
      },
    );
    return traducir(resultado);
  };
}

/**
 * Vincular una opción de un producto a su ficha (o sacarla, con `fichaId: null`). Acción `opciones.editar`, alcance TODAS. Toma el producto `FOR UPDATE` (en fila con cualquier otra
 * edición de sus opciones) y compara `versionDeOpcionesEsperada`. La ficha tiene que ser del mismo grupo y del mismo nombre que la opción (por clave) y estar activa al vincular;
 * la base lo repite. Ya está vinculada a esa ficha (o ya sin ficha): `yaEstaba`, sin escribir ni auditar (aunque la versión sea vieja). Sube la versión de las opciones del
 * producto y audita en la misma transacción. NO toca el recargo, el consumo ni el precio de la opción.
 */
export function armarVincularFichaDeOpcion(dependencias: DependenciasDeCatalogo) {
  return async function vincularFichaDeOpcion(
    contexto: ContextoOperativo,
    entrada: EntradaDeVincularFichaDeOpcion,
  ): Promise<R<SalidaDeVincularFichaDeOpcion>> {
    const { empresaId } = contexto;
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeVincularFichaDeOpcion>> => {
        const permiso = await autorizar(tx, contexto, dependencias.reglas, ["opciones.editar"]);
        if (!permiso.ok) return permiso;
        const alcance = await exigirAlcanceTotal(tx, contexto);
        if (!alcance.ok) return alcance;
        if (!esUuid(entrada.productoId) || !esUuid(entrada.opcionId))
          return err("IDENTIFICADOR_INVALIDO");
        if (entrada.fichaId !== null && !esUuid(entrada.fichaId))
          return err("IDENTIFICADOR_INVALIDO");
        const producto = await tx.productos.bloquear(empresaId, entrada.productoId);
        if (producto === null) return err("PRODUCTO_NO_ENCONTRADO");
        const opcion = await tx.fichasDeOpcion.opcionParaVincular(
          empresaId,
          producto.id,
          entrada.opcionId,
        );
        if (opcion === null) return err("OPCION_NO_ENCONTRADA");
        if (opcion.fichaId === entrada.fichaId)
          return ok({ versionDeOpciones: producto.versionDeOpciones, yaEstaba: true });
        if (entrada.fichaId !== null) {
          const ficha = await tx.fichasDeOpcion.obtener(empresaId, entrada.fichaId);
          if (ficha === null) return err("FICHA_DE_OPCION_NO_ENCONTRADA");
          if (!laFichaCorrespondeALaOpcion(ficha, opcion))
            return err("FICHA_NO_COINCIDE_CON_LA_OPCION");
          if (!ficha.activa) return err("FICHA_DE_OPCION_DESACTIVADA");
        }
        if (entrada.versionDeOpcionesEsperada !== producto.versionDeOpciones)
          return err("OPCIONES_DESACTUALIZADAS");
        const escrito = await tx.fichasDeOpcion.vincular(
          empresaId,
          producto.id,
          opcion.id,
          entrada.fichaId,
        );
        if (!escrito) return err("OPCION_NO_ENCONTRADA");
        const subido = await tx.productos.subirVersionDeOpciones(empresaId, producto.id);
        if (subido === null) return err("PRODUCTO_NO_ENCONTRADO");
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: contexto.personaId,
          accion: "OPCION_VINCULADA_A_FICHA",
          entidad: "opcion",
          entidadId: opcion.id,
          antes: { fichaId: opcion.fichaId, versionDeOpciones: producto.versionDeOpciones },
          despues: { fichaId: entrada.fichaId, versionDeOpciones: subido.versionDeOpciones },
        });
        return ok({ versionDeOpciones: subido.versionDeOpciones, yaEstaba: false });
      },
    );
    return traducir(resultado);
  };
}
