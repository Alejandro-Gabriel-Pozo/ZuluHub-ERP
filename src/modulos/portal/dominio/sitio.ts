import {
  encabezadoDelSitioDesdeTexto,
  textoDelSitioDesdeTexto,
  tituloDeLasSucursalesDesdeTexto,
} from "../../../primitivas/texto/datos-de-sitio";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/** Lo que el negocio escribe en su sitio (0481). Las sucursales no están acá: son las tarjetas del portal. */
export type ContenidoDelSitio = Readonly<{
  encabezado: string;
  tituloDeSucursales: string | null;
  texto: string | null;
}>;

export type Sitio = ContenidoDelSitio &
  Readonly<{
    id: string;
    empresaId: string;
    publicado: boolean;
    /** El interruptor de los tipos de habitación (0483): nace apagado. */
    mostrarAlojamiento: boolean;
    version: number;
  }>;

export type EntradaDeContenidoDelSitio = Readonly<{
  encabezado: string;
  tituloDeSucursales?: string | null;
  texto?: string | null;
}>;

export type ErrorDeContenidoDelSitio =
  | "ENCABEZADO_DEL_SITIO_INVALIDO"
  | "TITULO_DE_LAS_SUCURSALES_INVALIDO"
  | "TEXTO_DEL_SITIO_INVALIDO";

const vacio = (t: string | null | undefined): t is null | undefined | "" =>
  t === null || t === undefined || t.trim() === "";

/** Valida y deja en forma canónica. El encabezado es obligatorio; lo demás, vacío es `null`. */
export function validarContenidoDelSitio(
  entrada: EntradaDeContenidoDelSitio,
): Resultado<ContenidoDelSitio, ErrorDeContenidoDelSitio> {
  const encabezado = encabezadoDelSitioDesdeTexto(entrada.encabezado);
  if (!encabezado.ok) return err("ENCABEZADO_DEL_SITIO_INVALIDO");
  let tituloDeSucursales: string | null = null;
  if (!vacio(entrada.tituloDeSucursales)) {
    const r = tituloDeLasSucursalesDesdeTexto(entrada.tituloDeSucursales);
    if (!r.ok) return err("TITULO_DE_LAS_SUCURSALES_INVALIDO");
    tituloDeSucursales = r.valor;
  }
  let texto: string | null = null;
  if (!vacio(entrada.texto)) {
    const r = textoDelSitioDesdeTexto(entrada.texto);
    if (!r.ok) return err("TEXTO_DEL_SITIO_INVALIDO");
    texto = r.valor;
  }
  return ok({ encabezado: encabezado.valor, tituloDeSucursales, texto });
}

export const mismoContenidoDelSitio = (a: ContenidoDelSitio, b: ContenidoDelSitio): boolean =>
  a.encabezado === b.encabezado &&
  a.tituloDeSucursales === b.tituloDeSucursales &&
  a.texto === b.texto;
