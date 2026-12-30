import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  importesIguales,
  restar,
  sumar,
  type Importe,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { huellaDeComando } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { horaDelDiaDesdeTexto, minutosDelDia } from "../../../primitivas/tiempo/hora-del-dia";
import { inicioDelDiaEnArgentina } from "../../../primitivas/tiempo/instante-en-argentina";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import { motivoObligatorio } from "../../caja/publico";
import { todosLosCobrosDeLaEstadiaEnTx } from "../consultas/cobros-en-tx";
import { loDelCliente } from "../consultas/cuenta";
import { propuestaDeCancelacion } from "../dominio/cancelacion";
import type { Estadia } from "../persistencia/repositorio-de-estadias";
import {
  dejarConstancia,
  ES_UUID,
  exigirLaSucursal,
  prepararCaso,
  type ErrorPrevio,
} from "./comun";
import type { TxDeReservas } from "./contrato";
import { bloquearCuentaYEstadia } from "./cuenta-en-tx";
import { DECLARACIONES_DE_COBRO } from "./declaraciones-de-cobro";
import type { ErrorDeReservas } from "./errores";
import type { RetencionDeSenaParaReservas } from "./puertos-de-cobro";
import { traducirErrores } from "./traducir";

export type TipoDeResolucion = "RETENCION" | "A_FAVOR";

export type EntradaDeResolverSena = Readonly<{
  /** Lo genera la pantalla por intento: es el id de la resolución y la clave de idempotencia. */
  id: string;
  estadiaId: string;
  cobroId: string;
  tipo: TipoDeResolucion;
  importe: ImporteJson;
  /** Obligatorio si se aparta de lo propuesto. */
  motivo?: string | undefined;
}>;

export type EntradaDeAnularResolucion = Readonly<{
  id: string;
  estadiaId: string;
  resolucionId: string;
  motivo: string;
}>;

export type SalidaDeResolucion = Readonly<{ resolucionId: string; yaEstaba: boolean }>;

export type DependenciasDeResolucionDeSena<Tx extends TxDeReservas, E> = Readonly<{
  transacciones: Transacciones<Tx>;
  reglas: ReglasDeEmpresa;
  retencion: RetencionDeSenaParaReservas<Tx, E>;
}>;

type ErrorDeResolucion =
  | "COBRO_NO_ENCONTRADO"
  | "COBRO_YA_ANULADO"
  | "IMPORTE_SUPERA_LA_SENA"
  | "CLIENTE_SIN_IDENTIFICAR"
  | "SENA_YA_RESUELTA"
  | "RESOLUCION_NO_ENCONTRADA"
  | "RESOLUCION_YA_ANULADA"
  | "CLAVE_REUTILIZADA";

const HORA_EN_MS = 60 * 60 * 1000;

/** Las horas de aviso: de la cancelación a la hora de entrada de la habitación, en hora de Argentina. No presentarse no avisó nada. */
async function horasDeAviso(
  tx: TxDeReservas,
  contexto: ContextoOperativo,
  estadia: Estadia,
): Promise<number> {
  if (estadia.estado !== "CANCELADA") return 0;
  const cancelada = await tx.estadias.canceladaEn(contexto.empresaId, estadia.id);
  const habitacion = await tx.habitaciones.porId(contexto.empresaId, estadia.habitacionId);
  const hora = habitacion === null ? null : horaDelDiaDesdeTexto(habitacion.horaEntrada);
  if (cancelada === null || hora === null || !hora.ok) {
    throw new Error("invariante rota: una cancelada sin cuándo o sin hora de entrada");
  }
  const entrada =
    inicioDelDiaEnArgentina(estadia.entrada).getTime() + minutosDelDia(hora.valor) * 60_000;
  return (entrada - cancelada.getTime()) / HORA_EN_MS;
}

const importeValido = (importe: ImporteJson): Importe | null => {
  if (importe.moneda !== ARS) return null;
  try {
    const leido = importeDesdeTexto(ARS, importe.monto);
    return leido.unidades > 0n ? leido : null;
  } catch {
    return null;
  }
};

/**
 * Qué se hace con la seña de una cancelada o no presentada, además de devolverla: RETENER (penalidad en la cuenta del cliente, imputada a la seña) o DEJARLA A FAVOR (no mueve nada: deja de estar
 * pendiente). El sistema propone según la política y la persona confirma (DEC-RES-135): registrar exactamente lo propuesto (retener o dejar a favor, según el tramo) pide solo `estadias.cancelar`; apartarse pide además
 * `estadias.cambiar_destino_de_sena` y un motivo. Dejar a favor pide un cliente identificado. Todo junto o nada; una vigente por cobro y tipo.
 */
export function armarResolverSenaDeEstadia<Tx extends TxDeReservas, E>(
  d: DependenciasDeResolucionDeSena<Tx, E>,
) {
  type Fallo = ErrorDeReservas | ErrorPrevio | ErrorDeResolucion | E;
  return async function resolverSenaDeEstadia(
    contexto: ContextoOperativo,
    entrada: EntradaDeResolverSena,
  ): Promise<Resultado<SalidaDeResolucion, Fallo | ErrorDePersistencia>> {
    if (![entrada.id, entrada.estadiaId, entrada.cobroId].every((v) => ES_UUID.test(v))) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const id = entrada.id.toLowerCase();
    const cobroId = entrada.cobroId.toLowerCase();
    const motivo =
      entrada.motivo === undefined || entrada.motivo.trim() === ""
        ? null
        : motivoObligatorio(entrada.motivo);
    const importe = importeValido(entrada.importe);
    const declaracion = DECLARACIONES_DE_COBRO.resolverSenaDeEstadia;
    const correr = () =>
      d.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<Resultado<SalidaDeResolucion, Fallo>> => {
          const previo = await prepararCaso(tx, contexto, d.reglas, declaracion.accion);
          if (!previo.ok) return previo;
          const persona = previo.valor.persona;
          const exigir = (accion: "folios.ver" | "estadias.cambiar_destino_de_sena") =>
            exigirAccion(d.reglas, accion, () => tx.autorizacion.delActor(contexto));
          const ve = await exigir("folios.ver");
          if (!ve.ok) return ve;
          if (motivo !== null && !motivo.ok) return err("MOTIVO_INVALIDO");
          if (importe === null) return err("IMPORTE_INVALIDO");
          const tomadas = await bloquearCuentaYEstadia(tx, contexto, entrada.estadiaId);
          if (!tomadas.ok) return err(tomadas.error as ErrorDeReservas);
          const { estadia } = tomadas.valor;
          const alcance = await exigirLaSucursal(tx, contexto, estadia.sucursalId);
          if (!alcance.ok) return alcance;
          const huella = huellaDeComando(
            "RESOLUCION_DE_SENA",
            [estadia.id.toLowerCase(), cobroId],
            [[entrada.tipo, importeATexto(importe), ARS, motivo?.valor ?? ""]],
          );
          const hecha = await tx.cobrosDeEstadia.resolucionPorId(contexto.empresaId, id);
          if (hecha !== null) {
            return hecha.huella === huella
              ? ok({ resolucionId: id, yaEstaba: true })
              : err("CLAVE_REUTILIZADA");
          }
          if (estadia.estado !== "CANCELADA" && estadia.estado !== "NO_SHOW") {
            return err("TRANSICION_NO_PERMITIDA");
          }
          const cobros = await todosLosCobrosDeLaEstadiaEnTx(tx, contexto, {
            estadiaId: estadia.id,
            sucursalId: estadia.sucursalId,
          });
          const cobro = cobros?.find((c) => c.cobroId === cobroId);
          if (cobro === undefined || cobro.tipo !== "SENA") return err("COBRO_NO_ENCONTRADO");
          if (cobro.anulado) return err("COBRO_YA_ANULADO");
          const anteriores = await tx.cobrosDeEstadia.resolucionesDeLaEstadia(
            contexto.empresaId,
            estadia.id,
          );
          if (
            anteriores.some((r) => !r.anulada && r.cobroId === cobroId && r.tipo === entrada.tipo)
          ) {
            return err("SENA_YA_RESUELTA");
          }
          const guardado = await tx.cobrosDeEstadia.porId(contexto.empresaId, cobroId);
          if (guardado === null) return err("COBRO_NO_ENCONTRADO");
          // Lo que queda de la seña sin usar y sin dejar a favor.
          const libre = restar(
            importeDesdeTexto(ARS, guardado.libreEnLaCuenta),
            importeDesdeTexto(ARS, cobro.aFavor.monto),
          );
          if (importe.unidades > libre.unidades) return err("IMPORTE_SUPERA_LA_SENA");
          const sugerido = propuestaDeCancelacion(
            await tx.politicasDeCancelacion.tramosDeLaEstadia(contexto.empresaId, estadia.id),
            await horasDeAviso(tx, contexto, estadia),
            {
              total: importeDesdeTexto(ARS, cobro.total.monto),
              yaResuelto: sumar(
                importeDesdeTexto(ARS, cobro.retenido.monto),
                importeDesdeTexto(ARS, cobro.aFavor.monto),
              ),
              libre,
            },
          );
          // De este tipo, lo propuesto es eso solo si es el destino del tramo; si no, cero.
          const propuesto = sugerido.destino === entrada.tipo ? sugerido.importe : importeCero(ARS);
          if (!importesIguales(importe, propuesto)) {
            const cambia = await exigir("estadias.cambiar_destino_de_sena");
            if (!cambia.ok) return cambia;
            if (motivo === null) return err("MOTIVO_INVALIDO");
          }
          let asientoId: string | null = null;
          if (entrada.tipo === "A_FAVOR") {
            if ((await loDelCliente(tx, contexto, estadia.parteId)) !== null) {
              return err("CLIENTE_SIN_IDENTIFICAR");
            }
          } else {
            const retenida = await d.retencion.retenerEnTx(tx, contexto, {
              ingresoId: cobro.ingresoId,
              resolucionId: id,
              importe,
            });
            if (!retenida.ok) return retenida;
            asientoId = retenida.valor.asientoId;
          }
          await tx.cobrosDeEstadia.insertarResolucion(contexto.empresaId, {
            id,
            sucursalId: estadia.sucursalId,
            estadiaId: estadia.id,
            cobroId,
            tipo: entrada.tipo,
            importe: importeATexto(importe),
            propuesto: importeATexto(propuesto),
            motivo: motivo?.valor ?? null,
            asientoId,
            huella,
            resueltoPor: persona,
            resueltoEn: contexto.ahora,
          });
          await dejarConstancia(tx, contexto, persona, {
            accion: entrada.tipo === "RETENCION" ? "SENA_RETENIDA" : "SENA_DEJADA_A_FAVOR",
            entidad: "estadia",
            entidadId: estadia.id,
            despues: {
              cobroId,
              resolucionId: id,
              importe: importeATexto(importe),
              propuesto: importeATexto(propuesto),
              motivo: motivo?.valor ?? null,
            },
          });
          return ok({ resolucionId: id, yaEstaba: false });
        },
      );
    return traducirErrores(await d.retencion.repetirSiOtroGano(correr), [
      "CLAVE_REUTILIZADA",
      "MOTIVO_INVALIDO",
    ]);
  };
}

/**
 * Anular una retención o un «a favor» (pide `estadias.cambiar_destino_de_sena` y motivo): es un registro nuevo; la retención además anula su cargo en la cuenta del cliente y la seña vuelve a
 * quedar pendiente. Todavía no hay factura de la penalidad: cuando la haya, con ella vigente no se anula (condición del que la facture).
 */
export function armarAnularResolucionDeSena<Tx extends TxDeReservas, E>(
  d: DependenciasDeResolucionDeSena<Tx, E>,
) {
  type Fallo = ErrorDeReservas | ErrorPrevio | ErrorDeResolucion | E;
  return async function anularResolucionDeSena(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularResolucion,
  ): Promise<Resultado<SalidaDeResolucion, Fallo | ErrorDePersistencia>> {
    if (![entrada.id, entrada.estadiaId, entrada.resolucionId].every((v) => ES_UUID.test(v))) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const id = entrada.id.toLowerCase();
    const resolucionId = entrada.resolucionId.toLowerCase();
    const motivo = motivoObligatorio(entrada.motivo);
    const declaracion = DECLARACIONES_DE_COBRO.anularResolucionDeSena;
    const correr = () =>
      d.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<Resultado<SalidaDeResolucion, Fallo>> => {
          const previo = await prepararCaso(tx, contexto, d.reglas, declaracion.accion);
          if (!previo.ok) return previo;
          const persona = previo.valor.persona;
          const ve = await exigirAccion(d.reglas, "folios.ver", () =>
            tx.autorizacion.delActor(contexto),
          );
          if (!ve.ok) return ve;
          if (!motivo.ok) return err("MOTIVO_INVALIDO");
          const tomadas = await bloquearCuentaYEstadia(tx, contexto, entrada.estadiaId);
          if (!tomadas.ok) return err(tomadas.error as ErrorDeReservas);
          const { estadia } = tomadas.valor;
          const alcance = await exigirLaSucursal(tx, contexto, estadia.sucursalId);
          if (!alcance.ok) return alcance;
          const repetida = await tx.cobrosDeEstadia.anulacionDeResolucionPorId(
            contexto.empresaId,
            id,
          );
          if (repetida !== null) {
            return repetida.resolucionId === resolucionId && repetida.motivo === motivo.valor
              ? ok({ resolucionId, yaEstaba: true })
              : err("CLAVE_REUTILIZADA");
          }
          const resolucion = await tx.cobrosDeEstadia.resolucionPorId(
            contexto.empresaId,
            resolucionId,
          );
          if (resolucion === null || resolucion.estadiaId !== estadia.id) {
            return err("RESOLUCION_NO_ENCONTRADA");
          }
          if (resolucion.anulada) return err("RESOLUCION_YA_ANULADA");
          let asientoId: string | null = null;
          if (resolucion.asientoId !== null) {
            const anulada = await d.retencion.anularEnTx(tx, contexto, {
              asientoId: resolucion.asientoId,
              clave: id,
            });
            if (!anulada.ok) return anulada;
            asientoId = anulada.valor.asientoId;
          }
          await tx.cobrosDeEstadia.insertarAnulacionDeResolucion(contexto.empresaId, {
            id,
            resolucionId,
            asientoId,
            motivo: motivo.valor,
            anuladoPor: persona,
            anuladoEn: contexto.ahora,
          });
          await dejarConstancia(tx, contexto, persona, {
            accion: "RESOLUCION_DE_SENA_ANULADA",
            entidad: "estadia",
            entidadId: estadia.id,
            despues: { resolucionId, motivo: motivo.valor },
          });
          return ok({ resolucionId, yaEstaba: false });
        },
      );
    return traducirErrores(await d.retencion.repetirSiOtroGano(correr), ["CLAVE_REUTILIZADA"]);
  };
}
