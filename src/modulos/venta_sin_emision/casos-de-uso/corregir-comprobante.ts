import type { ContextoOperativo } from "../../../contexto/contexto";
import { err } from "../../../primitivas/resultado/resultado";
import { textoDeUnaLineaDesdeTexto } from "../../../primitivas/texto/texto-de-una-linea";
import { dejarConstancia, exigirLaSucursal, prepararCaso } from "./comun";
import type { DependenciasDeVentaSinEmision } from "./contrato";
import {
  claveValida,
  ES_UUID,
  huellaDeUnPedido,
  registrarComprobante,
  validarPedido,
  yaCargado,
  type DatosDelComprobante,
  type R,
  type SalidaDeCargarComprobante,
} from "./registrar-comprobante";
import { traducirErrores } from "./traducir";
import { ERRORES_DE_VINCULO } from "./vinculos-en-tx";

export type EntradaDeCorregirComprobante = Readonly<{
  /** La clave del comprobante NUEVO (la genera la pantalla por intento). */
  clave: string;
  comprobanteId: string;
  versionEsperada: number;
  /** Por qué se corrige: queda como el motivo de la anulación del comprobante anterior. */
  motivo: string;
  /** Lo que dice el papel, ya corregido (punto, tipo, número, fecha, líneas, receptor, cobro...). */
  corregido: DatosDelComprobante;
}>;

/**
 * Corregir un comprobante cargado (CVC-2c; guard `ventas_cargadas.corregir`, la sucursal del comprobante y la del punto nuevo en el alcance): no pisa nada. ANULA el registro erróneo
 * (con su motivo, quién y cuándo) y CREA el correcto con `reemplaza_a`, en UNA transacción: o quedan los dos o ninguno. El número anulado queda libre, así que el correcto puede ser el
 * mismo número. Solo se corrige un comprobante pendiente o registrado; una factura con notas vigentes no se corrige hasta anular las notas (`FACTURA_CON_NOTAS_VIGENTES`). El comprobante se
 * toma `FOR UPDATE` con control de versión: dos correcciones a la vez se turnan y la segunda ve el comprobante ya anulado (`COMPROBANTE_ANULADO`). El comprobante nuevo pasa por las MISMAS
 * reglas que una carga (letra del emisor, tope de consumidor final, conceptos activos, número no repetido).
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`): el MISMO pedido otra vez (misma clave y contenido, incluido el comprobante que reemplaza) devuelve lo corregido (`yaExistia`) sin escribir ni
 * auditar; la misma clave con otro contenido es `CLAVE_REUTILIZADA`.
 */
export function armarCorregirComprobante(dependencias: DependenciasDeVentaSinEmision) {
  return async function corregirComprobante(
    contexto: ContextoOperativo,
    entrada: EntradaDeCorregirComprobante,
  ): Promise<R<SalidaDeCargarComprobante>> {
    const { empresaId } = contexto;
    if (!claveValida(entrada.clave)) return err("CLAVE_INVALIDA");
    if (!ES_UUID.test(entrada.comprobanteId)) return err("IDENTIFICADOR_INVALIDO");
    const motivo = textoDeUnaLineaDesdeTexto(entrada.motivo, { maximo: 500, exigirUnaLetra: true });
    if (!motivo.ok) return err("MOTIVO_INVALIDO");
    const pedido = validarPedido(entrada.corregido, contexto.ahora);
    if (!pedido.ok) return pedido;
    return traducirErrores(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCargarComprobante>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            dependencias.reglas,
            "ventas_cargadas.corregir",
          );
          if (!previo.ok) return previo;
          const anterior = await tx.comprobantesCargados.bloquear(empresaId, entrada.comprobanteId);
          if (anterior === null) return err("COMPROBANTE_NO_ENCONTRADO");
          const alcance = await exigirLaSucursal(tx, contexto, anterior.sucursalId);
          if (!alcance.ok) return alcance;
          const repetido = await yaCargado(
            tx,
            contexto,
            entrada.clave,
            huellaDeUnPedido(pedido.valor, anterior.id),
          );
          if (repetido !== null) return repetido;
          if (anterior.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
          if (anterior.version !== entrada.versionEsperada) return err("VERSION_DESACTUALIZADA");
          const liberados = (
            await tx.vinculosDeCobros.vigentesDelComprobante(empresaId, anterior.id)
          ).map((v) => v.cobroId);
          const anulado = await tx.comprobantesCargados.anular(
            empresaId,
            anterior.id,
            anterior.version,
            previo.valor.persona,
            motivo.valor,
          );
          if (anulado === null) return err("VERSION_DESACTUALIZADA");
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "COMPROBANTE_DE_VENTA_CARGADO_ANULADO",
            entidad: "comprobante_de_venta_cargado",
            entidadId: anterior.id,
            antes: { estado: anterior.estado },
            despues: { estado: "ANULADO", motivo: motivo.valor, cobrosLiberados: liberados },
          });
          return registrarComprobante(
            tx,
            contexto,
            previo.valor.persona,
            entrada.clave,
            pedido.valor,
            anterior.id,
          );
        },
      ),
      [
        "NUMERO_YA_CARGADO",
        "PUNTO_NO_ENCONTRADO",
        "PUNTO_INACTIVO",
        "SUCURSAL_NO_ENCONTRADA",
        "MEDIO_DE_PAGO_NO_VALIDO",
        "CLIENTE_NO_ENCONTRADO",
        "CONCEPTO_NO_ENCONTRADO",
        "NOTA_NO_CORRESPONDE_A_SU_FACTURA",
        "NOTA_DE_CREDITO_SUPERA_EL_SALDO",
        "LINEAS_NO_CIERRAN",
        "FACTURA_CON_NOTAS_VIGENTES",
        "RECEPTOR_INVALIDO",
        "REFERENCIA_INVALIDA",
        "CAE_INVALIDO",
        "MOTIVO_INVALIDO",
        "TOTAL_FUERA_DE_RANGO",
        ...ERRORES_DE_VINCULO,
      ],
    );
  };
}
