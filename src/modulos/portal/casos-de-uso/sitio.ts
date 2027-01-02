import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  empresaId as aEmpresaId,
  esUuidCanonico,
  type EmpresaId,
} from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esErrorDePersistencia, type ErrorDePersistencia } from "../../../puertos/transacciones";
import type { Dato } from "../../../puertos/sin-secretos";
import {
  mismoContenidoDelSitio,
  validarContenidoDelSitio,
  type EntradaDeContenidoDelSitio,
  type ErrorDeContenidoDelSitio,
  type Sitio,
} from "../dominio/sitio";
import { ERRORES_DE_SITIO_POR_RESTRICCION } from "../persistencia/esquema-de-sitio";
import { autorizar, exigirAlcanceTotal } from "./comun";
import type { DependenciasDePortal, TxDePortal } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { EmpresaNoOpera } from "../../../contexto/estados";

export type ErrorDeSitio =
  | ErrorDeContenidoDelSitio
  | ErrorDeAlcance
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDePersistencia
  | "IDENTIFICADOR_INVALIDO"
  | "ID_REUTILIZADO"
  | "VERSION_DESACTUALIZADA"
  | "SITIO_SIN_GUARDAR";

export type EntradaDeGuardarSitio = EntradaDeContenidoDelSitio &
  Readonly<{
    /** Lo manda la aplicación: es la idempotencia del alta y no cambia nunca. */
    id: string;
    /** Obligatoria para CAMBIAR un sitio que ya existe; repetir lo ya guardado no la pide. */
    versionEsperada?: number;
  }>;

export type EntradaDePublicarSitio = Readonly<{ publicado: boolean; versionEsperada: number }>;

export type EntradaDeMostrarAlojamiento = Readonly<{ mostrar: boolean; versionEsperada: number }>;

export type SalidaDeSitio = Readonly<{
  sitioId: string;
  version: number;
  publicado: boolean;
  /** `true` si no se escribió nada (un clic doble, un reintento). */
  yaExistia: boolean;
}>;

type R = Resultado<SalidaDeSitio, ErrorDeSitio>;

const salida = (s: Sitio, yaExistia: boolean): SalidaDeSitio => ({
  sitioId: s.id,
  version: s.version,
  publicado: s.publicado,
  yaExistia,
});

const aDato = (s: Sitio): Record<string, Dato> => ({
  encabezado: s.encabezado,
  tituloDeSucursales: s.tituloDeSucursales,
  texto: s.texto,
  publicado: s.publicado,
  mostrarAlojamiento: s.mostrarAlojamiento,
});

const auditar = (
  tx: TxDePortal,
  contexto: ContextoOperativo,
  accion:
    | "SITIO_CREADO"
    | "SITIO_EDITADO"
    | "SITIO_PUBLICADO"
    | "SITIO_DESPUBLICADO"
    | "SITIO_ALOJAMIENTO_MOSTRADO"
    | "SITIO_ALOJAMIENTO_OCULTADO",
  antes: Sitio | null,
  despues: Sitio,
) =>
  tx.auditoria.registrar({
    empresaId: aEmpresaId(contexto.empresaId),
    actorPersonaId: contexto.personaId,
    accion,
    entidad: "sitio_de_empresa",
    entidadId: despues.id,
    ...(antes === null ? {} : { antes: aDato(antes) }),
    despues: aDato(despues),
  });

async function releer(tx: TxDePortal, contexto: ContextoOperativo): Promise<Sitio> {
  const s = await tx.sitios.delaEmpresa(aEmpresaId(contexto.empresaId));
  if (s === null) throw new Error("el sitio recién escrito no se puede leer");
  return s;
}

function traducir(resultado: R): R {
  if (resultado.ok || !esErrorDePersistencia(resultado.error)) return resultado;
  const e = resultado.error;
  if (
    (e.tipo !== "Unicidad" && e.tipo !== "Referencia" && e.tipo !== "Check") ||
    e.restriccion === null
  )
    return resultado;
  const codigo = ERRORES_DE_SITIO_POR_RESTRICCION[e.restriccion];
  return codigo === undefined || codigo === "NO_TRADUCIDA"
    ? resultado
    : err(codigo as ErrorDeSitio);
}

/**
 * Guardar el contenido del sitio de la empresa: lo crea (uno por empresa, SIN publicar) o lo edita. Siempre `vidrieras.administrar_portal` y alcance TODAS (es de toda la
 * empresa). Nunca cambia si está publicado. Repetir el mismo pedido no escribe ni audita; editar exige la versión y dos ediciones a la vez se turnan.
 */
export function armarGuardarSitio(d: DependenciasDePortal) {
  return async function guardarSitio(
    contexto: ContextoOperativo,
    entrada: EntradaDeGuardarSitio,
  ): Promise<R> {
    const empresa = aEmpresaId(contexto.empresaId);
    const resultado = await d.transacciones.ejecutar({ contexto }, async (tx): Promise<R> => {
      const permiso = await autorizar(tx, contexto, d.reglas, DECLARACIONES.guardarSitio.accion);
      if (!permiso.ok) return permiso;
      const alcance = await exigirAlcanceTotal(tx, contexto);
      if (!alcance.ok) return alcance;
      if (!esUuidCanonico(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
      const validado = validarContenidoDelSitio(entrada);
      if (!validado.ok) return validado;
      const contenido = validado.valor;

      const existente = await tx.sitios.bloquearDeLaEmpresa(empresa);
      if (existente !== null) {
        if (mismoContenidoDelSitio(existente, contenido)) return ok(salida(existente, true));
        if (existente.id !== entrada.id || entrada.versionEsperada !== existente.version)
          return err("VERSION_DESACTUALIZADA");
        if (
          !(await tx.sitios.actualizarContenido(
            empresa,
            existente.id,
            existente.version,
            contenido,
          ))
        )
          return err("VERSION_DESACTUALIZADA");
        const nuevo = await releer(tx, contexto);
        await auditar(tx, contexto, "SITIO_EDITADO", existente, nuevo);
        return ok(salida(nuevo, false));
      }
      // El guard ya exigió un actor con rol: sin persona no hay quién firme el alta.
      if (contexto.personaId === null) throw new Error("un alta de sitio sin persona");
      const insertado = await tx.sitios.insertar(empresa, {
        id: entrada.id,
        contenido,
        creadoPor: contexto.personaId,
      });
      // Con el candado de la empresa tomado no hay otro sitio de ella: el `id` es de otra y acá ni se ve.
      if (!insertado) return err("ID_REUTILIZADO");
      const creado = await releer(tx, contexto);
      await auditar(tx, contexto, "SITIO_CREADO", null, creado);
      return ok(salida(creado, false));
    });
    return traducir(resultado);
  };
}

type Interruptor = Readonly<{
  declaracion: (typeof DECLARACIONES)["publicarSitio" | "mostrarAlojamiento"];
  valor: (s: Sitio) => boolean;
  escribir: (tx: TxDePortal, empresa: EmpresaId, s: Sitio, encendido: boolean) => Promise<boolean>;
  accion: (encendido: boolean) => Parameters<typeof auditar>[2];
}>;

/** Un interruptor del sitio: repetirlo no escribe; cambiarlo exige la versión que se estaba mirando. */
function armarInterruptor(d: DependenciasDePortal, i: Interruptor) {
  return async (
    contexto: ContextoOperativo,
    encendido: boolean,
    versionEsperada: number,
  ): Promise<R> => {
    const empresa = aEmpresaId(contexto.empresaId);
    const resultado = await d.transacciones.ejecutar({ contexto }, async (tx): Promise<R> => {
      const permiso = await autorizar(tx, contexto, d.reglas, i.declaracion.accion);
      if (!permiso.ok) return permiso;
      const alcance = await exigirAlcanceTotal(tx, contexto);
      if (!alcance.ok) return alcance;
      const existente = await tx.sitios.bloquearDeLaEmpresa(empresa);
      if (existente === null) return err("SITIO_SIN_GUARDAR");
      if (i.valor(existente) === encendido) return ok(salida(existente, true));
      if (versionEsperada !== existente.version) return err("VERSION_DESACTUALIZADA");
      if (!(await i.escribir(tx, empresa, existente, encendido)))
        return err("VERSION_DESACTUALIZADA");
      const nuevo = await releer(tx, contexto);
      await auditar(tx, contexto, i.accion(encendido), existente, nuevo);
      return ok(salida(nuevo, false));
    });
    return traducir(resultado);
  };
}

/** Publicar o dejar de publicar: el único camino que cambia `publicado`. */
export function armarPublicarSitio(d: DependenciasDePortal) {
  const cambiar = armarInterruptor(d, {
    declaracion: DECLARACIONES.publicarSitio,
    valor: (s) => s.publicado,
    escribir: (tx, empresa, s, v) => tx.sitios.publicar(empresa, s.id, s.version, v),
    accion: (v) => (v ? "SITIO_PUBLICADO" : "SITIO_DESPUBLICADO"),
  });
  return (contexto: ContextoOperativo, e: EntradaDePublicarSitio) =>
    cambiar(contexto, e.publicado, e.versionEsperada);
}

/** Mostrar u ocultar los tipos de habitación en el sitio. */
export function armarMostrarAlojamiento(d: DependenciasDePortal) {
  const cambiar = armarInterruptor(d, {
    declaracion: DECLARACIONES.mostrarAlojamiento,
    valor: (s) => s.mostrarAlojamiento,
    escribir: (tx, empresa, s, v) => tx.sitios.mostrarAlojamiento(empresa, s.id, s.version, v),
    accion: (v) => (v ? "SITIO_ALOJAMIENTO_MOSTRADO" : "SITIO_ALOJAMIENTO_OCULTADO"),
  });
  return (contexto: ContextoOperativo, e: EntradaDeMostrarAlojamiento) =>
    cambiar(contexto, e.mostrar, e.versionEsperada);
}
