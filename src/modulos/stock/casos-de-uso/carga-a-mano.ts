import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { fechaDeNegocio } from "../../../primitivas/tiempo/fecha-de-negocio";
import { instanteDeLaHora } from "../../../primitivas/tiempo/instante-de-la-hora";
import type { Deposito } from "../persistencia/modelo";
import { datosDeJornada } from "../../empresas/publico";
import { MOTIVO_DE_CARGA_INICIAL } from "../dominio/motivos";
import type { TxDeStock } from "./contrato";
import type { ErrorDeStock } from "./errores";

/**
 * Lo propio de la carga a mano (Entrada y Salida): cuándo ocurrió, con un día anterior permitido (DEC-STK-042), y los avisos que no frenan (fecha pasada y, en una entrada, DEC-STK-036, una parecida).
 * Los otros caminos (compras, ventas, devoluciones) siguen con `comprobarFecha`, que solo admite la jornada vigente.
 */

/** La base no admite movimientos anteriores (`movimiento_de_stock_hecho_en_ck`). */
const PRIMER_DIA = "2000-01-01";
/** «Entrada parecida en los últimos días» (DEC-STK-036). SUPUESTO: 7 días. */
const DIAS_DE_PARECIDA = 7;
const DIA_EN_MS = 24 * 60 * 60 * 1000;

/** Lo que el pedido de una entrada o una salida a mano suma para la fecha y los avisos. Las confirmaciones no entran a la huella. */
export type PedidoDeCargaAMano = Readonly<{
  /** El día de negocio `AAAA-MM-DD`, en lugar de `hechoEn`: lo que escribe la pantalla. */
  fecha?: string | undefined;
  /** La persona vio el aviso de fecha pasada. */
  confirmaFechaPasada?: boolean | undefined;
  /** Pide avisar si hay una entrada reciente del mismo artículo (DEC-STK-036): lo pide la pantalla. Solo en una ENTRADA que no es carga inicial. */
  avisarParecida?: boolean | undefined;
  /** La persona vio el aviso de entrada parecida. */
  confirmaParecida?: boolean | undefined;
}>;

/** `hechoEn` entra a la huella SOLO si la persona lo mandó: el `ahora` del contexto no es parte del pedido (si no, un reintento daría otra huella). */
export const hechoEnDelPedido = (hechoEn: unknown): string | null =>
  hechoEn instanceof Date && !Number.isNaN(hechoEn.getTime()) ? hechoEn.toISOString() : null;

export type Cuando = Readonly<{
  hechoEn: Date;
  /** El día de negocio que se carga si es anterior al de hoy; `null` si es de hoy. */
  diaPasado: FechaCivil | null;
}>;

/**
 * `fecha` (día de negocio `AAAA-MM-DD`, lo que escribe la pantalla) o `hechoEn` (instante); sin ninguno, ahora. Con `fecha`, un día futuro o anterior al 2000 es `FECHA_DE_CARGA_FUERA_DE_RANGO` (dice hasta qué
 * día se puede: el de la jornada en curso, que con un corte tarde puede ser el de ayer). Con `hechoEn`: futuro `FECHA_FUTURA_NO_ADMITIDA`, antes del 2000 `FECHA_PASADA_NO_ADMITIDA`.
 * Un día anterior queda al inicio de esa jornada (su hora de corte).
 */
export async function resolverCuando(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  deposito: Deposito,
  pedido: Readonly<{ hechoEn?: unknown; fecha?: unknown }>,
): Promise<Resultado<Cuando, ErrorDeStock>> {
  if (pedido.fecha === undefined && pedido.hechoEn === undefined) {
    return ok({ hechoEn: contexto.ahora, diaPasado: null });
  }
  const datos = await datosDeJornada(tx, deposito.sucursalId);
  if (!datos.ok) return err("SUCURSAL_NO_ENCONTRADA");
  const { zonaHoraria, horaDeCorte } = datos.valor;
  const dia = (instante: Date) => fechaDeNegocio(instante, zonaHoraria, horaDeCorte);
  const hoy = dia(contexto.ahora);
  // Una zona o un corte inválidos son una configuración rota: se frena, no se mueve stock en una jornada inventada.
  if (!hoy.ok)
    throw new Error(`la sucursal ${deposito.sucursalId} no se puede fechar: ${hoy.error}`);

  if (pedido.fecha === undefined) {
    const { hechoEn } = pedido;
    if (!(hechoEn instanceof Date) || !(hechoEn.getTime() <= contexto.ahora.getTime())) {
      return err("FECHA_FUTURA_NO_ADMITIDA");
    }
    const pedida = dia(hechoEn);
    if (!pedida.ok || pedida.valor < PRIMER_DIA) return err("FECHA_PASADA_NO_ADMITIDA");
    return ok({ hechoEn, diaPasado: pedida.valor < hoy.valor ? pedida.valor : null });
  }

  const pedida =
    typeof pedido.fecha === "string" && pedido.hechoEn === undefined
      ? fechaCivilDesdeTexto(pedido.fecha)
      : null;
  if (pedida === null || !pedida.ok) return err("FECHA_PASADA_NO_ADMITIDA");
  if (pedida.valor < PRIMER_DIA || pedida.valor > hoy.valor) {
    return err({ error: "FECHA_DE_CARGA_FUERA_DE_RANGO", desde: PRIMER_DIA, hasta: hoy.valor });
  }
  if (pedida.valor === hoy.valor) return ok({ hechoEn: contexto.ahora, diaPasado: null });
  // El inicio de esa jornada: la hora de corte más reciente vista desde el mediodía UTC del día siguiente, un día antes si cayó en la jornada siguiente.
  const referencia = new Date(Date.parse(`${pedida.valor}T12:00:00Z`) + DIA_EN_MS);
  const corte = instanteDeLaHora(horaDeCorte, zonaHoraria, referencia);
  if (!corte.ok) throw new Error(`no se puede fechar la jornada: ${corte.error}`);
  const caido = dia(corte.valor);
  const hechoEn =
    caido.ok && caido.valor > pedida.valor
      ? new Date(corte.valor.getTime() - DIA_EN_MS)
      : corte.valor;
  return ok({ hechoEn, diaPasado: pedida.valor });
}

/**
 * El aviso que corresponde a esta carga, o `null`. Primero la fecha pasada (con el día del conteo posterior, si lo hay) y después la entrada parecida: cada uno se confirma por separado.
 * Es una lectura sin bloqueo, después de detectar la repetición: repetir la misma clave nunca avisa.
 */
export async function avisoDeCargaAMano(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  datos: Readonly<{
    deposito: Deposito;
    renglones: readonly Readonly<{ articuloId: string }>[];
    cuando: Cuando;
    entrada: boolean;
    pedido: PedidoDeCargaAMano & Readonly<{ motivo: string }>;
  }>,
): Promise<ErrorDeStock | null> {
  const { empresaId } = contexto;
  const { deposito, cuando, pedido } = datos;
  const articulos = datos.renglones.map((r) => r.articuloId);
  const avisaFecha = cuando.diaPasado !== null && pedido.confirmaFechaPasada !== true;
  const avisaParecida =
    datos.entrada &&
    pedido.avisarParecida === true &&
    pedido.motivo !== MOTIVO_DE_CARGA_INICIAL &&
    pedido.confirmaParecida !== true;
  if (!avisaFecha && !avisaParecida) return null;
  const jornada = await datosDeJornada(tx, deposito.sucursalId);
  if (!jornada.ok) return "SUCURSAL_NO_ENCONTRADA";
  const dia = (instante: Date) =>
    fechaDeNegocio(instante, jornada.valor.zonaHoraria, jornada.valor.horaDeCorte);

  if (avisaFecha) {
    let conteo: FechaCivil | null = null;
    for (const articuloId of articulos) {
      const contado = await tx.movimientosDeStock.ultimoConteoAplicado(
        empresaId,
        deposito.id,
        articuloId,
      );
      const fecha = contado === null ? null : dia(contado);
      if (fecha?.ok === true && fecha.valor >= (cuando.diaPasado ?? "")) {
        if (conteo === null || fecha.valor > conteo) conteo = fecha.valor;
      }
    }
    return { error: "FECHA_PASADA_SIN_CONFIRMAR", conteo };
  }
  for (const articuloId of articulos) {
    const parecida = await tx.movimientosDeStock.entradaReciente(
      empresaId,
      deposito.sucursalId,
      articuloId,
      new Date(contexto.ahora.getTime() - DIAS_DE_PARECIDA * DIA_EN_MS),
    );
    const fecha = parecida === null ? null : dia(parecida.hechoEn);
    if (parecida !== null && fecha?.ok === true) {
      return { error: "ENTRADA_PARECIDA", cantidad: parecida.cantidad, fecha: fecha.valor };
    }
  }
  return null;
}
