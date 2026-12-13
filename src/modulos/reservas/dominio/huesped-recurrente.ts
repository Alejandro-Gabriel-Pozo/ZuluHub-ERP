import { emailDeContactoDesdeTexto } from "../../../primitivas/contacto/email";
import { telefonoDesdeTexto } from "../../../primitivas/contacto/telefono";
import { documentoDelTitular, type DocumentoDelTitular } from "./estadias";

/**
 * Las reglas puras del aviso «Este huésped ya se alojó antes» de «Cargar reserva» (DEC-RES-045): de lo que el operador escribió, qué señales valen para reconocer a un huésped que ya se alojó. Sin
 * base, sin reloj y sin azar. Una señal inválida (documento mal formado, teléfono con menos de 8 dígitos, correo sin forma) NO cuenta y no da error: el aviso es una ayuda, no una validación. El nombre
 * nunca es una señal. Pruebas: `huesped-recurrente.test.ts`.
 */

/** SUPUESTO (DEC-RES-045): con menos dígitos que esto un teléfono es demasiado corto para reconocer a nadie (un interno, medio número) y no cuenta. */
export const DIGITOS_MINIMOS_DEL_TELEFONO = 8;
/** SUPUESTO (DEC-RES-045): se compara por los últimos 10 dígitos, así el prefijo del país y el 9 de celular no separan un mismo número. Lo repite la expresión indexada de la migración 0177. */
export const DIGITOS_DE_LA_CLAVE_DEL_TELEFONO = 10;

/**
 * La clave con la que se compara un teléfono: sus dígitos, y de ellos los últimos 10. `null` si el texto no es un teléfono válido o tiene menos de `DIGITOS_MINIMOS_DEL_TELEFONO` dígitos.
 * Es la MISMA cuenta que la base hace con `right(regexp_replace(telefono, '\D', '', 'g'), 10)` (índice `estadia_por_telefono_idx`).
 */
export function claveDeTelefono(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const telefono = telefonoDesdeTexto(texto);
  if (!telefono.ok) return null;
  const digitos = telefono.valor.replace(/[^0-9]/g, "");
  if (digitos.length < DIGITOS_MINIMOS_DEL_TELEFONO) return null;
  return digitos.slice(-DIGITOS_DE_LA_CLAVE_DEL_TELEFONO);
}

/** Lo que se escribió en el formulario; todo opcional y sin forma garantizada. */
export type DatosParaReconocerAlHuesped = Readonly<{
  documentoTipo?: unknown;
  documentoNumero?: unknown;
  telefono?: unknown;
  email?: unknown;
}>;

/** Las señales válidas, ya en la forma en que se guardan; `null` donde no hay señal. */
export type SenalesDelHuesped = Readonly<{
  documento: DocumentoDelTitular | null;
  telefono: string | null;
  email: string | null;
}>;

export function senalesDelHuesped(datos: DatosParaReconocerAlHuesped): SenalesDelHuesped {
  const documento = documentoDelTitular(datos.documentoTipo, datos.documentoNumero);
  const email = typeof datos.email === "string" ? emailDeContactoDesdeTexto(datos.email) : null;
  return {
    documento: documento.ok ? documento.valor : null,
    telefono: claveDeTelefono(datos.telefono),
    email: email !== null && email.ok ? email.valor : null,
  };
}

export function hayAlgunaSenal(s: SenalesDelHuesped): boolean {
  return s.documento !== null || s.telefono !== null || s.email !== null;
}
