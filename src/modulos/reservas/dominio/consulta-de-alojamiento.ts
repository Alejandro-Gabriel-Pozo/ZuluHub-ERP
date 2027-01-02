import { emailDeContactoDesdeTexto } from "../../../primitivas/contacto/email";
import { telefonoDesdeTexto } from "../../../primitivas/contacto/telefono";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { mensajeDeConsultaDesdeTexto } from "../../../primitivas/texto/mensaje-de-consulta";
import { titularDeEstadiaDesdeTexto } from "../../../primitivas/texto/titular-de-estadia";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { nochesDeLaEstadia, personasDeLaEstadia } from "./estadias";

/**
 * Las reglas puras de una CONSULTA de alojamiento: alguien preguntó por fechas y todavía no reservó. Sin reloj, sin
 * azar y sin I/O: el «hoy» y el «ahora» entran como datos. Los datos siguen las mismas reglas que la estadía (es lo que
 * se copia al reservar); la base repite los conjuntos y los largos (`consulta_*_ck`, 0490).
 */

export const ESTADOS_DE_CONSULTA = ["NUEVA", "EN_SEGUIMIENTO", "RESERVADA", "DESCARTADA"] as const;
export type EstadoDeConsulta = (typeof ESTADOS_DE_CONSULTA)[number];

/** La misma tabla que el disparador `consulta_validar` (0490). SUPUESTO (DEC-RES-229): una descartada se puede retomar. */
const TRANSICIONES: Readonly<Record<EstadoDeConsulta, readonly EstadoDeConsulta[]>> = {
  NUEVA: ["EN_SEGUIMIENTO", "RESERVADA", "DESCARTADA"],
  EN_SEGUIMIENTO: ["RESERVADA", "DESCARTADA"],
  RESERVADA: [],
  DESCARTADA: ["EN_SEGUIMIENTO"],
};

export function transicionDeConsultaPermitida(
  desde: EstadoDeConsulta,
  hacia: EstadoDeConsulta,
): boolean {
  return TRANSICIONES[desde].includes(hacia);
}

/** Solo una consulta abierta se atiende: retiene habitación, se reserva o se descarta. */
export function consultaAbierta(estado: EstadoDeConsulta): boolean {
  return estado === "NUEVA" || estado === "EN_SEGUIMIENTO";
}

export type PedidoDeConsulta = Readonly<{
  nombre: unknown;
  telefono?: unknown;
  email?: unknown;
  entrada: unknown;
  salida: unknown;
  adultos: unknown;
  menores: unknown;
  mensaje?: unknown;
}>;

export type DatosDeConsulta = Readonly<{
  nombre: string;
  telefono: string | null;
  email: string | null;
  entrada: FechaCivil;
  salida: FechaCivil;
  adultos: number;
  menores: number;
  mensaje: string | null;
}>;

export type ErrorDeDatosDeConsulta =
  | "TITULAR_INVALIDO"
  | "CONTACTO_INVALIDO"
  | "FECHA_INVALIDA"
  | "RANGO_DE_NOCHES_INVALIDO"
  | "FECHA_EN_EL_PASADO"
  | "PERSONAS_INVALIDAS"
  | "NOTA_INVALIDA";

/**
 * Un teléfono copiado de un chat trae marcas invisibles, guiones y espacios especiales que la base no admite y que
 * nadie ve para borrarlos: acá, y solo acá, se limpian antes de la regla del teléfono.
 */
function telefonoSinMarcas(texto: string): string {
  return texto
    .replace(/\p{Cf}/gu, "")
    .replace(/\p{Pd}/gu, "-")
    .replace(/\p{Zs}/gu, " ");
}

const vacio = (v: unknown): boolean => v === undefined || v === null || v === "";

/** Un dato opcional: vacío es `null`; lo que no es texto o no cumple su regla es el error que se le pasa. */
function opcional<E extends string>(
  valor: unknown,
  regla: (texto: string) => Resultado<string, unknown>,
  error: E,
): Resultado<string | null, E> {
  if (vacio(valor) || (typeof valor === "string" && valor.trim() === "")) return ok(null);
  if (typeof valor !== "string") return err(error);
  const leido = regla(valor);
  return leido.ok ? ok(leido.valor) : err(error);
}

/** Lo que entra de una consulta: nombre, al menos un contacto, noches que no hayan pasado y quiénes van. */
export function datosDeConsulta(
  pedido: PedidoDeConsulta,
  hoy: FechaCivil,
): Resultado<DatosDeConsulta, ErrorDeDatosDeConsulta> {
  if (typeof pedido.nombre !== "string") return err("TITULAR_INVALIDO");
  const nombre = titularDeEstadiaDesdeTexto(pedido.nombre);
  if (!nombre.ok) return err("TITULAR_INVALIDO");
  const telefono = opcional(
    pedido.telefono,
    (t) => telefonoDesdeTexto(telefonoSinMarcas(t)),
    "CONTACTO_INVALIDO",
  );
  if (!telefono.ok) return telefono;
  const email = opcional(pedido.email, emailDeContactoDesdeTexto, "CONTACTO_INVALIDO");
  if (!email.ok) return email;
  if (telefono.valor === null && email.valor === null) return err("CONTACTO_INVALIDO");
  const noches = nochesDeLaEstadia(pedido.entrada, pedido.salida);
  if (!noches.ok) return noches;
  if (noches.valor.entrada < hoy) return err("FECHA_EN_EL_PASADO");
  const personas = personasDeLaEstadia(pedido.adultos, pedido.menores);
  if (!personas.ok) return personas;
  const mensaje = opcional(pedido.mensaje, mensajeDeConsultaDesdeTexto, "NOTA_INVALIDA");
  if (!mensaje.ok) return mensaje;
  return ok({
    nombre: nombre.valor,
    telefono: telefono.valor,
    email: email.valor,
    entrada: noches.valor.entrada,
    salida: noches.valor.salida,
    adultos: personas.valor.adultos,
    menores: personas.valor.menores,
    mensaje: mensaje.valor,
  });
}

/** SUPUESTO (DEC-RES-229): si quien retiene no elige otro, la habitación queda retenida un día. */
export const HORAS_DE_RETENCION_SUPUESTAS = 24;

/** El mismo tope que impone la base (0491): una semana. */
export const HORAS_MAXIMAS_DE_RETENCION = 168;

export function vencimientoSupuesto(ahora: Date, horas = HORAS_DE_RETENCION_SUPUESTAS): Date {
  return new Date(ahora.getTime() + horas * 3_600_000);
}

/** Una retención ocupa hasta su vencimiento, sin incluirlo (la base libera `vence_en <= ahora`). */
export function retencionVigente(venceEn: Date, ahora: Date): boolean {
  return venceEn.getTime() > ahora.getTime();
}
