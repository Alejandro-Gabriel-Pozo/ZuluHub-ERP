import { CIEN_POR_CIENTO, type Porcentaje } from "../cantidad/interno";
import { dividirRedondeando } from "../cantidad/redondeo-entero";
import { crearPrecioUnitario, ESCALA_DE_PRECIO, type PrecioUnitario } from "./interno";
import type { Politica } from "./redondeo";

/**
 * El precio unitario SIN IVA de un precio unitario CON IVA incluido: `precio ÷ (1 + alícuota / 100)`, redondeado a `DECIMALES_DEL_NETO_UNITARIO` con
 * la política de redondeo dada (ADR-006; la vigente es `POLITICA_VIGENTE`). Es lo que imprime la Factura A (decisión del dueño, 12/12/2026): el papel
 * muestra el neto unitario con 4 decimales, como lo carga el portal de ARCA (con 2 decimales el neto de una noche de $ 168.000 al 21 %, $ 138.842,9752,
 * ya no cierra: tres noches darían $ 416.528,94 contra $ 416.528,93). Con alícuota cero no hay IVA que quitar: devuelve el mismo precio, sin
 * redondearlo. Aritmética `bigint` exacta: ni `Number` ni `parseFloat` (ADR-006). Es solo para MOSTRAR: no entra en ningún total ni se informa a ARCA.
 * Previene: un neto impreso con una diferencia de centavos contra el total, o redondeado con otro criterio que el del resto del sistema.
 * Chequeo: `precio-neto.test.ts` (los tres precios de la guía de ARCA, empates y propiedad del error máximo).
 */
export const DECIMALES_DEL_NETO_UNITARIO = 4;

export function netoUnitarioDeUnPrecioConIva(
  precio: PrecioUnitario,
  alicuota: Porcentaje,
  politica: Politica,
): PrecioUnitario {
  if (alicuota.unidades === 0n) return precio;
  // El neto exacto en unidades de precio (escala 6) es `precio × 100 % ÷ (100 % + alícuota)`; se redondea a la escala del neto y se vuelve a la del precio.
  const paso = 10n ** BigInt(ESCALA_DE_PRECIO - DECIMALES_DEL_NETO_UNITARIO);
  const enLaEscalaDelNeto = dividirRedondeando(
    precio.unidades * CIEN_POR_CIENTO,
    (CIEN_POR_CIENTO + alicuota.unidades) * paso,
    politica,
  );
  return crearPrecioUnitario(enLaEscalaDelNeto * paso);
}
