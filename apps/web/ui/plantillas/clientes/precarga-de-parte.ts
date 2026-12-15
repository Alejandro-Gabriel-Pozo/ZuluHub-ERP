import { emailDeContactoDesdeTexto } from "../../../../../src/primitivas/contacto/email";
import { telefonoDesdeTexto } from "../../../../../src/primitivas/contacto/telefono";
import {
  TIPOS_DE_DOCUMENTO_DE_IDENTIDAD,
  numeroDeDocumentoDesdeTexto,
  type TipoDeDocumentoDeIdentidad,
} from "../../../../../src/primitivas/identificacion-fiscal/documento";
import { nombreODenominacionDesdeTexto } from "../../../../../src/primitivas/texto/nombre-o-razon-social";
import { rutaDeVueltaValida } from "../../navegacion/ruta-de-vuelta";
import { RUTA_DE_LA_PARTE_NUEVA } from "./modelo-de-directorio";

/**
 * La precarga de `/clientes/nuevo` desde la dirección (DEC-RES-048): otra pantalla (hoy, la ficha de la reserva) manda `nombre`, `documentoTipo`, `documentoNumero`, `telefono` y `email` y el formulario nace
 * con eso escrito; la persona SIEMPRE corrige y confirma a mano. Son datos personales en la dirección (lo aceptó el dueño). Lista de permitidos: solo esas cinco claves; cada una se acepta si pasa la regla de
 * SU primitiva (con su largo máximo) y se descarta sin error si no; el documento solo si el tipo es uno de los cinco y el número es válido para ese tipo. La naturaleza es siempre «Persona» y el nombre
 * va entero, sin partir ni adivinar el apellido. Clientes no conoce a quien la manda. Pura. Chequeo: `test/web/precarga-de-parte.test.ts`.
 */
export type PrecargaDeParte = Readonly<{
  nombre: string;
  documentoTipo: string;
  documentoNumero: string;
  telefono: string;
  email: string;
}>;

export const SIN_PRECARGA: PrecargaDeParte = {
  nombre: "",
  documentoTipo: "",
  documentoNumero: "",
  telefono: "",
  email: "",
};

type Parametros = Readonly<Record<string, string | string[] | undefined>>;

const unico = (params: Parametros, clave: string): string =>
  typeof params[clave] === "string" ? params[clave] : "";

const esTipoDeDocumento = (t: string): t is TipoDeDocumentoDeIdentidad =>
  (TIPOS_DE_DOCUMENTO_DE_IDENTIDAD as readonly string[]).includes(t);

/** Lo que la dirección trae para precargar, ya validado; lo inválido queda vacío. */
export function leerLaPrecarga(params: Parametros): PrecargaDeParte {
  const nombre = nombreODenominacionDesdeTexto(unico(params, "nombre"));
  const tipo = unico(params, "documentoTipo");
  const documento = esTipoDeDocumento(tipo)
    ? numeroDeDocumentoDesdeTexto(tipo, unico(params, "documentoNumero"))
    : null;
  const telefono = telefonoDesdeTexto(unico(params, "telefono"));
  const email = emailDeContactoDesdeTexto(unico(params, "email"));
  return {
    nombre: nombre.ok ? nombre.valor : "",
    documentoTipo: documento !== null && documento.ok ? tipo : "",
    documentoNumero: documento !== null && documento.ok ? documento.valor : "",
    telefono: telefono.ok ? telefono.valor : "",
    email: email.ok ? email.valor : "",
  };
}

/** `/clientes/nuevo` con lo que se quiere precargado (solo las claves con valor) y la ruta de vuelta si es válida. La arma quien manda a crear el cliente. */
export function rutaDeLaParteNuevaPrecargada(
  precarga: Partial<PrecargaDeParte>,
  volver: string,
): string {
  const pares = new URLSearchParams();
  const ruta = rutaDeVueltaValida(volver);
  if (ruta !== null) pares.set("volver", ruta);
  for (const clave of [
    "nombre",
    "documentoTipo",
    "documentoNumero",
    "telefono",
    "email",
  ] as const) {
    const valor = precarga[clave];
    if (valor !== undefined && valor !== "") pares.set(clave, valor);
  }
  const consulta = pares.toString();
  return consulta === "" ? RUTA_DE_LA_PARTE_NUEVA : `${RUTA_DE_LA_PARTE_NUEVA}?${consulta}`;
}

/** La ruta de vuelta de la dirección, si es válida. */
export const volverDeLaDireccion = (params: Parametros): string | null =>
  rutaDeVueltaValida(unico(params, "volver"));
