import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { fechaDelModulo } from "../dominio/habitaciones";
import { vigenteYProxima } from "../dominio/vigencia";
import type { TipoDeLaHabitacion } from "../persistencia/repositorio-de-habitaciones";
import { dejarConstancia, ES_UUID, hoyDelPedido, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { traducirErrores } from "./traducir";
import {
  habitacionBloqueada,
  tipoParaAsignar,
  type SalidaDeCambioDeHabitacion,
} from "./habitaciones";

/** Los cambios de una habitación que llevan día (DEC-RES-017): cambiar de tipo, dar de baja y reactivar. */
type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeMoverDeTipo = Readonly<{
  /** Lo genera la pantalla por intento: es el id del cambio y la clave de idempotencia. */
  id: string;
  habitacionId: string;
  tipoId: string;
  vigenteDesde: string;
}>;
export type SalidaDeMoverDeTipo = Readonly<{ tipo: TipoDeLaHabitacion; yaExistia: boolean }>;

/**
 * Cambiar el tipo de una habitación desde un día (guard `habitaciones.editar`; la sucursal de la habitación en el alcance): se agrega una asignación con su día; la anterior rige
 * hasta entonces. El tipo nuevo es de la misma sucursal y está activo. SUPUESTO (DEC-RES-017): el día es hoy o después y no antes del alta de la habitación (`FECHA_EN_EL_PASADO`).
 * Si ese día ya rige ese mismo tipo, o ya hay un cambio cargado para ese día, `TIPO_YA_ASIGNADO`. La habitación se toma `FOR UPDATE`: dos cambios a la vez se serializan.
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`, el id que manda la pantalla): el mismo pedido devuelve el cambio ya cargado (`yaExistia`) sin escribir ni auditar; el mismo id con otro
 * contenido es `CLAVE_REUTILIZADA`.
 */
export function armarMoverHabitacionDeTipo(dependencias: DependenciasDeReservas) {
  return async function moverHabitacionDeTipo(
    contexto: ContextoOperativo,
    entrada: EntradaDeMoverDeTipo,
  ): Promise<R<SalidaDeMoverDeTipo>> {
    const { empresaId } = contexto;
    if (
      !ES_UUID.test(entrada.id) ||
      !ES_UUID.test(entrada.habitacionId) ||
      !ES_UUID.test(entrada.tipoId)
    ) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const desde = fechaDelModulo(entrada.vigenteDesde);
    if (!desde.ok) return desde;
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    if (desde.valor < hoy.valor) return err("FECHA_EN_EL_PASADO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeMoverDeTipo>> => {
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
          const yaCargado = async (): Promise<R<SalidaDeMoverDeTipo> | null> => {
            const existente = await tx.habitaciones.asignacionPorId(empresaId, entrada.id);
            if (existente === null) return null;
            const igual =
              existente.habitacionId === entrada.habitacionId &&
              existente.tipoId === entrada.tipoId &&
              existente.vigenteDesde === desde.valor;
            return igual ? ok({ tipo: existente, yaExistia: true }) : err("CLAVE_REUTILIZADA");
          };
          const repetido = await yaCargado();
          if (repetido !== null) return repetido;
          if (desde.valor < h.activoDesde) return err("FECHA_EN_EL_PASADO");
          const asignaciones = await tx.habitaciones.tipos(empresaId, h.id);
          const { vigente } = vigenteYProxima(asignaciones, desde.valor);
          if (vigente?.tipoId === entrada.tipoId) return err("TIPO_YA_ASIGNADO");
          const tipo = await tipoParaAsignar(tx, contexto, entrada.tipoId, h.sucursalId);
          if (!tipo.ok) return tipo;
          const asignada = await tx.habitaciones.asignarTipo(empresaId, {
            id: entrada.id,
            sucursalId: h.sucursalId,
            habitacionId: h.id,
            tipoId: entrada.tipoId,
            vigenteDesde: desde.valor,
            asignadaEn: contexto.ahora,
            asignadaPor: previo.valor.persona,
          });
          if (asignada === undefined) return (await yaCargado()) ?? err("TIPO_YA_ASIGNADO");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "HABITACION_CAMBIADA_DE_TIPO",
            entidad: "habitacion",
            entidadId: h.id,
            antes: { tipoId: vigente?.tipoId ?? null },
            despues: { tipoId: asignada.tipoId, desde: asignada.vigenteDesde },
          });
          return ok({ tipo: asignada, yaExistia: false });
        },
      ),
      ["TIPO_YA_ASIGNADO", "TIPO_NO_ENCONTRADO", "TIPO_INACTIVO"],
    );
  };
}

export type EntradaDeDarDeBaja = Readonly<{
  habitacionId: string;
  versionEsperada: number;
  /** El primer día que la habitación ya no se ofrece. */
  desde: string;
}>;

/**
 * Dar de baja una habitación desde un día (guard `habitaciones.dar_de_baja`; la sucursal en el alcance): no se borra; desde ese día no se ofrece. SUPUESTO (DEC-RES-017): el día
 * es hoy o después (`FECHA_EN_EL_PASADO`) y posterior al alta (la base lo exige: `FECHA_INVALIDA`). Las reservas que la habitación tenga después de ese día las mira un tramo
 * posterior (hoy no hay reservas). Repetición (`YA_ESTABA`): una habitación que ya tiene baja devuelve lo vigente sin escribir ni auditar, aunque el día pedido sea otro (para
 * mover el día de baja, se la reactiva y se la vuelve a dar de baja).
 */
export function armarDarDeBajaHabitacion(dependencias: DependenciasDeReservas) {
  return async function darDeBajaHabitacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeDarDeBaja,
  ): Promise<R<SalidaDeCambioDeHabitacion>> {
    if (!ES_UUID.test(entrada.habitacionId)) return err("IDENTIFICADOR_INVALIDO");
    const desde = fechaDelModulo(entrada.desde);
    if (!desde.ok) return desde;
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    if (desde.valor < hoy.valor) return err("FECHA_EN_EL_PASADO");
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCambioDeHabitacion>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "habitaciones.dar_de_baja",
          );
          if (!previo.ok) return previo;
          const actual = await habitacionBloqueada(tx, contexto, entrada.habitacionId);
          if (!actual.ok) return actual;
          const h = actual.valor;
          if (h.inactivoDesde !== null) return ok({ habitacion: h, yaEstaba: true });
          if (h.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          if (desde.valor <= h.activoDesde) return err("FECHA_INVALIDA");
          const cambiada = await tx.habitaciones.cambiarBaja(
            contexto.empresaId,
            h.id,
            h.version,
            desde.valor,
          );
          if (cambiada === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "HABITACION_DADA_DE_BAJA",
            entidad: "habitacion",
            entidadId: h.id,
            antes: { inactivoDesde: null },
            despues: { inactivoDesde: cambiada.inactivoDesde },
          });
          return ok({ habitacion: cambiada, yaEstaba: false });
        },
      ),
      ["FECHA_INVALIDA"],
    );
  };
}

export type EntradaDeReactivarHabitacion = Readonly<{
  habitacionId: string;
  versionEsperada: number;
}>;

/**
 * Reactivar una habitación dada de baja (guard `habitaciones.reactivar`; la sucursal en el alcance): se quita el día de baja. Su tipo de hoy y los programados tienen que estar
 * activos (`TIPO_INACTIVO`): primero se la cambia a un tipo activo. Los tipos se toman `FOR SHARE`: reactivar y desactivar el tipo a la vez se serializan. Repetición
 * (`YA_ESTABA`): una habitación sin baja devuelve lo vigente sin escribir ni auditar.
 */
export function armarReactivarHabitacion(dependencias: DependenciasDeReservas) {
  return async function reactivarHabitacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeReactivarHabitacion,
  ): Promise<R<SalidaDeCambioDeHabitacion>> {
    if (!ES_UUID.test(entrada.habitacionId)) return err("IDENTIFICADOR_INVALIDO");
    const hoy = hoyDelPedido(contexto);
    if (!hoy.ok) return hoy;
    return dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeCambioDeHabitacion>> => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          "habitaciones.reactivar",
        );
        if (!previo.ok) return previo;
        const actual = await habitacionBloqueada(tx, contexto, entrada.habitacionId);
        if (!actual.ok) return actual;
        const h = actual.valor;
        if (h.inactivoDesde === null) return ok({ habitacion: h, yaEstaba: true });
        if (h.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
        const asignaciones = await tx.habitaciones.tipos(contexto.empresaId, h.id);
        const { vigente } = vigenteYProxima(asignaciones, hoy.valor);
        const tipos = new Set(
          asignaciones
            .filter((a) => a === vigente || a.vigenteDesde > hoy.valor)
            .map((a) => a.tipoId),
        );
        for (const tipoId of [...tipos].sort()) {
          const tipo = await tipoParaAsignar(tx, contexto, tipoId, h.sucursalId);
          if (!tipo.ok) return tipo;
        }
        const cambiada = await tx.habitaciones.cambiarBaja(
          contexto.empresaId,
          h.id,
          h.version,
          null,
        );
        if (cambiada === null) return err("VERSION_DESACTUALIZADA");
        await dejarConstancia(tx, contexto, previo.valor.persona, {
          accion: "HABITACION_REACTIVADA",
          entidad: "habitacion",
          entidadId: h.id,
          antes: { inactivoDesde: h.inactivoDesde },
          despues: { inactivoDesde: null },
        });
        return ok({ habitacion: cambiada, yaEstaba: false });
      },
    );
  };
}
