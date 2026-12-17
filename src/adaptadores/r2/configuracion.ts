import { ErrorDeConfiguracion } from "../postgres/errores";

/**
 * Configuración del almacén de archivos (Cloudflare R2, adjuntos de Compras). Acá solo viven los NOMBRES de las variables de entorno:
 * los valores los carga el dueño en Vercel. Falla cerrado: si falta o es inválida cualquiera de las cuatro, no se arma el almacén.
 * Los mensajes nombran la variable y el motivo, nunca el valor.
 *
 * FICHA DE LOS DATOS (lista de permitidos): ninguna es dato de una persona; las carga el dueño y aun así se tratan como no confiables
 * (la cuenta arma el host de la URL firmada y el bucket va en la ruta).
 * - `PEDERNAL_R2_CUENTA_ID`: 32 hexadecimales en minúsculas (el identificador de cuenta de Cloudflare).
 * - `PEDERNAL_R2_BUCKET`: 3 a 63 de `a-z 0-9 -`, sin guion en los extremos (regla de nombres de bucket).
 * - `PEDERNAL_R2_ACCESS_KEY_ID`: 16 a 128 de `A-Za-z0-9`.
 * - `PEDERNAL_R2_SECRET_ACCESS_KEY`: 16 a 128 de `A-Za-z0-9/+=_-`. Es un secreto: no se registra, no se guarda.
 * Previene: un valor con `/`, `?` o `@` que cambie el host o la ruta de la URL firmada. Chequeo: `configuracion.test.ts`.
 */
export const PEDERNAL_R2_CUENTA_ID = "PEDERNAL_R2_CUENTA_ID";
export const PEDERNAL_R2_BUCKET = "PEDERNAL_R2_BUCKET";
export const PEDERNAL_R2_ACCESS_KEY_ID = "PEDERNAL_R2_ACCESS_KEY_ID";
export const PEDERNAL_R2_SECRET_ACCESS_KEY = "PEDERNAL_R2_SECRET_ACCESS_KEY";

export type ConfiguracionDeAlmacen = Readonly<{
  cuentaId: string;
  bucket: string;
  accessKeyId: string;
  /** Secreto. */
  secretAccessKey: string;
}>;

type Entorno = Readonly<Record<string, string | undefined>>;

/** El identificador de cuenta de Cloudflare: exactamente estos hexadecimales (no es un tope de texto de nadie: es el formato de ese identificador). */
const HEXADECIMALES_DE_LA_CUENTA = 32;

const FORMAS: ReadonlyArray<readonly [string, { test: (texto: string) => boolean }, string]> = [
  [
    PEDERNAL_R2_CUENTA_ID,
    { test: (t) => /^[0-9a-f]+$/.test(t) && t.length === HEXADECIMALES_DE_LA_CUENTA },
    "se esperan 32 hexadecimales en minúsculas",
  ],
  [
    PEDERNAL_R2_BUCKET,
    /^(?=.{3,63}$)[a-z0-9]+(?:-+[a-z0-9]+)*$/,
    "se esperan de 3 a 63 letras minúsculas, dígitos y guiones",
  ],
  [PEDERNAL_R2_ACCESS_KEY_ID, /^[A-Za-z0-9]{16,128}$/, "se esperan de 16 a 128 letras y dígitos"],
  [
    PEDERNAL_R2_SECRET_ACCESS_KEY,
    /^[A-Za-z0-9/+=_-]{16,128}$/,
    "tiene caracteres no admitidos o un largo fuera de 16 a 128",
  ],
];

export function leerConfiguracionDeAlmacen(entorno: Entorno): ConfiguracionDeAlmacen {
  const problemas: string[] = [];
  const valores = new Map<string, string>();
  for (const [nombre, forma, motivo] of FORMAS) {
    const texto = entorno[nombre]?.trim() ?? "";
    if (texto === "") problemas.push(`${nombre} falta`);
    else if (!forma.test(texto)) problemas.push(`${nombre} inválida: ${motivo}`);
    else valores.set(nombre, texto);
  }
  if (problemas.length > 0) {
    throw new ErrorDeConfiguracion(
      `configuración del almacén de archivos incompleta: ${problemas.join("; ")}`,
    );
  }
  return {
    cuentaId: valores.get(PEDERNAL_R2_CUENTA_ID) ?? "",
    bucket: valores.get(PEDERNAL_R2_BUCKET) ?? "",
    accessKeyId: valores.get(PEDERNAL_R2_ACCESS_KEY_ID) ?? "",
    secretAccessKey: valores.get(PEDERNAL_R2_SECRET_ACCESS_KEY) ?? "",
  };
}
