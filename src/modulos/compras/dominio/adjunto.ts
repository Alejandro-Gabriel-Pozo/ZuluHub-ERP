import { soloCaracteresPermitidosDeCatalogo } from "../../../primitivas/texto/texto-de-una-linea";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO,
  TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES,
  TIPOS_DE_CONTENIDO_PERMITIDOS,
} from "../../../puertos/almacen-de-archivos";

/**
 * Los adjuntos de Compras (0195): archivos de una factura o comprobantes de un pago, guardados en el almacén (R2); la base solo guarda sus metadatos. Reglas puras, sin reloj ni azar:
 *  · TIPO: PDF, JPG o PNG (lista de permitidos; decisión del dueño 16/12/2026, supuesto de Padre: el iPhone entrega JPG si el campo lo pide).
 *  · TAMAÑO: de 1 byte a 10 MB por archivo (decisión del dueño P4 = B); el tope de 10 adjuntos vigentes por factura o pago lo impone la base bajo bloqueo.
 *  · HUELLA: SHA-256 en hexadecimal, que el navegador declara al pedir la subida y el servidor VERIFICA leyendo lo guardado (no se confía en el almacén).
 *  · NOMBRE: es un dato para mostrar, no un motivo para rechazar la subida. Los nombres reales de un teléfono o de una Mac traen guiones bajos, paréntesis, tildes y espacios Unicode raros
 *    («Captura de pantalla … a las 10.30.45.png» lleva un espacio fino): se normaliza en UN solo lugar, acá (SUPUESTO (DEC-COM-194), sin texto nuevo).
 */
export type TipoDeArchivo = (typeof TIPOS_DE_CONTENIDO_PERMITIDOS)[number];

export const EXTENSION_POR_TIPO: Readonly<Record<TipoDeArchivo, string>> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export type ErrorDeArchivo =
  "ARCHIVO_TIPO_NO_ADMITIDO" | "ARCHIVO_TAMANO_INVALIDO" | "ARCHIVO_HUELLA_INVALIDA";

export function esTipoDeArchivo(valor: string): valor is TipoDeArchivo {
  return (TIPOS_DE_CONTENIDO_PERMITIDOS as readonly string[]).includes(valor);
}

const HUELLA = /^[0-9a-f]{64}$/;
const EXTENSION = /\.([A-Za-z0-9]{1,5})$/;

/**
 * El nombre para mostrar: cada carácter fuera de la lista de permitidos del catálogo (y todo espacio Unicode) pasa a espacio, se colapsan los espacios, no empieza con `+` ni `-`, entra en
 * `LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO` conservando la extensión y, si queda vacío o sin letras, es un nombre neutro derivado del tipo («Archivo.pdf»). Siempre devuelve un nombre que la base acepta.
 */
export function nombreDeArchivoParaMostrar(nombre: string, tipo: TipoDeArchivo): string {
  return nombreNormalizado(nombre, `Archivo.${EXTENSION_POR_TIPO[tipo]}`);
}

/** La misma limpieza para cualquier archivo (también el que llega por correo y se rechaza, que no tiene tipo): con `neutro` si no queda un nombre. */
export function nombreNormalizado(nombre: string, neutro: string): string {
  const limpio = Array.from(nombre.normalize("NFC"), (c) =>
    soloCaracteresPermitidosDeCatalogo(c) && c !== " " ? c : " ",
  )
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[+-]+\s*/, "");
  if (limpio === "" || !/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(limpio)) return neutro;
  const letras = Array.from(limpio);
  if (letras.length <= LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO) return limpio;
  const extension = EXTENSION.exec(limpio)?.[0] ?? "";
  const resto = Array.from(extension);
  const cuerpo = letras
    .slice(0, LARGO_MAXIMO_DEL_NOMBRE_DE_ARCHIVO - resto.length)
    .join("")
    .trimEnd();
  return `${cuerpo}${extension}`;
}

export type DatosDeLaSubida = Readonly<{
  nombre: string;
  tipo: TipoDeArchivo;
  tamanoEnBytes: number;
  huellaSha256: string;
}>;

/** Valida lo que declara el navegador al pedir la subida y arma los datos (con el nombre ya normalizado). Primer motivo que falle: tipo, tamaño, huella. */
export function datosDeLaSubidaDesdeEntrada(
  entrada: Readonly<{ nombre: string; tipo: string; tamanoEnBytes: number; huellaSha256: string }>,
): Resultado<DatosDeLaSubida, ErrorDeArchivo> {
  if (!esTipoDeArchivo(entrada.tipo)) return err("ARCHIVO_TIPO_NO_ADMITIDO");
  if (
    !Number.isSafeInteger(entrada.tamanoEnBytes) ||
    entrada.tamanoEnBytes < 1 ||
    entrada.tamanoEnBytes > TAMANO_MAXIMO_DE_ARCHIVO_EN_BYTES
  ) {
    return err("ARCHIVO_TAMANO_INVALIDO");
  }
  const huella = entrada.huellaSha256.trim().toLowerCase();
  if (!HUELLA.test(huella)) return err("ARCHIVO_HUELLA_INVALIDA");
  return ok({
    nombre: nombreDeArchivoParaMostrar(entrada.nombre, entrada.tipo),
    tipo: entrada.tipo,
    tamanoEnBytes: entrada.tamanoEnBytes,
    huellaSha256: huella,
  });
}

/** Las claves del objeto en el almacén: atadas a la empresa y al id (la base lo exige con un CHECK). */
export const clavePendienteDe = (empresa: string, subida: string): string =>
  `pendientes/${empresa}/${subida}`;
export const claveDefinitivaDe = (empresa: string, adjunto: string): string =>
  `archivos/${empresa}/${adjunto}`;
