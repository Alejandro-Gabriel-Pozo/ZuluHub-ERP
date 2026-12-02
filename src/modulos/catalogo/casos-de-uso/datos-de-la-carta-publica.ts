import {
  sonPartesValidas,
  type PartesDeDireccion,
} from "../../../capacidades/activos/direccion-externa";
import {
  esCaraDeVidriera,
  type CaraDeVidriera,
} from "../../../capacidades/experiencia/vidriera/caras";
import {
  MODELO_DE_RESERVA,
  esModeloDeVidriera,
  type ModeloDeVidriera,
} from "../../../capacidades/experiencia/vidriera/modelos";
import { COLOR_RRGGBB } from "../../../primitivas/color/contraste";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  lugarDeCartaDesdeTexto,
  mensajeDePortadaDesdeTexto,
  nombreDeCartaDesdeTexto,
  rubroDeCartaDesdeTexto,
} from "../../../primitivas/texto/datos-de-carta-publica";
import { nombreDeDireccionDesdeTexto } from "../../../primitivas/texto/nombre-de-direccion-de-carta";
import { redDeCartaDesdeTexto, type RedDeCarta } from "../../../primitivas/texto/redes-de-carta";
import type { CartaPublica, EstadoDeCarta, RedesDeCarta } from "../dominio/carta-publica";
import { mismoLogo } from "./cuenta-del-logo";
import type { ErrorDeCatalogo } from "./errores";

/**
 * Lo que `guardarCartaPublica` recibe y cómo se valida (una sola vez): cada dato con su regla de lista de permitidos, la comparación con lo guardado (idempotencia) y la forma que va a la auditoría. Vive aparte
 * de `guardar-carta-publica.ts` para que ese archivo, que decide permisos, versión y transacción, no pase del tope de líneas.
 */

type R<S> = Resultado<S, ErrorDeCatalogo>;

export type EntradaDeGuardarCartaPublica = Readonly<{
  /** Lo manda la aplicación: es la idempotencia del alta y la semilla de la dirección de cada producto. */
  id: string;
  sucursalId: string;
  nombre: string;
  /** Opcionales: `undefined`, `null` o el vacío se guardan como `null` (sin esa línea). */
  rubro?: string | null;
  lugar?: string | null;
  /** La tercera línea de la portada (texto libre); vacío = sin mensaje. */
  mensajeDePortada?: string | null;
  estado: EstadoDeCarta;
  /**
   * Identidad de la carta (0077). Como el rubro: ausente o vacío es «sin elegir» (`LISTA`, y sin cara, sin color propio y sin logo propio = usa lo de la empresa);
   * si trae algo tiene que ser de la lista permitida o tener la forma exacta. El color se guarda COMO LO ELIGIÓ la persona (`#rrggbb` en minúsculas): el
   * ajuste por contraste se calcula al mostrar y no se guarda. El logo llega en PARTES (las que lee `leerDireccionPegada`), nunca como dirección.
   */
  modelo?: string | null;
  cara?: string | null;
  colorPropio?: string | null;
  logo?: PartesDeDireccion | null;
  /**
   * Cómo termina la dirección elegida (DEC-CAT-017), la portada del Libro (DEC-CAT-018, en PARTES como el logo) y los enlaces de las redes (DEC-CAT-019; WhatsApp, sólo el número). Como el rubro: ausente o
   * vacío es «sin eso» (`null`); si trae algo tiene que tener la forma exacta de su primitiva. Quien quiere CONSERVAR lo vigente lo manda (la capa web lo hace).
   */
  nombreDeDireccion?: string | null;
  portada?: PartesDeDireccion | null;
  redes?: Partial<Readonly<Record<keyof RedesDeCarta, string | null>>>;
  /** Obligatoria para CAMBIAR una carta que ya existe; repetir lo ya guardado no la pide. */
  versionEsperada?: number;
}>;

export type Datos = Readonly<{
  nombre: string;
  rubro: string | null;
  lugar: string | null;
  mensajeDePortada: string | null;
  estado: EstadoDeCarta;
  modelo: ModeloDeVidriera;
  cara: CaraDeVidriera | null;
  colorPropio: string | null;
  logo: PartesDeDireccion | null;
  nombreDeDireccion: string | null;
  portada: PartesDeDireccion | null;
  redes: RedesDeCarta;
}>;

/** Un texto o una elección opcional: ausente o en blanco es `null`. */
const enBlanco = (v: unknown): boolean =>
  v === undefined || v === null || (typeof v === "string" && v.trim() === "");

/** Una imagen recibida (el logo o la portada), rearmada con SOLO las cinco partes y validada con la regla única de `direccion-externa.ts`; cualquier otra cosa se rechaza con el error de esa imagen. */
function imagenValida(
  v: unknown,
  error: "LOGO_DE_CARTA_INVALIDO" | "PORTADA_DE_CARTA_INVALIDA",
): R<PartesDeDireccion | null> {
  if (v === undefined || v === null) return ok(null);
  if (typeof v !== "object") return err(error);
  const o = v as Record<string, unknown>;
  const { proveedor, cuenta, idPublico, version, extension } = o;
  if (
    typeof proveedor !== "string" ||
    typeof cuenta !== "string" ||
    typeof idPublico !== "string" ||
    typeof version !== "string" ||
    typeof extension !== "string"
  )
    return err(error);
  const partes = { proveedor, cuenta, idPublico, version, extension };
  if (partes.proveedor !== "CLOUDINARY" || !sonPartesValidas(partes as PartesDeDireccion))
    return err(error);
  return ok({ ...partes, proveedor: "CLOUDINARY" });
}

/** Un texto opcional: ausente o en blanco es «sin esa línea» (`null`); si trae algo tiene que ser válido. */
function opcional(
  texto: string | null | undefined,
  convertir: (t: string) => Resultado<string, unknown>,
  error: ErrorDeCatalogo,
): R<string | null> {
  if (texto === undefined || texto === null || texto.trim() === "") return ok(null);
  const valido = convertir(texto);
  return valido.ok ? ok(valido.valor) : err(error);
}

const REDES: readonly (readonly [keyof RedesDeCarta, RedDeCarta])[] = [
  ["instagram", "INSTAGRAM"],
  ["whatsapp", "WHATSAPP"],
  ["ubicacion", "UBICACION"],
  ["facebook", "FACEBOOK"],
];

/** Las redes: cada una ausente o en blanco es «sin esa red»; si trae algo tiene que ser de su lista de permitidos. */
function redesValidas(entrada: EntradaDeGuardarCartaPublica["redes"]): R<RedesDeCarta> {
  const valores: Record<keyof RedesDeCarta, string | null> = {
    instagram: null,
    whatsapp: null,
    ubicacion: null,
    facebook: null,
  };
  for (const [clave, red] of REDES) {
    const crudo = entrada?.[clave];
    if (crudo === undefined || crudo === null || crudo.trim() === "") continue;
    if (typeof crudo !== "string") return err("RED_DE_CARTA_INVALIDA");
    const valida = redDeCartaDesdeTexto(red, crudo);
    if (!valida.ok) return err("RED_DE_CARTA_INVALIDA");
    valores[clave] = valida.valor;
  }
  return ok(valores);
}

const mismasRedes = (a: RedesDeCarta, b: RedesDeCarta): boolean =>
  REDES.every(([clave]) => a[clave] === b[clave]);

export function validar(entrada: EntradaDeGuardarCartaPublica): R<Datos> {
  const nombre = nombreDeCartaDesdeTexto(entrada.nombre);
  if (!nombre.ok) return err("NOMBRE_DE_CARTA_INVALIDO");
  const rubro = opcional(entrada.rubro, rubroDeCartaDesdeTexto, "RUBRO_DE_CARTA_INVALIDO");
  if (!rubro.ok) return rubro;
  const lugar = opcional(entrada.lugar, lugarDeCartaDesdeTexto, "LUGAR_DE_CARTA_INVALIDO");
  if (!lugar.ok) return lugar;
  const mensaje = opcional(
    entrada.mensajeDePortada,
    mensajeDePortadaDesdeTexto,
    "MENSAJE_DE_PORTADA_INVALIDO",
  );
  if (!mensaje.ok) return mensaje;
  if (entrada.estado !== "EN_LINEA" && entrada.estado !== "FUERA_DE_LINEA")
    return err("ESTADO_DE_CARTA_INVALIDO");
  const elModelo = enBlanco(entrada.modelo) ? MODELO_DE_RESERVA : entrada.modelo;
  if (typeof elModelo !== "string" || !esModeloDeVidriera(elModelo))
    return err("MODELO_DE_CARTA_INVALIDO");
  const laCara = enBlanco(entrada.cara) ? null : entrada.cara;
  if (laCara !== null && !esCaraDeVidriera(laCara)) return err("CARA_DE_CARTA_INVALIDA");
  const elColor = enBlanco(entrada.colorPropio) ? null : entrada.colorPropio;
  if (elColor !== null && (typeof elColor !== "string" || !COLOR_RRGGBB.test(elColor)))
    return err("COLOR_DE_CARTA_INVALIDO");
  const elLogo = imagenValida(entrada.logo, "LOGO_DE_CARTA_INVALIDO");
  if (!elLogo.ok) return elLogo;
  const direccion = opcional(
    entrada.nombreDeDireccion,
    nombreDeDireccionDesdeTexto,
    "NOMBRE_DE_DIRECCION_INVALIDO",
  );
  if (!direccion.ok) return direccion;
  const laPortada = imagenValida(entrada.portada, "PORTADA_DE_CARTA_INVALIDA");
  if (!laPortada.ok) return laPortada;
  const lasRedes = redesValidas(entrada.redes);
  if (!lasRedes.ok) return lasRedes;
  return ok({
    nombre: nombre.valor,
    rubro: rubro.valor,
    lugar: lugar.valor,
    mensajeDePortada: mensaje.valor,
    estado: entrada.estado,
    modelo: elModelo,
    cara: laCara,
    colorPropio: elColor,
    logo: elLogo.valor,
    nombreDeDireccion: direccion.valor,
    portada: laPortada.valor,
    redes: lasRedes.valor,
  });
}

export const igual = (c: CartaPublica, d: Datos): boolean =>
  c.nombre === d.nombre &&
  c.rubro === d.rubro &&
  c.lugar === d.lugar &&
  c.mensajeDePortada === d.mensajeDePortada &&
  c.estado === d.estado &&
  c.modelo === d.modelo &&
  c.cara === d.cara &&
  c.colorPropio === d.colorPropio &&
  mismoLogo(c.logo, d.logo) &&
  c.nombreDeDireccion === d.nombreDeDireccion &&
  mismoLogo(c.portada, d.portada) &&
  mismasRedes(c.redes, d.redes);

const partesParaLaAuditoria = (p: PartesDeDireccion | null) =>
  p === null
    ? null
    : {
        proveedor: p.proveedor,
        cuenta: p.cuenta,
        idPublico: p.idPublico,
        version: p.version,
        extension: p.extension,
      };

export const aDato = (c: Datos | CartaPublica) => ({
  nombre: c.nombre,
  rubro: c.rubro,
  lugar: c.lugar,
  mensajeDePortada: c.mensajeDePortada,
  estado: c.estado,
  modelo: c.modelo,
  cara: c.cara,
  colorPropio: c.colorPropio,
  logo: partesParaLaAuditoria(c.logo),
  nombreDeDireccion: c.nombreDeDireccion,
  portada: partesParaLaAuditoria(c.portada),
  redes: { ...c.redes },
});
