import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { nombreDeHabitacionDesdeTexto } from "../../../primitivas/texto/nombre-de-habitacion";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  horaDelModulo,
  HORA_DE_ENTRADA_POR_DEFECTO,
  HORA_DE_SALIDA_POR_DEFECTO,
} from "../dominio/habitaciones";
import type { Habitacion, TipoDeLaHabitacion } from "../persistencia/repositorio-de-habitaciones";
import { dejarConstancia, ES_UUID, exigirLaSucursal, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

/** El tipo que se va a asignar: de la empresa, de la MISMA sucursal que la habitación y activo. Tomado `FOR SHARE`: quien lo desactiva a la vez espera. */
export async function tipoParaAsignar(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  tipoId: string,
  sucursalId: string,
): Promise<R<null>> {
  const tipo = await tx.tiposDeHabitacion.bloquearCompartido(contexto.empresaId, tipoId);
  if (tipo === null || tipo.sucursalId !== sucursalId) return err("TIPO_NO_ENCONTRADO");
  if (!tipo.activa) return err("TIPO_INACTIVO");
  return ok(null);
}

/** La habitación tomada `FOR UPDATE` y con su sucursal en el alcance de quien actúa. */
export async function habitacionBloqueada(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  habitacionId: string,
): Promise<R<Habitacion>> {
  const habitacion = await tx.habitaciones.bloquear(contexto.empresaId, habitacionId);
  if (habitacion === null) return err("HABITACION_NO_ENCONTRADA");
  const alcance = await exigirLaSucursal(tx, contexto, habitacion.sucursalId);
  if (!alcance.ok) return alcance;
  return ok(habitacion);
}

export type EntradaDeCrearHabitacion = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la habitación y la clave de idempotencia del alta. */
  id: string;
  sucursalId: string;
  nombre: string;
  tipoId: string;
  /** `HH:MM`; sin dato, las del hotel por defecto (14:00 y 10:00). */
  horaEntrada?: string | undefined;
  horaSalida?: string | undefined;
}>;
export type SalidaDeCrearHabitacion = Readonly<{
  habitacion: Habitacion;
  tipo: TipoDeLaHabitacion;
  yaExistia: boolean;
}>;

/**
 * Crear una habitación (guard `habitaciones.crear`; la sucursal en el alcance): nombre (único en la sucursal sin distinguir mayúsculas; puede ser solo un número), su tipo (de la
 * misma sucursal y activo) y sus horas de entrada y salida. Se ofrece desde hoy y su tipo rige desde hoy; la habitación y su tipo entran juntos (la base no confirma una habitación
 * sin tipo). Repetición (`CLAVE_DE_IDEMPOTENCIA`, el id que manda la pantalla): el mismo pedido devuelve la habitación ya creada (`yaExistia`) sin escribir ni auditar; el mismo id
 * con otro contenido es `CLAVE_REUTILIZADA`. Concurrencia: dos altas a la vez con el mismo nombre dejan UNA habitación; la otra recibe `HABITACION_YA_EXISTE`.
 */
export function armarCrearHabitacion(dependencias: DependenciasDeReservas) {
  return async function crearHabitacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeCrearHabitacion,
  ): Promise<R<SalidaDeCrearHabitacion>> {
    const { empresaId } = contexto;
    if (
      !ES_UUID.test(entrada.id) ||
      !ES_UUID.test(entrada.sucursalId) ||
      !ES_UUID.test(entrada.tipoId)
    ) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const nombre = nombreDeHabitacionDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    const entra = horaDelModulo(entrada.horaEntrada ?? HORA_DE_ENTRADA_POR_DEFECTO);
    if (!entra.ok) return entra;
    const sale = horaDelModulo(entrada.horaSalida ?? HORA_DE_SALIDA_POR_DEFECTO);
    if (!sale.ok) return sale;
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCrearHabitacion>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "habitaciones.crear",
          );
          if (!previo.ok) return previo;
          const alcance = await exigirLaSucursal(tx, contexto, entrada.sucursalId);
          if (!alcance.ok) return alcance;
          const yaCreada = async (): Promise<R<SalidaDeCrearHabitacion> | null> => {
            const existente = await tx.habitaciones.porId(empresaId, entrada.id);
            if (existente === null) return null;
            const primera = (await tx.habitaciones.tipos(empresaId, existente.id))[0];
            const igual =
              primera !== undefined &&
              existente.sucursalId === entrada.sucursalId &&
              existente.nombre === nombre.valor &&
              existente.horaEntrada === entra.valor &&
              existente.horaSalida === sale.valor &&
              primera.tipoId === entrada.tipoId;
            return igual
              ? ok({ habitacion: existente, tipo: primera, yaExistia: true })
              : err("CLAVE_REUTILIZADA");
          };
          const repetido = await yaCreada();
          if (repetido !== null) return repetido;
          const tipo = await tipoParaAsignar(tx, contexto, entrada.tipoId, entrada.sucursalId);
          if (!tipo.ok) return tipo;
          const creada = await tx.habitaciones.insertar(empresaId, {
            id: entrada.id,
            sucursalId: entrada.sucursalId,
            nombre: nombre.valor,
            horaEntrada: entra.valor,
            horaSalida: sale.valor,
            activoDesde: hoy.valor,
            creadoPor: previo.valor.persona,
            dadoDeAltaEn: contexto.ahora,
          });
          if (creada === undefined) {
            // No escribió: la otra alta con ese id ganó (se lee lo hecho) o el nombre ya lo usa otra habitación de la sucursal.
            return (await yaCreada()) ?? err("HABITACION_YA_EXISTE");
          }
          const asignada = await tx.habitaciones.asignarTipo(empresaId, {
            id: undefined,
            sucursalId: creada.sucursalId,
            habitacionId: creada.id,
            tipoId: entrada.tipoId,
            vigenteDesde: hoy.valor,
            asignadaEn: contexto.ahora,
            asignadaPor: previo.valor.persona,
          });
          // Una habitación recién creada no tiene tipos: si no escribió, es un estado imposible y no se confirma nada.
          if (asignada === undefined)
            throw new Error("el tipo inicial de la habitación no se guardó");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "HABITACION_CREADA",
            entidad: "habitacion",
            entidadId: creada.id,
            despues: {
              sucursalId: creada.sucursalId,
              nombre: creada.nombre,
              tipoId: asignada.tipoId,
              horaEntrada: creada.horaEntrada,
              horaSalida: creada.horaSalida,
              activoDesde: creada.activoDesde,
            },
          });
          return ok({ habitacion: creada, tipo: asignada, yaExistia: false });
        },
      ),
      [
        "HABITACION_YA_EXISTE",
        "SUCURSAL_NO_ENCONTRADA",
        "TIPO_NO_ENCONTRADO",
        "TIPO_INACTIVO",
        "NOMBRE_INVALIDO",
      ],
    );
  };
}

export type EntradaDeEditarHabitacion = Readonly<{
  habitacionId: string;
  versionEsperada: number;
  nombre: string;
  horaEntrada: string;
  horaSalida: string;
}>;
export type SalidaDeCambioDeHabitacion = Readonly<{ habitacion: Habitacion; yaEstaba: boolean }>;

/**
 * Editar el nombre y las horas de entrada y salida de una habitación (guard `habitaciones.editar`; la sucursal de la habitación en el alcance). Con la versión esperada. Repetición
 * (`SIN_CAMBIOS`): pedir lo que ya tiene devuelve lo vigente aunque la versión sea vieja, sin escribir ni auditar.
 */
export function armarEditarHabitacion(dependencias: DependenciasDeReservas) {
  return async function editarHabitacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeEditarHabitacion,
  ): Promise<R<SalidaDeCambioDeHabitacion>> {
    if (!ES_UUID.test(entrada.habitacionId)) return err("IDENTIFICADOR_INVALIDO");
    const nombre = nombreDeHabitacionDesdeTexto(entrada.nombre);
    if (!nombre.ok) return err("NOMBRE_INVALIDO");
    const entra = horaDelModulo(entrada.horaEntrada);
    if (!entra.ok) return entra;
    const sale = horaDelModulo(entrada.horaSalida);
    if (!sale.ok) return sale;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCambioDeHabitacion>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "habitaciones.editar",
          );
          if (!previo.ok) return previo;
          const actual = await habitacionBloqueada(tx, contexto, entrada.habitacionId);
          if (!actual.ok) return actual;
          const h = actual.valor;
          if (
            h.nombre === nombre.valor &&
            h.horaEntrada === entra.valor &&
            h.horaSalida === sale.valor
          ) {
            return ok({ habitacion: h, yaEstaba: true });
          }
          if (h.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          const cambiada = await tx.habitaciones.cambiar(contexto.empresaId, h.id, h.version, {
            nombre: nombre.valor,
            horaEntrada: entra.valor,
            horaSalida: sale.valor,
          });
          if (cambiada === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "HABITACION_EDITADA",
            entidad: "habitacion",
            entidadId: h.id,
            antes: { nombre: h.nombre, horaEntrada: h.horaEntrada, horaSalida: h.horaSalida },
            despues: {
              nombre: cambiada.nombre,
              horaEntrada: cambiada.horaEntrada,
              horaSalida: cambiada.horaSalida,
            },
          });
          return ok({ habitacion: cambiada, yaEstaba: false });
        },
      ),
      ["HABITACION_YA_EXISTE", "NOMBRE_INVALIDO"],
    );
  };
}
