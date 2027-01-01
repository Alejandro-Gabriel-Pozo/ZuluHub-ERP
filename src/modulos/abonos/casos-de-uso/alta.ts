import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import {
  mesCalendarioDesdeTexto,
  type MesCalendario,
} from "../../../primitivas/tiempo/mes-calendario";
import { esErrorDePersistencia } from "../../../puertos/transacciones";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { puedeEmpezarEn } from "../dominio/meses";
import type { Abono } from "../persistencia/repositorio-de-abonos";
import { dejarConstancia, esId, exigirLaSucursal, prepararCaso, type R } from "./comun";
import type { DependenciasDeAbonos, TxDeAbonos } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

export type EntradaDeDarDeAltaAbono = Readonly<{
  /** Lo genera la pantalla por intento: es el id del abono y la clave de idempotencia del alta. */
  id: string;
  sucursalId: string;
  parteId: string;
  productoId: string;
  /** `AAAA-MM`. */
  desdeMes: string;
}>;
export type SalidaDeAlta = Readonly<{ abono: Abono; yaExistia: boolean }>;

type Pedido = Omit<EntradaDeDarDeAltaAbono, "desdeMes"> & Readonly<{ desdeMes: MesCalendario }>;

const esElMismoPedido = (a: Abono, p: Pedido): boolean =>
  a.sucursalId === p.sucursalId.toLowerCase() &&
  a.parteId === p.parteId.toLowerCase() &&
  a.productoId === p.productoId.toLowerCase() &&
  a.desdeMes === p.desdeMes;

const repetido = (existente: Abono, pedido: Pedido): R<SalidaDeAlta> =>
  esElMismoPedido(existente, pedido)
    ? ok({ abono: existente, yaExistia: true })
    : err("CLAVE_REUTILIZADA");

async function cargar(
  tx: TxDeAbonos,
  dependencias: DependenciasDeAbonos,
  contexto: ContextoOperativo,
  pedido: Pedido,
): Promise<R<SalidaDeAlta>> {
  const { empresaId } = contexto;
  const previo = await prepararCaso(
    tx,
    contexto,
    dependencias.reglas,
    DECLARACIONES.darDeAltaAbono,
  );
  if (!previo.ok) return previo;
  const alcance = await exigirLaSucursal(tx, contexto, pedido.sucursalId);
  if (!alcance.ok) return alcance;

  // Lo ya cargado se devuelve antes de volver a validar: un reintento del mes siguiente sigue siendo el mismo pedido.
  const existente = await tx.abonos.porId(empresaId, pedido.id);
  if (existente !== null) return repetido(existente, pedido);

  const hoy = hoyEnArgentina(contexto.ahora);
  if (!hoy.ok) throw new Error("no se puede saber qué día es en Argentina");
  if (!puedeEmpezarEn(pedido.desdeMes, hoy.valor)) return err("MES_INVALIDO");
  const cliente = await crearDirectorioDePartes().parteParaOperacion(
    tx,
    empresaId,
    pedido.parteId,
    "CUSTOMER",
  );
  if (!cliente.ok) return err("CLIENTE_INVALIDO");
  const plan = await tx.productos.obtener(empresaId, pedido.productoId);
  if (plan === null || !plan.activo || !plan.seVende) return err("PLAN_INVALIDO");

  const entro = await tx.abonos.insertar(empresaId, {
    ...pedido,
    creadoPor: previo.valor.persona,
    ahora: contexto.ahora,
  });
  const cargado = await tx.abonos.porId(empresaId, pedido.id);
  if (!entro) return cargado === null ? err("ABONO_REPETIDO") : repetido(cargado, pedido);
  if (cargado === null) throw new Error("el abono recién escrito no se puede leer");
  await dejarConstancia(tx, contexto, previo.valor.persona, "ABONO_CARGADO", cargado, null);
  return ok({ abono: cargado, yaExistia: false });
}

/**
 * Cargar el abono de un cliente a un plan (guard `abonos.gestionar`; la sucursal en el alcance; el cliente activo; el plan, un producto activo que se vende; desde el mes en curso hasta un año
 * adelante). Repetición (`CLAVE_DE_IDEMPOTENCIA`): el mismo pedido devuelve el ya cargado sin escribir ni auditar; el mismo id con otros datos es `CLAVE_REUTILIZADA`. Concurrencia: dos altas del
 * mismo cliente y plan que se pisen en algún mes dejan una sola (la exclusión de 0440); la otra recibe `ABONO_REPETIDO`.
 */
export function armarDarDeAltaAbono(dependencias: DependenciasDeAbonos) {
  return async function darDeAltaAbono(
    contexto: ContextoOperativo,
    entrada: EntradaDeDarDeAltaAbono,
  ): Promise<R<SalidaDeAlta>> {
    const ids = [entrada.id, entrada.sucursalId, entrada.parteId, entrada.productoId];
    if (!ids.every(esId)) return err("IDENTIFICADOR_INVALIDO");
    const mes = mesCalendarioDesdeTexto(entrada.desdeMes);
    if (!mes.ok) return err("MES_INVALIDO");
    const pedido: Pedido = {
      id: entrada.id,
      sucursalId: entrada.sucursalId,
      parteId: entrada.parteId,
      productoId: entrada.productoId,
      desdeMes: mes.valor,
    };
    const resultado = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      cargar(tx, dependencias, contexto, pedido),
    );
    // Quien tiene alcance «todas» pasa el alcance con una sucursal que no es de la empresa: la frena la clave foránea.
    if (
      !resultado.ok &&
      esErrorDePersistencia(resultado.error) &&
      resultado.error.tipo === "Referencia" &&
      resultado.error.restriccion === "abono_sucursal_fkey"
    ) {
      return err("SUCURSAL_NO_ENCONTRADA");
    }
    return resultado;
  };
}
