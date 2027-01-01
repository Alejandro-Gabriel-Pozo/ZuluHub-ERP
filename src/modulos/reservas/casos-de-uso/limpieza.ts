import type { ContextoOperativo } from "../../../contexto/contexto";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { EstadoDePreparacion } from "../persistencia/repositorio-de-preparacion";
import { dejarConstancia, ES_UUID, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeReservas } from "./contrato";
import type { ErrorDeReservas } from "./errores";
import { habitacionBloqueada } from "./habitaciones";
import { exigirQueLaHabitacionAdmita } from "./armado-de-la-estadia";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeMarcarLimpieza = Readonly<{
  /** La manda la pantalla, una por intento. */
  claveIdempotencia: string;
  habitacionId: string;
  estado: EstadoDePreparacion;
  /** D-4: con qué armado quedó; solo al marcarla lista. `null`: sin especificar. */
  armadoId: string | null;
  /** El número del último cambio que veía la pantalla (0 si nunca tuvo). */
  numeroVisto: number;
}>;

export type SalidaDeMarcarLimpieza = Readonly<{
  estado: EstadoDePreparacion;
  numero: number;
  yaEstaba: boolean;
}>;

const ESTADOS: ReadonlySet<string> = new Set(["SUCIA", "EN_LIMPIEZA", "LISTA"]);

/** A qué se puede pasar a mano desde cada estado (la base impone la misma matriz). */
const DESDE: Readonly<Record<EstadoDePreparacion, readonly EstadoDePreparacion[]>> = {
  SUCIA: ["EN_LIMPIEZA", "LISTA"],
  EN_LIMPIEZA: ["LISTA", "SUCIA"],
  LISTA: ["SUCIA", "LISTA"], // LISTA de nuevo es con otro armado
};

/**
 * Marcar cómo está una habitación (guard `habitaciones.marcar_limpieza`; la sucursal de la habitación en el alcance). Con la función apagada, `LIMPIEZA_APAGADA`.
 * Repetición: la misma clave con el mismo pedido, o pedir el estado que ya tiene, devuelve `yaEstaba` sin escribir ni auditar; la misma clave con otro pedido, `CLAVE_REUTILIZADA`.
 * Concurrencia: la habitación se toma `FOR UPDATE`; si cambió desde que la pantalla la leyó (una salida en el medio), `VERSION_DESACTUALIZADA`: una limpieza vieja no tapa una salida nueva.
 */
export function armarMarcarLimpieza(dependencias: DependenciasDeReservas) {
  return async function marcarLimpieza(
    contexto: ContextoOperativo,
    entrada: EntradaDeMarcarLimpieza,
  ): Promise<R<SalidaDeMarcarLimpieza>> {
    const { armadoId, estado } = entrada;
    if (
      !ES_UUID.test(entrada.claveIdempotencia) ||
      !ES_UUID.test(entrada.habitacionId) ||
      (armadoId !== null && !ES_UUID.test(armadoId))
    ) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (!ESTADOS.has(estado) || (armadoId !== null && estado !== "LISTA")) {
      return err("TRANSICION_NO_PERMITIDA");
    }
    if (!Number.isSafeInteger(entrada.numeroVisto) || entrada.numeroVisto < 0) {
      return err("VERSION_DESACTUALIZADA");
    }
    const huella = huellaDeComando(
      "MARCAR_LIMPIEZA",
      [entrada.habitacionId, estado, armadoId ?? ""],
      [],
    );
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeMarcarLimpieza>> => {
          const { empresaId, ahora } = contexto;
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "habitaciones.marcar_limpieza",
          );
          if (!previo.ok) return previo;
          if (!(await tx.preparacion.encendida(empresaId))) return err("LIMPIEZA_APAGADA");
          const habitacion = await habitacionBloqueada(tx, contexto, entrada.habitacionId);
          if (!habitacion.ok) return habitacion;
          const h = habitacion.valor;
          const alcance = await exigirLaSucursal(tx, contexto, h.sucursalId);
          if (!alcance.ok) return alcance;
          const ultimo = await tx.preparacion.ultimo(empresaId, h.id);
          let numero = ultimo?.numero ?? 0;
          const actual = await tx.preparacion.estado(empresaId, h.id, ahora);
          const repetido = await tx.preparacion.porClave(empresaId, entrada.claveIdempotencia);
          if (repetido !== null) {
            return repetido.habitacionId === h.id && repetido.huella === huella
              ? ok({ estado: actual, numero, yaEstaba: true })
              : err("CLAVE_REUTILIZADA");
          }
          const mismoArmado = estado !== "LISTA" || (ultimo?.armadoId ?? null) === armadoId;
          if (actual === estado && mismoArmado) {
            return ok({ estado: actual, numero, yaEstaba: true });
          }
          if (numero !== entrada.numeroVisto) return err("VERSION_DESACTUALIZADA");
          if (!DESDE[actual].includes(estado)) return err("TRANSICION_NO_PERMITIDA");
          if (armadoId !== null) {
            const admite = await exigirQueLaHabitacionAdmita(tx, contexto, h.id, armadoId);
            if (!admite.ok) return admite;
          }
          let anterior = ultimo?.estado ?? null;
          const anotar = async (
            nuevo: EstadoDePreparacion,
            origen: "MANUAL" | "BLOQUEO",
            conArmado: string | null,
          ) => {
            numero += 1;
            await tx.preparacion.insertar(empresaId, {
              sucursalId: h.sucursalId,
              habitacionId: h.id,
              numero,
              estadoAnterior: anterior,
              estado: nuevo,
              origen,
              armadoId: conArmado,
              claveIdempotencia: origen === "MANUAL" ? entrada.claveIdempotencia : null,
              huella: origen === "MANUAL" ? huella : null,
              hechoPor: previo.valor.persona,
              hechoEn: ahora,
            });
            anterior = nuevo;
          };
          // Un bloqueo terminado la dejó sucia sin escribir nada: queda escrito ahora, antes de lo que marca la persona.
          if (actual === "SUCIA" && anterior !== null && anterior !== "SUCIA") {
            await anotar("SUCIA", "BLOQUEO", null);
          }
          await anotar(estado, "MANUAL", armadoId);
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "HABITACION_LIMPIEZA_MARCADA",
            entidad: "habitacion",
            entidadId: h.id,
            antes: { limpieza: actual },
            despues: { limpieza: estado, ...(armadoId === null ? {} : { armadoId }) },
          });
          return ok({ estado, numero, yaEstaba: false });
        },
      ),
      ["TRANSICION_NO_PERMITIDA", "HABITACION_NO_ADMITE_ARMADO"],
    );
  };
}
