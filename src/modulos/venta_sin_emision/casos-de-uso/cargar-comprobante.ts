import type { ContextoOperativo } from "../../../contexto/contexto";
import { err } from "../../../primitivas/resultado/resultado";
import { prepararCaso } from "./comun";
import type { DependenciasDeVentaSinEmision } from "./contrato";
import { validarPedido, type DatosDelComprobante } from "./pedido-de-comprobante";
import {
  claveValida,
  registrarComprobante,
  type R,
  type SalidaDeCargarComprobante,
} from "./registrar-comprobante";
import { traducirErrores } from "./traducir";
import { ERRORES_DE_VINCULO } from "./vinculos-en-tx";

export type EntradaDeCargarComprobante = DatosDelComprobante &
  Readonly<{
    /** La genera la pantalla por intento: es la clave de idempotencia de la carga (el mismo pedido repetido trae la misma clave). */
    clave: string;
  }>;

/**
 * Cargar a mano una factura o una nota que se hizo AFUERA (CVC-2c; guard `ventas_cargadas.cargar`, sucursal del punto en el alcance). Nunca emite ni toca ARCA ni crea un cobro
 * (DEC-CVC-001 y 012). El servidor recalcula el desglose desde las líneas (centavos enteros, IVA half-up) y lo compara con el total del papel; la letra tiene que ser una de las
 * permitidas por la condición del emisor a la fecha del comprobante; una factura sin cliente ni documento que llega al tope de consumidor final se rechaza (falla cerrado sin tope).
 * Nace REGISTRADO, con medio de pago o «a cuenta» (Pendiente de cobro). El número no se renumera: si ya hay uno vigente en el punto y tipo, `NUMERO_YA_CARGADO`.
 * Repetición (`CLAVE_DE_IDEMPOTENCIA`): el MISMO pedido otra vez (misma clave, mismo contenido) devuelve lo ya cargado (`yaExistia`) sin escribir ni auditar; la misma clave con otro
 * contenido es `CLAVE_REUTILIZADA`. Concurrencia: dos cargas del mismo número a la vez dejan UN comprobante vigente (el alta es `INSERT ... ON CONFLICT DO NOTHING` sobre las únicas de la
 * base y quien pierde recibe `NUMERO_YA_CARGADO`); dos notas de crédito que juntas superan la factura, las turna la base con la factura bloqueada. Cabecera, líneas, importes por
 * alícuota y auditoría entran en UNA transacción: o entra todo o no entra nada.
 */
export function armarCargarComprobante(dependencias: DependenciasDeVentaSinEmision) {
  return async function cargarComprobante(
    contexto: ContextoOperativo,
    entrada: EntradaDeCargarComprobante,
  ): Promise<R<SalidaDeCargarComprobante>> {
    if (!claveValida(entrada.clave)) return err("CLAVE_INVALIDA");
    const pedido = validarPedido(entrada, contexto.ahora);
    if (!pedido.ok) return pedido;
    return traducirErrores(
      await dependencias.transacciones.ejecutar({ contexto }, async (tx) => {
        const previo = await prepararCaso(
          tx,
          contexto,
          dependencias.reglas,
          "ventas_cargadas.cargar",
        );
        if (!previo.ok) return previo;
        return registrarComprobante(
          tx,
          contexto,
          previo.valor.persona,
          entrada.clave,
          pedido.valor,
          null,
        );
      }),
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
        "RECEPTOR_INVALIDO",
        "REFERENCIA_INVALIDA",
        "CAE_INVALIDO",
        "TOTAL_FUERA_DE_RANGO",
        ...ERRORES_DE_VINCULO,
      ],
    );
  };
}
