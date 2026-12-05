import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import type { LibroIvaCompras } from "../dominio/libro-iva/datos";
import {
  armarElLibro,
  FILAS_MAXIMAS_DEL_LIBRO,
  mesesDelLibro,
  TAMANO_DE_TANDA_DEL_LIBRO,
} from "../dominio/libro-iva/armar-libro";
import type { ComprobanteParaElLibro } from "../dominio/libro-iva/datos";
import type { TxDeConsultasDeCompras } from "./contrato";

/**
 * El Libro IVA Compras de un rango de meses (PR-LIVA-1). SOLO LECTURA, dentro de la transacción de solo lectura de `leer` (que ya pidió `compras.exportar` y `costos.ver` al guard). Todo filtra por la
 * empresa del contexto. El libro es del CUIT de la empresa: con alcance menor que TODAS las sucursales, `SUCURSAL_FUERA_DE_ALCANCE` SIN leer nada. Entrada inválida o más de 12 meses: `PERIODO_INVALIDO`
 * (también sin leer). Por encima del tope de filas rechaza el pedido entero (`LIBRO_DEMASIADO_GRANDE`): nunca un libro truncado que parece completo.
 *
 * Cada comprobante se lee UNA vez (por id, de a tandas) y aporta de ese mismo dato sus dos filas posibles (la suya y la de su anulación), así que una anulación que entra a mitad de la lectura no puede
 * dejar una fila sola ni contarse dos veces.
 */

export type { LibroIvaCompras };

export type EntradaDelLibroIva = Readonly<{
  /** Fechas civiles `AAAA-MM-DD`: el libro cubre los meses completos entre la de `desde` y la de `hasta`. */
  desde: string;
  hasta: string;
}>;

type RLibro = Resultado<
  LibroIvaCompras,
  "SUCURSAL_FUERA_DE_ALCANCE" | "PERIODO_INVALIDO" | "LIBRO_DEMASIADO_GRANDE"
>;

export async function libroIvaComprasDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: EntradaDelLibroIva,
  /** El tope de filas; solo las pruebas lo cambian. */
  filasMaximas: number = FILAS_MAXIMAS_DEL_LIBRO,
): Promise<RLibro> {
  if ((await tx.autorizacion.sucursalesDelActor(contexto)) !== "TODAS") {
    return err("SUCURSAL_FUERA_DE_ALCANCE");
  }
  if (!fechaCivilDesdeTexto(entrada.desde).ok || !fechaCivilDesdeTexto(entrada.hasta).ok) {
    return err("PERIODO_INVALIDO");
  }
  const meses = mesesDelLibro(entrada.desde, entrada.hasta);
  if (!meses.ok) return err("PERIODO_INVALIDO");
  const { empresaId } = contexto;
  const rango = meses.valor;
  if ((await tx.libroIvaDeCompras.contar(empresaId, rango)) > filasMaximas) {
    return err("LIBRO_DEMASIADO_GRANDE");
  }
  const comprobantes: ComprobanteParaElLibro[] = [];
  for (let despuesDe: string | null = null; ;) {
    const tanda = await tx.libroIvaDeCompras.comprobantesDelRango(
      empresaId,
      rango,
      despuesDe,
      TAMANO_DE_TANDA_DEL_LIBRO,
    );
    comprobantes.push(...tanda);
    // El tope vale también para lo que se va leyendo: una carga que entra a mitad no agranda el archivo sin avisar.
    if (comprobantes.length > filasMaximas) return err("LIBRO_DEMASIADO_GRANDE");
    const ultimo = tanda.at(-1);
    if (ultimo === undefined || tanda.length < TAMANO_DE_TANDA_DEL_LIBRO) break;
    despuesDe = ultimo.id;
  }
  const libro = armarElLibro(comprobantes, {
    desde: entrada.desde,
    hasta: entrada.hasta,
    ...rango,
  });
  if (libro.filas.length > filasMaximas) return err("LIBRO_DEMASIADO_GRANDE");
  return ok(libro);
}
