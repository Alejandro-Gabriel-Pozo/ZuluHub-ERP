import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { restar, importeDesdeTexto, importeATexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { PersonaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  cuentaPorId,
  descontarLoPerdidoEnTx,
  idDerivado,
  lineaPorId,
  type StockParaPerdidas,
  type TxDeVentas,
} from "../../ventas/publico";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { DestinoDeLoAnulado } from "../persistencia/repositorio-de-anulaciones";
import {
  anularItemEnviadoEnTx,
  type EntradaDeAnularItemEnviado,
  type SalidaDeAnularItemEnviado,
} from "./anulaciones";
import { prepararComando, traducir } from "./comun";
import type { DependenciasDeComandas, TxDeComandas } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeComandas } from "./errores";

type R<S> = Resultado<S, ErrorDeComandas>;

/** Hasta cuántos conflictos de serialización se repite una anulación (el repetido es seguro: ids derivados). */
const REINTENTOS_AL_ANULAR = 10;

export type EntradaDeAnularConRegistro = EntradaDeAnularItemEnviado &
  Readonly<{
    /**
     * Qué pasó con el producto: `VOLVIO_O_NO_SE_PREPARO` o `SE_PERDIO`. Lo elige quien anula. Vacío solo vale con la parte de un plato que se sigue haciendo (no se le
     * pregunta); si al anular resulta que era la última, no se asume nada: `CUENTA_CAMBIO` y no se anula (es stock).
     */
    destino: string;
  }>;

const DESTINOS_QUE_SE_ELIGEN = ["VOLVIO_O_NO_SE_PREPARO", "SE_PERDIO"] as const;
const esDestino = (v: string): v is (typeof DESTINOS_QUE_SE_ELIGEN)[number] =>
  (DESTINOS_QUE_SE_ELIGEN as readonly string[]).includes(v);

/**
 * Anular un ítem ya enviado POR PEDIDO DE UNA PERSONA (dueño, 25/12/2026, plan B): la anulación de siempre y, en la MISMA transacción, su registro (`anulacion_posterior`, 0260) con el importe que
 * dejó de cobrarse y el destino; lo que se perdió se descuenta del stock. Repetir no registra ni descuenta dos veces (una fila por línea, una salida por anulación). «Cerrar sin consumo» no pasa
 * por acá: es su propio hecho.
 */
export async function anularYRegistrarEnTx(
  tx: TxDeComandas,
  contexto: ContextoOperativo,
  persona: PersonaId,
  stock: StockParaPerdidas<TxDeVentas> | undefined,
  entrada: EntradaDeAnularConRegistro,
  reglas: ReglasDeEmpresa,
): Promise<R<SalidaDeAnularItemEnviado>> {
  const { empresaId } = contexto;
  const { destino, ...pedido } = entrada;
  if (destino !== "" && !esDestino(destino)) return err("DESTINO_INVALIDO");

  // La foto de antes: el total y la línea. Si algo no está, la anulación lo rechaza con su propio motivo.
  const antes = await cuentaPorId(tx, empresaId, entrada.cuentaId);
  const linea = antes === null ? null : await lineaPorId(tx, empresaId, entrada.lineaId);
  const anulada = await anularItemEnviadoEnTx(tx, contexto, persona, pedido, reglas);
  if (!anulada.ok || anulada.valor.yaExistia || antes === null || linea === null) return anulada;

  const despues = await cuentaPorId(tx, empresaId, entrada.cuentaId);
  if (despues === null) return err("CUENTA_NO_ENCONTRADA");
  const importe = importeATexto(
    restar(
      importeDesdeTexto(ARS, antes.totalProvisorio),
      importeDesdeTexto(ARS, despues.totalProvisorio),
    ),
  );
  // Sin papel a cocina = la parte de un plato compartido que se sigue haciendo: se deja de cobrar, pero el producto no se perdió ni volvió.
  const sigueEnCocina = anulada.valor.trabajoId === "";
  // Devolver un error deshace toda la transacción: la anulación de recién no queda.
  if (!sigueEnCocina && !esDestino(destino)) return err("CUENTA_CAMBIO");
  const queFue: DestinoDeLoAnulado = sigueEnCocina || !esDestino(destino) ? "NO_APLICA" : destino;
  const cantidad = sigueEnCocina ? linea.cantidad : entrada.cantidad;
  const id = idDerivado("comandas.anulacion", empresaId, linea.id);

  let movimientoDeStockId: string | null = null;
  if (queFue === "SE_PERDIO") {
    const perdido = await descontarLoPerdidoEnTx(tx, contexto, stock, {
      anulacionId: id,
      sucursalId: antes.sucursalId,
      linea,
      cantidad,
    });
    if (!perdido.ok) return perdido;
    movimientoDeStockId = perdido.valor.movimientoId;
  }
  await tx.anulacionesPosteriores.insertar(empresaId, {
    id,
    sucursalId: antes.sucursalId,
    cuentaId: antes.id,
    lineaId: linea.id,
    avisoId: sigueEnCocina ? null : anulada.valor.avisoId,
    cantidad,
    importe,
    motivo: entrada.motivo.trim(),
    destino: queFue,
    movimientoDeStockId,
    anuladaPor: persona,
    anuladaEn: contexto.ahora,
  });
  return ok(anulada.valor);
}

async function anularItem(
  tx: TxDeComandas,
  dependencias: DependenciasDeComandas,
  contexto: ContextoOperativo,
  entrada: EntradaDeAnularConRegistro,
): Promise<R<SalidaDeAnularItemEnviado>> {
  // El guard exige lo que la declaración del caso dice (`accionesDeCaso`), ni más ni menos.
  const persona = await prepararComando(
    tx,
    contexto,
    dependencias.reglas,
    accionesDeCaso(DECLARACIONES.anularItemEnviado),
  );
  if (!persona.ok) return persona;
  return anularYRegistrarEnTx(
    tx,
    contexto,
    persona.valor,
    dependencias.stock,
    entrada,
    dependencias.reglas,
  );
}

export function armarAnularItemEnviado(dependencias: DependenciasDeComandas) {
  return async function anularItemEnviado(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularConRegistro,
  ): Promise<R<SalidaDeAnularItemEnviado>> {
    const resultado = await dependencias.transacciones.ejecutar(
      { contexto, reintentos: REINTENTOS_AL_ANULAR },
      (tx) => anularItem(tx, dependencias, contexto, entrada),
    );
    return traducir(resultado);
  };
}
