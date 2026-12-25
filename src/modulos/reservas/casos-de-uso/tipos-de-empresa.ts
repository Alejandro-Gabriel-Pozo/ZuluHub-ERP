import type { ContextoOperativo } from "../../../contexto/contexto";
import { nombreDeTipoDeHabitacionDesdeTexto } from "../../../primitivas/texto/nombre-de-tipo-de-habitacion";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { TipoDeEmpresa } from "../persistencia/repositorio-de-tipos-de-empresa";
import { dejarConstancia, ES_UUID, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";

/**
 * La lista de tipos de habitación de la EMPRESA (plan B' de Tarifas, B1): solo nombres, con el guard `tipos_de_empresa.editar` (delegable). No exige alcance sobre todas las sucursales
 * (DEC-RES-086): crear es libre; renombrar y dar de baja se rechazan si lo usa alguna sucursal fuera del alcance de quien pide, porque les cambiaría el dato a otros.
 * El nombre se valida con la misma regla que el del tipo de una sucursal.
 */
type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

/**
 * Todas las sucursales que lo usan tienen que estar en el alcance de quien actúa (también las de un tipo dado de baja). Se llama con el tipo de la empresa tomado: una asignación a la vez
 * espera, o aborta a una de las dos por serialización y el reintento la ve.
 */
async function exigirAlcanceSobreQuienesLoUsan(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  tipoDeEmpresaId: string,
): Promise<Resultado<null, "SUCURSAL_FUERA_DE_ALCANCE">> {
  const usan = await tx.tiposDeEmpresa.sucursalesQueLoUsan(contexto.empresaId, tipoDeEmpresaId);
  for (const sucursal of usan) {
    const dentro = await exigirLaSucursal(tx, contexto, sucursal);
    if (!dentro.ok) return dentro;
  }
  return ok(null);
}

export type EntradaDeCrearTipoDeEmpresa = Readonly<{
  /** Lo genera la pantalla por intento: es el id y la clave de idempotencia del alta. */
  id: string;
  nombre: string;
}>;
export type SalidaDeCrearTipoDeEmpresa = Readonly<{ tipo: TipoDeEmpresa; yaExistia: boolean }>;

/** Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo id y nombre devuelven lo creado sin escribir ni auditar; el mismo id con otro nombre es `CLAVE_REUTILIZADA`. Dos altas a la vez con el mismo nombre dejan una. */
export function armarCrearTipoDeEmpresa(dependencias: DependenciasDeReservas) {
  return async function crearTipoDeEmpresa(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearTipoDeEmpresa,
  ): Promise<R<SalidaDeCrearTipoDeEmpresa>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id)) return err("IDENTIFICADOR_INVALIDO");
    const nombre = nombreDeTipoDeHabitacionDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearTipoDeEmpresa>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "tipos_de_empresa.editar",
          );
          if (!previo.ok) return previo;
          const yaCreado = async (): Promise<R<SalidaDeCrearTipoDeEmpresa> | null> => {
            const existente = await tx.tiposDeEmpresa.porId(empresaId, entrada.id);
            if (existente === null) return null;
            return existente.nombre === nombre.valor
              ? ok({ tipo: existente, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          };
          const repetido = await yaCreado();
          if (repetido !== null) return repetido;
          const creado = await tx.tiposDeEmpresa.insertar(empresaId, {
            id: entrada.id,
            nombre: nombre.valor,
            dadoDeAltaEn: contexto.ahora,
            creadoPor: previo.valor.persona,
          });
          if (creado === undefined) {
            return (await yaCreado()) ?? err("TIPO_DE_EMPRESA_YA_EXISTE");
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "TIPO_DE_EMPRESA_CREADO",
            entidad: "tipo_de_habitacion_de_empresa",
            entidadId: creado.id,
            despues: { nombre: creado.nombre },
          });
          return ok({ tipo: creado, yaExistia: false });
        },
      ),
      ["TIPO_DE_EMPRESA_YA_EXISTE", "NOMBRE_INVALIDO"],
    );
  };
}

export type EntradaDeEditarTipoDeEmpresa = Readonly<{
  tipoDeEmpresaId: string;
  versionEsperada: number;
  nombre: string;
}>;
export type SalidaDeCambioDeTipoDeEmpresa = Readonly<{ tipo: TipoDeEmpresa; yaEstaba: boolean }>;

/** Renombrar, por id y versión. Repetición (`SIN_CAMBIOS`): pedir el nombre que ya tiene no escribe, aunque la versión sea vieja. Uno dado de baja no se renombra. */
export function armarEditarTipoDeEmpresa(dependencias: DependenciasDeReservas) {
  return async function editarTipoDeEmpresa(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarTipoDeEmpresa,
  ): Promise<R<SalidaDeCambioDeTipoDeEmpresa>> {
    if (!ES_UUID.test(entrada.tipoDeEmpresaId)) return err("IDENTIFICADOR_INVALIDO");
    const nombre = nombreDeTipoDeHabitacionDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCambioDeTipoDeEmpresa>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "tipos_de_empresa.editar",
          );
          if (!previo.ok) return previo;
          const tipo = await tx.tiposDeEmpresa.bloquear(
            contexto.empresaId,
            entrada.tipoDeEmpresaId,
          );
          if (tipo === null) return err("TIPO_DE_EMPRESA_NO_ENCONTRADO");
          if (!tipo.activo) return err("TIPO_DE_EMPRESA_INACTIVO");
          if (tipo.nombre === nombre.valor) return ok({ tipo, yaEstaba: true });
          const alcance = await exigirAlcanceSobreQuienesLoUsan(tx, contexto, tipo.id);
          if (!alcance.ok) return alcance;
          if (tipo.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          const cambiado = await tx.tiposDeEmpresa.cambiar(
            contexto.empresaId,
            tipo.id,
            tipo.version,
            { nombre: nombre.valor },
          );
          if (cambiado === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "TIPO_DE_EMPRESA_EDITADO",
            entidad: "tipo_de_habitacion_de_empresa",
            entidadId: tipo.id,
            antes: { nombre: tipo.nombre },
            despues: { nombre: cambiado.nombre },
          });
          return ok({ tipo: cambiado, yaEstaba: false });
        },
      ),
      ["TIPO_DE_EMPRESA_YA_EXISTE", "NOMBRE_INVALIDO"],
    );
  };
}

export type EntradaDeDarDeBajaTipoDeEmpresa = Readonly<{
  tipoDeEmpresaId: string;
  versionEsperada: number;
}>;

/** Dar de baja (desactivar). Se rechaza si algún tipo de sucursal lo usa (`TIPO_DE_EMPRESA_EN_USO`; si la sucursal que lo usa está fuera del alcance, `SUCURSAL_FUERA_DE_ALCANCE`). Repetición (`YA_ESTABA`): ya dado de baja es éxito sin escribir. */
export function armarDarDeBajaTipoDeEmpresa(dependencias: DependenciasDeReservas) {
  return async function darDeBajaTipoDeEmpresa(
    contexto: ContextoOperativo,
    entrada: EntradaDeDarDeBajaTipoDeEmpresa,
  ): Promise<R<SalidaDeCambioDeTipoDeEmpresa>> {
    if (!ES_UUID.test(entrada.tipoDeEmpresaId)) return err("IDENTIFICADOR_INVALIDO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCambioDeTipoDeEmpresa>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "tipos_de_empresa.editar",
          );
          if (!previo.ok) return previo;
          const tipo = await tx.tiposDeEmpresa.bloquear(
            contexto.empresaId,
            entrada.tipoDeEmpresaId,
          );
          if (tipo === null) return err("TIPO_DE_EMPRESA_NO_ENCONTRADO");
          if (!tipo.activo) return ok({ tipo, yaEstaba: true });
          const alcance = await exigirAlcanceSobreQuienesLoUsan(tx, contexto, tipo.id);
          if (!alcance.ok) return alcance;
          if (tipo.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          if (await tx.tiposDeEmpresa.enUso(contexto.empresaId, tipo.id)) {
            return err("TIPO_DE_EMPRESA_EN_USO");
          }
          const cambiado = await tx.tiposDeEmpresa.cambiar(
            contexto.empresaId,
            tipo.id,
            tipo.version,
            { activo: false },
          );
          if (cambiado === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "TIPO_DE_EMPRESA_DADO_DE_BAJA",
            entidad: "tipo_de_habitacion_de_empresa",
            entidadId: tipo.id,
            antes: { activo: true },
            despues: { activo: false },
          });
          return ok({ tipo: cambiado, yaEstaba: false });
        },
      ),
      ["TIPO_DE_EMPRESA_EN_USO"],
    );
  };
}
