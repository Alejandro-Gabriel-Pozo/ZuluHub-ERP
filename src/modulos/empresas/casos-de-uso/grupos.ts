import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { DeclaracionDeCasoDeUso } from "../../../capacidades/permisos/declaracion";
import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera, type EmpresaNoOpera } from "../../../contexto/estados";
import {
  sucursalId as aSucursalId,
  type PersonaId,
} from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import { grupoValido, mismasSucursales, type ErrorDeGrupo } from "../dominio/grupo-de-sucursales";
import { cargarEstadosDeLaEmpresa } from "./comun";
import type { RepositorioDeGrupos } from "../persistencia/repositorio-de-grupos";
import type { DependenciasDeEmpresas, TxDeEmpresas } from "./contrato";
import { traducirErrores } from "./traducir";

type ErrorPrevio = MotivoDeRechazo | EmpresaNoOpera;
export type ErrorDeCasoDeGrupo =
  | ErrorDeGrupo
  | ErrorDeAlcance
  | ErrorPrevio
  | "IDENTIFICADOR_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "SUCURSAL_DE_GRUPO_CERRADA"
  | "GRUPO_DUPLICADO"
  | "GRUPO_NO_ENCONTRADO"
  | "VERSION_DESACTUALIZADA"
  | ErrorDePersistencia;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESTRICCIONES_ADMITIDAS = ["GRUPO_DUPLICADO", "NOMBRE_DE_GRUPO_INVALIDO"] as const;

type R<S> = Resultado<S, ErrorDeCasoDeGrupo>;

export type TxDeGrupos = TxDeEmpresas & Readonly<{ grupos: RepositorioDeGrupos }>;
export type DependenciasDeGrupos = Readonly<{
  transacciones: Transacciones<TxDeGrupos>;
  reglas: DependenciasDeEmpresas["reglas"];
}>;

export const DECLARACIONES_DE_GRUPOS = {
  crearGrupoDeSucursales: {
    accion: "sucursales.editar",
    repeticion: {
      regla: "CLAVE_DE_IDEMPOTENCIA",
      prueba: {
        archivo: "test/integracion/grupos-de-sucursales.test.ts",
        it: "crear dos veces con el mismo id deja un solo grupo y una auditoría; con otro contenido, CLAVE_REUTILIZADA",
      },
    },
  },
  editarGrupoDeSucursales: {
    accion: "sucursales.editar",
    repeticion: {
      regla: "SIN_CAMBIOS",
      prueba: {
        archivo: "test/integracion/grupos-de-sucursales.test.ts",
        it: "editar con lo que ya tiene devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
  darDeBajaGrupoDeSucursales: {
    accion: "sucursales.editar",
    repeticion: {
      regla: "YA_ESTABA",
      prueba: {
        archivo: "test/integracion/grupos-de-sucursales.test.ts",
        it: "dar de baja dos veces: la segunda devuelve yaEstaba sin escribir ni auditar",
      },
    },
  },
} as const satisfies Record<string, DeclaracionDeCasoDeUso>;

/** El guard, que la empresa opere y que haya persona (sin ella no hay quién deje constancia). */
async function prepararCaso(
  tx: TxDeGrupos,
  contexto: ContextoOperativo,
  reglas: DependenciasDeEmpresas["reglas"],
  accion: ClaveAccion,
): Promise<Resultado<PersonaId, ErrorPrevio>> {
  const permiso = await exigirAccion(reglas, accion, () => tx.autorizacion.delActor(contexto));
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  if (contexto.personaId === null) return err("SIN_PERMISO");
  return ok(contexto.personaId);
}

/**
 * Las sucursales que se tocan (las de antes y las pedidas) tienen que estar en el alcance de quien actúa, y las que se SUMAN tienen que ser sucursales abiertas de la empresa.
 * Una cerrada que ya estaba puede quedarse: no aparece al vincular.
 */
async function comprobarSucursales(
  tx: TxDeGrupos,
  contexto: ContextoOperativo,
  pedidas: readonly string[],
  deAntes: readonly string[],
): Promise<Resultado<null, ErrorDeAlcance | "SUCURSAL_DE_GRUPO_CERRADA">> {
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto, { incluirDesactivadas: true });
  for (const id of new Set([...deAntes, ...pedidas])) {
    const dentro = exigirSucursal(alcance, aSucursalId(id));
    if (!dentro.ok) return dentro;
  }
  const abiertas = new Set<string>(
    (await tx.sucursales.listarActivas(contexto.empresaId)).map((s) => s.id),
  );
  return pedidas.every((id) => abiertas.has(id) || deAntes.includes(id))
    ? ok(null)
    : err("SUCURSAL_DE_GRUPO_CERRADA");
}

export type EntradaDeCrearGrupo = Readonly<{
  /** Lo genera la pantalla por intento: la clave de idempotencia. */
  grupoId: string;
  nombre: string;
  sucursalIds: readonly string[];
}>;

/** Crear un grupo (`sucursales.editar`). Repetirlo con el mismo id y contenido devuelve `yaExistia`; con otro, `CLAVE_REUTILIZADA`. */
export function armarCrearGrupoDeSucursales({ transacciones, reglas }: DependenciasDeGrupos) {
  return async function crearGrupoDeSucursales(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearGrupo,
  ): Promise<R<Readonly<{ yaExistia: boolean }>>> {
    const { empresaId } = contexto;
    const resultado = await transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<Readonly<{ yaExistia: boolean }>>> => {
        const persona = await prepararCaso(
          tx,
          contexto,
          reglas,
          DECLARACIONES_DE_GRUPOS.crearGrupoDeSucursales.accion,
        );
        if (!persona.ok) return persona;
        if (!UUID.test(entrada.grupoId)) return err("IDENTIFICADOR_INVALIDO");
        const grupo = grupoValido(entrada.nombre, entrada.sucursalIds);
        if (!grupo.ok) return grupo;
        const { nombre, sucursalIds } = grupo.valor;
        const previo = await tx.grupos.obtener(empresaId, entrada.grupoId);
        if (previo !== null) {
          return previo.activo &&
            previo.nombre === nombre &&
            mismasSucursales(previo.sucursalIds, sucursalIds)
            ? ok({ yaExistia: true })
            : err("CLAVE_REUTILIZADA");
        }
        const validas = await comprobarSucursales(tx, contexto, sucursalIds, []);
        if (!validas.ok) return validas;
        const creado = await tx.grupos.crear(empresaId, {
          id: entrada.grupoId,
          nombre,
          creadoPor: persona.valor,
          sucursalIds,
        });
        if (!creado) return err("CLAVE_REUTILIZADA");
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: persona.valor,
          accion: "GRUPO_DE_SUCURSALES_CREADO",
          entidad: "grupo_de_sucursales",
          entidadId: entrada.grupoId,
          despues: { nombre, sucursales: sucursalIds.join(",") },
        });
        return ok({ yaExistia: false });
      },
    );
    return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
  };
}

export type EntradaDeEditarGrupo = Readonly<{
  grupoId: string;
  versionEsperada: number;
  nombre: string;
  sucursalIds: readonly string[];
}>;

/** Cambiar nombre y sucursales (`sucursales.editar`). Lo que ya está así es éxito sin escribir; con la versión vieja, `VERSION_DESACTUALIZADA`. */
export function armarEditarGrupoDeSucursales({ transacciones, reglas }: DependenciasDeGrupos) {
  return async function editarGrupoDeSucursales(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarGrupo,
  ): Promise<R<Readonly<{ yaEstaba: boolean }>>> {
    const { empresaId } = contexto;
    const resultado = await transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<Readonly<{ yaEstaba: boolean }>>> => {
        const persona = await prepararCaso(
          tx,
          contexto,
          reglas,
          DECLARACIONES_DE_GRUPOS.editarGrupoDeSucursales.accion,
        );
        if (!persona.ok) return persona;
        const grupo = grupoValido(entrada.nombre, entrada.sucursalIds);
        if (!grupo.ok) return grupo;
        const { nombre, sucursalIds } = grupo.valor;
        const actual = await tx.grupos.bloquear(empresaId, entrada.grupoId);
        if (actual === null || !actual.activo) return err("GRUPO_NO_ENCONTRADO");
        const validas = await comprobarSucursales(tx, contexto, sucursalIds, actual.sucursalIds);
        if (!validas.ok) return validas;
        if (actual.nombre === nombre && mismasSucursales(actual.sucursalIds, sucursalIds)) {
          return ok({ yaEstaba: true });
        }
        const guardado = await tx.grupos.guardar(empresaId, actual.id, entrada.versionEsperada, {
          nombre,
          activo: true,
        });
        if (!guardado) return err("VERSION_DESACTUALIZADA");
        await tx.grupos.fijarSucursales(empresaId, actual.id, sucursalIds);
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: persona.valor,
          accion: "GRUPO_DE_SUCURSALES_EDITADO",
          entidad: "grupo_de_sucursales",
          entidadId: actual.id,
          antes: { nombre: actual.nombre, sucursales: actual.sucursalIds.join(",") },
          despues: { nombre, sucursales: sucursalIds.join(",") },
        });
        return ok({ yaEstaba: false });
      },
    );
    return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
  };
}

export type EntradaDeDarDeBajaGrupo = Readonly<{ grupoId: string; versionEsperada: number }>;

/** Dar de baja (`sucursales.editar`, baja lógica; las tarifas vinculadas no cambian). Repetirlo devuelve `yaEstaba`. */
export function armarDarDeBajaGrupoDeSucursales({ transacciones, reglas }: DependenciasDeGrupos) {
  return async function darDeBajaGrupoDeSucursales(
    contexto: ContextoOperativo,
    entrada: EntradaDeDarDeBajaGrupo,
  ): Promise<R<Readonly<{ yaEstaba: boolean }>>> {
    const { empresaId } = contexto;
    const resultado = await transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<Readonly<{ yaEstaba: boolean }>>> => {
        const persona = await prepararCaso(
          tx,
          contexto,
          reglas,
          DECLARACIONES_DE_GRUPOS.darDeBajaGrupoDeSucursales.accion,
        );
        if (!persona.ok) return persona;
        const actual = await tx.grupos.bloquear(empresaId, entrada.grupoId);
        if (actual === null) return err("GRUPO_NO_ENCONTRADO");
        const validas = await comprobarSucursales(tx, contexto, [], actual.sucursalIds);
        if (!validas.ok) return validas;
        if (!actual.activo) return ok({ yaEstaba: true });
        const guardado = await tx.grupos.guardar(empresaId, actual.id, entrada.versionEsperada, {
          nombre: actual.nombre,
          activo: false,
        });
        if (!guardado) return err("VERSION_DESACTUALIZADA");
        await tx.auditoria.registrar({
          empresaId,
          actorPersonaId: persona.valor,
          accion: "GRUPO_DE_SUCURSALES_DADO_DE_BAJA",
          entidad: "grupo_de_sucursales",
          entidadId: actual.id,
          antes: { activo: true, nombre: actual.nombre },
          despues: { activo: false },
        });
        return ok({ yaEstaba: false });
      },
    );
    return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
  };
}

export function crearCasosDeUsoDeGrupos(dependencias: DependenciasDeGrupos) {
  return {
    crearGrupoDeSucursales: armarCrearGrupoDeSucursales(dependencias),
    editarGrupoDeSucursales: armarEditarGrupoDeSucursales(dependencias),
    darDeBajaGrupoDeSucursales: armarDarDeBajaGrupoDeSucursales(dependencias),
  } satisfies Record<keyof typeof DECLARACIONES_DE_GRUPOS, unknown>;
}

export type CasosDeUsoDeGrupos = ReturnType<typeof crearCasosDeUsoDeGrupos>;
