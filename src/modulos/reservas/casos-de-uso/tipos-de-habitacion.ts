import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { nombreDeTipoDeHabitacionDesdeTexto } from "../../../primitivas/texto/nombre-de-tipo-de-habitacion";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  capacidadValida,
  esEncuadreDeTipo,
  fechaDelModulo,
  mismaCapacidad,
  type Capacidad,
  type EncuadreDeTipo,
} from "../dominio/habitaciones";
import type { CapacidadVigente, TipoDeHabitacion } from "../persistencia/repositorio-de-tipos";
import { dejarConstancia, ES_UUID, exigirLaSucursal, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeCrearTipo = Readonly<{
  /** Lo genera la pantalla por intento: es el id del tipo y la clave de idempotencia del alta. */
  id: string;
  sucursalId: string;
  nombre: string;
  encuadre: string;
  capacidad: Capacidad;
}>;
export type SalidaDeCrearTipo = Readonly<{
  tipo: TipoDeHabitacion;
  capacidad: CapacidadVigente;
  yaExistia: boolean;
}>;

const constanciaDeCapacidad = (c: Capacidad) => ({ ...c });

/**
 * Crear un tipo de habitación (guard `tipos_de_habitacion.crear`; la sucursal en el alcance de quien lo crea): nombre (único en la sucursal sin distinguir mayúsculas), encuadre
 * (hospedaje o locación) y su capacidad, que rige desde hoy. El tipo y su capacidad entran juntos (la base no confirma un tipo sin capacidad).
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`, el id que manda la pantalla): el MISMO pedido otra vez devuelve el tipo ya creado (`yaExistia`) sin escribir ni auditar; el mismo id con otro
 * contenido es `CLAVE_REUTILIZADA`. Concurrencia: dos altas a la vez con el mismo nombre dejan UN tipo (`INSERT ... ON CONFLICT DO NOTHING` sobre las únicas de la base); la otra recibe
 * `TIPO_YA_EXISTE`. Todo (tipo, capacidad y auditoría) en UNA transacción.
 */
export function armarCrearTipoDeHabitacion(dependencias: DependenciasDeReservas) {
  return async function crearTipoDeHabitacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearTipo,
  ): Promise<R<SalidaDeCrearTipo>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.sucursalId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const nombre = nombreDeTipoDeHabitacionDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    if (!esEncuadreDeTipo(entrada.encuadre)) return err("ENCUADRE_INVALIDO");
    const encuadre: EncuadreDeTipo = entrada.encuadre;
    const capacidad = capacidadValida(entrada.capacidad);
    if (!capacidad.ok) return capacidad;
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearTipo>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "tipos_de_habitacion.crear",
          );
          if (!previo.ok) return previo;
          const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
          if (!alcance.ok) return alcance;
          const yaCreado = async (): Promise<R<SalidaDeCrearTipo> | null> => {
            const existente = await tx.tiposDeHabitacion.porId(empresaId, entrada.id);
            if (existente === null) return null;
            const primera = (await tx.tiposDeHabitacion.capacidades(empresaId, existente.id))[0];
            const igual =
              primera !== undefined &&
              existente.sucursalId === entrada.sucursalId &&
              existente.nombre === nombre.valor &&
              existente.encuadre === encuadre &&
              mismaCapacidad(primera.capacidad, capacidad.valor);
            return igual
              ? ok({ tipo: existente, capacidad: primera, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          };
          const repetido = await yaCreado();
          if (repetido !== null) return repetido;
          const creado = await tx.tiposDeHabitacion.insertar(empresaId, {
            id: entrada.id,
            sucursalId: entrada.sucursalId,
            nombre: nombre.valor,
            encuadre,
            creadaEn: contexto.ahora,
            creadaPor: previo.valor.persona,
          });
          if (creado === undefined) {
            // No escribió: la otra alta con ese id ganó (se lee lo hecho) o el nombre ya lo usa otro tipo de la sucursal.
            return (await yaCreado()) ?? err("TIPO_YA_EXISTE");
          }
          const cargada = await tx.tiposDeHabitacion.insertarCapacidad(empresaId, {
            id: undefined,
            tipoId: creado.id,
            vigenteDesde: hoy.valor,
            capacidad: capacidad.valor,
            cargadaEn: contexto.ahora,
            cargadaPor: previo.valor.persona,
          });
          // Un tipo recién creado no tiene capacidades: si no escribió, es un estado imposible y no se confirma nada.
          if (cargada === undefined) throw new Error("la capacidad inicial del tipo no se guardó");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "TIPO_DE_HABITACION_CREADO",
            entidad: "tipo_de_habitacion",
            entidadId: creado.id,
            despues: {
              sucursalId: creado.sucursalId,
              nombre: creado.nombre,
              encuadre: creado.encuadre,
              capacidad: constanciaDeCapacidad(cargada.capacidad),
              capacidadDesde: cargada.vigenteDesde,
            },
          });
          return ok({ tipo: creado, capacidad: cargada, yaExistia: false });
        },
      ),
      ["TIPO_YA_EXISTE", "SUCURSAL_NO_ENCONTRADA", "NOMBRE_INVALIDO"],
    );
  };
}

export type EntradaDeEditarTipo = Readonly<{
  tipoId: string;
  versionEsperada: number;
  nombre: string;
  encuadre: string;
  /** A qué tipo de la empresa corresponde; `null` lo deja sin asignar; sin el dato no se cambia. */
  tipoDeEmpresaId?: string | null | undefined;
}>;
export type SalidaDeCambioDeTipo = Readonly<{ tipo: TipoDeHabitacion; yaEstaba: boolean }>;

/** El tipo tomado `FOR UPDATE` y con su sucursal en el alcance de quien actúa. */
export async function tipoBloqueado(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  tipoId: string,
): Promise<R<TipoDeHabitacion>> {
  const tipo = await tx.tiposDeHabitacion.bloquear(contexto.empresaId, tipoId);
  if (tipo === null) return err("TIPO_NO_ENCONTRADO");
  const alcance = await exigirLaSucursal(tx, contexto, tipo.sucursalId);
  if (!alcance.ok) return alcance;
  return ok(tipo);
}

/**
 * Editar el nombre, el encuadre y a qué tipo de la empresa corresponde un tipo (guard `tipos_de_habitacion.editar`; la sucursal del tipo en el alcance). Con la versión esperada (`VERSION_DESACTUALIZADA` si otro lo
 * cambió antes). Repetición (`SIN_CAMBIOS`): pedir lo que ya tiene devuelve lo vigente aunque la versión sea vieja, sin escribir ni auditar.
 */
export function armarEditarTipoDeHabitacion(dependencias: DependenciasDeReservas) {
  return async function editarTipoDeHabitacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarTipo,
  ): Promise<R<SalidaDeCambioDeTipo>> {
    if (!ES_UUID.test(entrada.tipoId)) return err("IDENTIFICADOR_INVALIDO");
    const nombre = nombreDeTipoDeHabitacionDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    if (!esEncuadreDeTipo(entrada.encuadre)) return err("ENCUADRE_INVALIDO");
    const encuadre: EncuadreDeTipo = entrada.encuadre;
    const pedidoDeEmpresa = entrada.tipoDeEmpresaId;
    if (typeof pedidoDeEmpresa === "string" && !ES_UUID.test(pedidoDeEmpresa)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCambioDeTipo>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "tipos_de_habitacion.editar",
          );
          if (!previo.ok) return previo;
          const actual = await tipoBloqueado(tx, contexto, entrada.tipoId);
          if (!actual.ok) return actual;
          const tipo = actual.valor;
          const tipoDeEmpresaId =
            pedidoDeEmpresa === undefined ? tipo.tipoDeEmpresaId : pedidoDeEmpresa;
          if (
            tipo.nombre === nombre.valor &&
            tipo.encuadre === encuadre &&
            tipo.tipoDeEmpresaId === tipoDeEmpresaId
          ) {
            return ok({ tipo, yaEstaba: true });
          }
          if (tipo.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          if (tipoDeEmpresaId !== null && tipoDeEmpresaId !== tipo.tipoDeEmpresaId) {
            // Tomado FOR SHARE: quien lo da de baja a la vez espera (y la base lo vuelve a comprobar).
            const deEmpresa = await tx.tiposDeEmpresa.bloquearCompartido(
              contexto.empresaId,
              tipoDeEmpresaId,
            );
            if (deEmpresa === null) return err("TIPO_DE_EMPRESA_NO_ENCONTRADO");
            if (!deEmpresa.activo) return err("TIPO_DE_EMPRESA_INACTIVO");
          }
          const cambiado = await tx.tiposDeHabitacion.cambiar(
            contexto.empresaId,
            tipo.id,
            tipo.version,
            { nombre: nombre.valor, encuadre, tipoDeEmpresaId },
          );
          if (cambiado === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "TIPO_DE_HABITACION_EDITADO",
            entidad: "tipo_de_habitacion",
            entidadId: tipo.id,
            antes: {
              nombre: tipo.nombre,
              encuadre: tipo.encuadre,
              tipoDeEmpresaId: tipo.tipoDeEmpresaId,
            },
            despues: {
              nombre: cambiado.nombre,
              encuadre: cambiado.encuadre,
              tipoDeEmpresaId: cambiado.tipoDeEmpresaId,
            },
          });
          return ok({ tipo: cambiado, yaEstaba: false });
        },
      ),
      [
        "TIPO_YA_EXISTE",
        "NOMBRE_INVALIDO",
        "TIPO_DE_EMPRESA_YA_USADO_EN_LA_SUCURSAL",
        "TIPO_DE_EMPRESA_INACTIVO",
        "TIPO_DE_EMPRESA_NO_ENCONTRADO",
        "TIPO_CON_PRECIOS_COMPARTIDOS",
      ],
    );
  };
}

export type EntradaDeCambiarCapacidad = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la capacidad nueva y la clave de idempotencia. */
  id: string;
  tipoId: string;
  vigenteDesde: string;
  capacidad: Capacidad;
}>;
export type SalidaDeCambiarCapacidad = Readonly<{
  capacidad: CapacidadVigente;
  yaExistia: boolean;
}>;

/**
 * Cambiar la capacidad de un tipo desde un día (guard `tipos_de_habitacion.editar`; la sucursal del tipo en el alcance): se agrega una capacidad nueva con su día; la anterior
 * sigue rigiendo hasta entonces y nada se reescribe. SUPUESTO (DEC-RES-017): el día es hoy o después (`FECHA_EN_EL_PASADO`): cambiar la capacidad hacia atrás cambiaría lo que
 * ya se ofreció. Un día que ya tiene capacidad cargada da `CAPACIDAD_YA_CARGADA`.
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`, el id que manda la pantalla): el mismo pedido devuelve la capacidad ya cargada (`yaExistia`) sin escribir ni auditar; el mismo id con otro
 * contenido es `CLAVE_REUTILIZADA`.
 */
export function armarCambiarCapacidadDelTipo(dependencias: DependenciasDeReservas) {
  return async function cambiarCapacidadDelTipo(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarCapacidad,
  ): Promise<R<SalidaDeCambiarCapacidad>> {
    const { empresaId } = contexto;
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.tipoId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const desde = fechaDelModulo(entrada.vigenteDesde);
    if (!desde.ok) return desde;
    const capacidad = capacidadValida(entrada.capacidad);
    if (!capacidad.ok) return capacidad;
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    if (desde.valor < hoy.valor) return err("FECHA_EN_EL_PASADO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCambiarCapacidad>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "tipos_de_habitacion.editar",
          );
          if (!previo.ok) return previo;
          const tipo = await tipoBloqueado(tx, contexto, entrada.tipoId);
          if (!tipo.ok) return tipo;
          const yaCargada = async (): Promise<R<SalidaDeCambiarCapacidad> | null> => {
            const existente = await tx.tiposDeHabitacion.capacidadPorId(empresaId, entrada.id);
            if (existente === null) return null;
            const igual =
              existente.tipoId === entrada.tipoId &&
              existente.vigenteDesde === desde.valor &&
              mismaCapacidad(existente.capacidad, capacidad.valor);
            return igual ? ok({ capacidad: existente, yaExistia: true }) : err("CLAVE_REUTILIZADA");
          };
          const repetido = await yaCargada();
          if (repetido !== null) return repetido;
          const anteriores = await tx.tiposDeHabitacion.capacidades(empresaId, entrada.tipoId);
          const cargada = await tx.tiposDeHabitacion.insertarCapacidad(empresaId, {
            id: entrada.id,
            tipoId: entrada.tipoId,
            vigenteDesde: desde.valor,
            capacidad: capacidad.valor,
            cargadaEn: contexto.ahora,
            cargadaPor: previo.valor.persona,
          });
          if (cargada === undefined) {
            return (await yaCargada()) ?? err("CAPACIDAD_YA_CARGADA");
          }
          const reemplazada = anteriores.filter((a) => a.vigenteDesde <= desde.valor).at(-1);
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "CAPACIDAD_DE_TIPO_CAMBIADA",
            entidad: "tipo_de_habitacion",
            entidadId: entrada.tipoId,
            ...(reemplazada === undefined
              ? {}
              : { antes: { capacidad: constanciaDeCapacidad(reemplazada.capacidad) } }),
            despues: {
              capacidad: constanciaDeCapacidad(cargada.capacidad),
              desde: cargada.vigenteDesde,
            },
          });
          return ok({ capacidad: cargada, yaExistia: false });
        },
      ),
      ["CAPACIDAD_YA_CARGADA", "CAPACIDAD_BAJO_ARMADOS"],
    );
  };
}
