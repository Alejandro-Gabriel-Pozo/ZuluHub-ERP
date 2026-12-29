import { err, ok, type Resultado } from "../resultado/resultado";
import { FORMA_DEL_IMPORTE } from "./forma-del-importe";

/**
 * UN IMPORTE COMO LO LEE UNA PERSONA EN ARGENTINA, SIN SÍMBOLO (el papel del ticket; maqueta de venta rápida: «3.000,00»). Entra el texto decimal canónico
 * («3000.00», «1500.5», «5») y sale con miles con punto y SIEMPRE dos decimales con coma («3.000,00», «1.500,50», «5,00»). Solo texto a texto: sin `Number`, `Intl`
 * ni `toLocaleString` (un importe nunca pasa por coma flotante). Declara lo permitido (`FORMA_DEL_IMPORTE`: dígitos, hasta 9 enteros y hasta 2 decimales, sin signo);
 * cualquier otra cosa es `IMPORTE_NO_MOSTRABLE` y quien llama no saca papel a medias.
 * Previene: un importe del papel escrito como lo guarda la base («3000.00») cuando la maqueta aprobada lo muestra «3.000,00».
 */
export type ErrorDeImporteParaMostrar = "IMPORTE_NO_MOSTRABLE";

export function importeParaMostrar(texto: string): Resultado<string, ErrorDeImporteParaMostrar> {
  if (!FORMA_DEL_IMPORTE.test(texto)) return err("IMPORTE_NO_MOSTRABLE");
  return ok(conMilesYCentavos(texto));
}

/** Lo que entra en una columna de dinero de la base (`numeric(18,2)`): hasta 16 enteros y 2 decimales, sin signo. */
const FORMA_DEL_IMPORTE_GUARDADO = /^[0-9]{1,16}(\.[0-9]{1,2})?$/;

/**
 * Lo mismo para un importe que ya está GUARDADO y puede ser más grande que lo que se tipea en una venta: la factura de un proveedor o un pedido de pago de miles de millones.
 * Previene: un correo que no se arma porque el total no entra en el tope de lo que se tipea.
 */
export function importeGuardadoParaMostrar(
  texto: string,
): Resultado<string, ErrorDeImporteParaMostrar> {
  if (!FORMA_DEL_IMPORTE_GUARDADO.test(texto)) return err("IMPORTE_NO_MOSTRABLE");
  return ok(conMilesYCentavos(texto));
}

function conMilesYCentavos(texto: string): string {
  const punto = texto.indexOf(".");
  const enteros = punto === -1 ? texto : texto.slice(0, punto);
  const decimales = punto === -1 ? "" : texto.slice(punto + 1);
  const conMiles = enteros.replace(/\B(?=(\d{3})+$)/g, ".");
  return `${conMiles},${decimales.padEnd(2, "0")}`;
}

/** Un precio unitario trae hasta 6 decimales (`numeric(18,6)`): como lo guarda la base, «500.000000». */
const PRECIO_CON_MAS_DE_DOS_DECIMALES = /^\d+\.\d{2}\d*[1-9]$/;

/**
 * UN PRECIO UNITARIO PARA EL PAPEL: se quitan SOLO los ceros que sobran y NUNCA se redondea. Si de verdad tiene más de 2 decimales no hay forma fiel de escribirlo
 * y es `null`: quien arma el papel no pone ese renglón. Previene: un papel que no sale porque la base guarda «500.000000», y un precio redondeado que no multiplica.
 */
export function precioUnitarioParaMostrar(
  texto: string,
): Resultado<string | null, ErrorDeImporteParaMostrar> {
  const sinCeros = /\.\d+$/.test(texto) ? texto.replace(/0+$/, "").replace(/\.$/, "") : texto;
  return PRECIO_CON_MAS_DE_DOS_DECIMALES.test(sinCeros) ? ok(null) : importeParaMostrar(sinCeros);
}
