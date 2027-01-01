import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { motivoDeCancelacionDesdeTexto } from "../../../primitivas/texto/motivo-de-cancelacion-de-estadia";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { AccionHecha, Estadia } from "../persistencia/repositorio-de-estadias";
import { dejarConstancia, ES_UUID, prepararCaso } from "./comun";
import type { DependenciasDeReservas, TxDeReservas } from "./contrato";
import { anularLosCargosEnTx, bloquearCuentaYEstadia } from "./cuenta-en-tx";
import type { ErrorDeReservas } from "./errores";
import { estadiaBloqueada } from "./estadias";
import { habitacionBloqueada } from "./habitaciones";
import type { SalidaDeUnCambioDeEstado } from "./estadias-ciclo";
import { jornadaDe } from "./jornada";
import { restaurarRenglones } from "./precio-por-cambio";
import { traducirErrores } from "./traducir";

type R<S> = Resultado<S, ErrorDeReservas | ErrorDePersistencia>;

export type EntradaDeDeshacer = Readonly<{
  /** Lo manda la pantalla por intento: es la idempotencia. */
  id: string;
  estadiaId: string;
  /** La versión que se estaba viendo: no se deshace algo que pasó después. */
  versionEsperada: number;
  /** Vacío si no hace falta. */
  motivo: string;
}>;

/** El permiso de hacer la acción es el que alcanza para deshacer lo propio. */
export const PERMISO_DE_LA_ACCION = {
  ENTRADA: { accion: "estadias.registrar_entrada" },
  SALIDA: { accion: "estadias.registrar_salida" },
  NO_SHOW: { accion: "estadias.marcar_no_show" },
  CANCELACION: { accion: "estadias.cancelar" },
} as const;

const CONSTANCIA = {
  ENTRADA: "ESTADIA_ENTRADA_DESHECHA",
  SALIDA: "ESTADIA_SALIDA_DESHECHA",
  NO_SHOW: "ESTADIA_NO_SHOW_DESHECHO",
  CANCELACION: "ESTADIA_CANCELACION_DESHECHA",
} as const;

/**
 * ¿Es «lo propio, en la misma jornada y sin que pasara nada después»? (acta A-112 punto 5). Si no, hace falta `estadias.deshacer` y un motivo. La usan el caso de uso y la ficha.
 */
export async function esDeshacerDirecto(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
  hecha: AccionHecha,
  persona: string,
): Promise<R<boolean>> {
  if (hecha.hechaPor !== persona) return ok(false);
  const antes = await jornadaDe(tx, contexto, estadia.sucursalId, hecha.hechaEn);
  if (!antes.ok) return antes;
  const ahora = await jornadaDe(tx, contexto, estadia.sucursalId, contexto.ahora);
  if (!ahora.ok) return ahora;
  if (antes.valor !== ahora.valor) return ok(false);
  return ok(
    !(await tx.estadias.huboMovimientosDesde(contexto.empresaId, estadia.id, hecha.hechaEn)),
  );
}

/**
 * Deshacer lo último que se hizo con una estadía: la entrada, la salida, el «no vino» o la cancelación. No borra nada: anota quién, cuándo y qué, y en la MISMA transacción vuelve el estado,
 * retoma la habitación (si otro la tomó o está bloqueada, `RECURSO_OCUPADO`) y deja la cuenta coherente con cargos inversos. Cobros, devoluciones y facturas no se tocan. Con la cuenta
 * cerrada o la seña resuelta no se deshace; la entrada y la salida, además, no con una factura vigente o un cobro hecho al salir. Concurrencia: la cuenta y la estadía `FOR UPDATE`; la versión impide deshacer algo posterior a lo visto. Repetición: el mismo id devuelve `yaEstaba`.
 */
export function armarDeshacerCambioDeEstadia(dependencias: DependenciasDeReservas) {
  return async function deshacerCambioDeEstadia(
    contexto: ContextoOperativo,
    entrada: EntradaDeDeshacer,
  ): Promise<R<SalidaDeUnCambioDeEstado>> {
    if (!ES_UUID.test(entrada.id) || !ES_UUID.test(entrada.estadiaId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    let motivo: string | null = null;
    if (entrada.motivo.trim() !== "") {
      const leido = motivoDeCancelacionDesdeTexto(entrada.motivo);
      if (!leido.ok) return err("MOTIVO_INVALIDO");
      motivo = leido.valor;
    }
    const huella = huellaDeComando(
      "DESHACER_ESTADIA",
      [entrada.estadiaId, String(entrada.versionEsperada), motivo ?? ""],
      [],
    );
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeUnCambioDeEstado>> => {
          const previo = await prepararCaso(tx, contexto, dependencias.reglas, "estadias.ver");
          if (!previo.ok) return previo;
          const { persona } = previo.valor;
          const tomadas = await bloquearCuentaYEstadia(tx, contexto, entrada.estadiaId);
          if (!tomadas.ok) return tomadas;
          const { estadia: e, cuenta } = tomadas.valor;
          const repetido = await tx.estadias.deshacerPorId(contexto.empresaId, entrada.id);
          if (repetido !== null) {
            return repetido.estadiaId === e.id && repetido.huella === huella
              ? ok({ estadia: e, yaEstaba: true })
              : err("CLAVE_REUTILIZADA");
          }
          if (e.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          const hecha = await tx.estadias.accionHecha(contexto.empresaId, e.id);
          if (hecha === null || hecha.anonimizada) return err("TRANSICION_NO_PERMITIDA");
          if (cuenta !== null && cuenta.estado !== "ABIERTO") return err("CUENTA_CERRADA");
          const resoluciones = await tx.cobrosDeEstadia.resolucionesDeLaEstadia(
            contexto.empresaId,
            e.id,
          );
          if (resoluciones.some((r) => !r.anulada)) return err("SENA_RESUELTA");
          // Con factura vigente o con lo cobrado al salir no se vuelve atrás la entrada ni la salida: antes se anula (la factura, con nota de crédito).
          if (hecha.accion === "ENTRADA" || hecha.accion === "SALIDA") {
            const trabas = await tx.estadias.trabasDeEntradaOSalida(contexto.empresaId, e.id);
            if (trabas.facturaVigente) return err("FACTURA_VIGENTE");
            if (trabas.cobroAlSalir) return err("COBRO_AL_SALIR");
          }
          // Deshacer la entrada dejaría lo cargado en la cuenta de una reserva «Confirmada»: antes se anula, o se registra la salida (DEC-RES-169).
          if (hecha.accion === "ENTRADA") {
            const cargado = await tx.estadias.cargadoDesdeLaEntrada(
              contexto.empresaId,
              e.id,
              hecha.hechaEn,
            );
            if (cargado.consumos) return err("ENTRADA_CON_CONSUMOS");
            if (cargado.cobros) return err("ENTRADA_CON_COBROS");
          }

          const directo = await esDeshacerDirecto(tx, contexto, e, hecha, persona);
          if (!directo.ok) return directo;
          const delActor = () => tx.autorizacion.delActor(contexto);
          if (directo.valor) {
            const propio = PERMISO_DE_LA_ACCION[hecha.accion];
            const permiso = await exigirAccion(dependencias.reglas, propio.accion, delActor);
            if (!permiso.ok) return permiso;
          } else {
            const permiso = await exigirAccion(dependencias.reglas, "estadias.deshacer", delActor);
            if (!permiso.ok) return err("DESHACER_CON_PERMISO");
            if (motivo === null) return err("MOTIVO_INVALIDO");
          }

          // Las noches que se van a retomar se leen antes de tocar la estadía.
          const liberadas =
            hecha.accion === "SALIDA"
              ? (await tx.estadias.nochesAlSalir(contexto.empresaId, e.id, hecha.hechaEn)).filter(
                  (t) => t.hasta > e.salida,
                )
              : hecha.accion === "ENTRADA"
                ? []
                : await tx.estadias.nochesLiberadasEn(contexto.empresaId, e.id, hecha.hechaEn);
          // Al deshacer una salida anticipada solo falta lo que va desde la salida: lo anterior sigue ocupado.
          const aRetomar = liberadas.map((t) => ({
            habitacionId: t.habitacionId,
            desde: hecha.accion === "SALIDA" && t.desde < e.salida ? e.salida : t.desde,
            hasta: t.hasta,
          }));
          // Una habitación bloqueada se dice como tal: no hay ninguna reserva que buscar, hay que levantar el bloqueo.
          for (const t of aRetomar) {
            if (
              await tx.estadias.hayBloqueoEn(contexto.empresaId, t.habitacionId, t.desde, t.hasta)
            ) {
              return err("HABITACION_BLOQUEADA");
            }
          }
          const ultima = [...liberadas].sort((a, b) => a.hasta.localeCompare(b.hasta)).at(-1);
          const anterior =
            hecha.accion === "SALIDA"
              ? {
                  salida: ultima?.hasta ?? e.salida,
                  habitacionId: ultima?.habitacionId ?? e.habitacionId,
                }
              : null;
          // Deshacer la salida vuelve a dejar al huésped «en casa»: como al registrar la entrada, no con un bloqueo por horas o sin fin en curso (DEC-RES-175), que puede no tener ninguna noche.
          if (anterior !== null) {
            const habitacion = await habitacionBloqueada(tx, contexto, anterior.habitacionId);
            if (!habitacion.ok) return habitacion;
            const enCurso = await tx.bloqueos.vigenteAhora(
              contexto.empresaId,
              anterior.habitacionId,
              contexto.ahora,
            );
            if (enCurso) return err("HABITACION_BLOQUEADA");
          }
          const anotado = await tx.estadias.anotarDeshacer(contexto.empresaId, {
            id: entrada.id,
            sucursalId: e.sucursalId,
            estadiaId: e.id,
            hecha,
            salidaAnterior: anterior?.salida ?? null,
            habitacionAnterior: anterior?.habitacionId ?? null,
            motivo,
            huella,
            hechoPor: persona,
            hechoEn: contexto.ahora,
          });
          if (!anotado) return err("CLAVE_REUTILIZADA");
          if (!(await tx.estadias.volverAtras(contexto.empresaId, e.id, hecha, anterior))) {
            throw new Error("el cambio no se pudo deshacer estando tomada la estadía");
          }
          for (const t of aRetomar) {
            await tx.estadias.ocupar(contexto.empresaId, {
              ...t,
              sucursalId: e.sucursalId,
              estadiaId: e.id,
              creadaEn: contexto.ahora,
            });
          }

          if (hecha.accion === "NO_SHOW" || hecha.accion === "CANCELACION") {
            const anulados = await tx.renglonesPactados.anuladosAl(
              contexto.empresaId,
              e.id,
              hecha.hechaEn,
              hecha.accion === "NO_SHOW" ? "NO_SHOW" : "ESTADIA_CANCELADA",
            );
            await restaurarRenglones(tx, contexto, persona, e, { anulados, vigentes: [] });
          } else {
            // Al deshacer la entrada, todo lo pasado a la cuenta; al deshacer la salida, las noches no dormidas.
            const vigentes = (await tx.renglonesPactados.vigentes(contexto.empresaId, e.id)).filter(
              (r) =>
                hecha.accion === "ENTRADA"
                  ? r.liquidacionId !== null
                  : r.noDormidaPorPactoId !== null,
            );
            const pasados = vigentes.filter((r) => r.liquidacionId !== null);
            if (pasados.length > 0) {
              if (cuenta === null) throw new Error("una noche pasada sin cuenta");
              const inversos = await anularLosCargosEnTx(tx, contexto, persona, cuenta, e, pasados);
              if (!inversos.ok) return inversos;
            }
            await restaurarRenglones(tx, contexto, persona, e, { anulados: [], vigentes });
          }

          const vuelta = await estadiaBloqueada(tx, contexto, e.id);
          if (!vuelta.ok) return vuelta;
          await dejarConstancia(tx, contexto, persona, {
            accion: CONSTANCIA[hecha.accion],
            entidad: "estadia",
            entidadId: e.id,
            antes: { estado: e.estado, salida: e.salida },
            despues: { estado: vuelta.valor.estado, salida: vuelta.valor.salida, motivo },
          });
          return ok({ estadia: vuelta.valor, yaEstaba: false });
        },
      ),
      [
        "TRANSICION_NO_PERMITIDA",
        "RECURSO_OCUPADO",
        "CUENTA_CERRADA",
        "SENA_RESUELTA",
        "MOTIVO_INVALIDO",
        "VERSION_DESACTUALIZADA",
      ],
    );
  };
}
