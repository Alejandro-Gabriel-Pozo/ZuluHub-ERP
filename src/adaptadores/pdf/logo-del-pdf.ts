import { jpegParaPdf } from "../../capacidades/activos/jpeg-para-pdf";
import {
  LADO_MAXIMO_DE_LOGO_EXTERNO,
  PESO_MAXIMO_DE_LOGO_EXTERNO,
} from "../../capacidades/activos/proveedores-de-imagen";
import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";

/**
 * El logo del PDF (DEC-FIS-054). Entra como texto `data:image/jpeg;base64,…` y acá se vuelve a leer, sin confiar en quien lo armó: forma permitida del texto, largo acotado por el tope de peso del logo,
 * y el JPEG pasa otra vez por la lista de permitidos de `jpegParaPdf` (sin metadatos, base, gris o YCbCr, de 1 a 240 de lado). Lo que no cierra es un error con nombre y el PDF sale sin logo.
 * Previene: embeber en una factura bytes que el traedor nunca vio (un `data:` de otro formato, un JPEG progresivo o con EXIF) si algún día otra vía arma la hoja. Chequeo: `logo-del-pdf.test.ts`.
 */

export type MotivoDeFallaDelLogo = "LOGO_INVALIDO" | "EMBEBIDO";

/** Lo que lanza el pincel cuando pdfkit no puede embeber el logo: el PDF se rehace entero sin logo (nunca queda una hoja a medias). */
export class LogoNoSePudoEmbeber extends Error {
  constructor() {
    super("el logo no se pudo embeber en el PDF");
    this.name = "LogoNoSePudoEmbeber";
  }
}

const FORMA_DEL_LOGO = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;
/** Base64 de lo más pesado que acepta el traedor, con su prefijo: más largo que eso no es un logo. */
const LARGO_MAXIMO_DEL_TEXTO = Math.ceil((PESO_MAXIMO_DE_LOGO_EXTERNO * 4) / 3) + 64;

export function logoListoParaElPdf(
  logo: string | null | undefined,
): Resultado<Uint8Array | null, "LOGO_INVALIDO"> {
  if (logo === null || logo === undefined) return ok(null);
  if (logo.length > LARGO_MAXIMO_DEL_TEXTO) return err("LOGO_INVALIDO");
  const base64 = FORMA_DEL_LOGO.exec(logo)?.[1];
  if (base64 === undefined) return err("LOGO_INVALIDO");
  const limpio = jpegParaPdf(
    new Uint8Array(Buffer.from(base64, "base64")),
    LADO_MAXIMO_DE_LOGO_EXTERNO,
  );
  return limpio.ok ? ok(limpio.valor) : err("LOGO_INVALIDO");
}
