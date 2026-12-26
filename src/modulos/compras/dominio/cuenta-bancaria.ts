import { aliasDeCuentaDesdeTexto, cbuDesdeTexto } from "../../../primitivas/banco/cbu";
import { cuitDesdeTexto } from "../../../primitivas/identificacion-fiscal/cuit";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { textoDeUnaLineaDesdeTexto } from "../../../primitivas/texto/texto-de-una-linea";

/**
 * LA CUENTA BANCARIA DEL PROVEEDOR (0281; dueño, 25/12/2026): a dónde se le transfiere. Se paga por CBU; el alias es una referencia opcional. Cargar otro CBU agrega una versión; la anterior queda.
 * El estado no se guarda: sale de si la versión vigente tiene confirmación y si alguien avisó un problema (el problema gana).
 */
export const LARGO_MAXIMO_DEL_TITULAR = 140;
// fuente-unica: ajeno — el largo del nombre de un banco; coincide por azar con el de otros nombres
export const LARGO_MAXIMO_DEL_BANCO = 80;
// fuente-unica: ajeno — el largo de quién avisó del problema; coincide por azar con el de otros nombres
export const LARGO_MAXIMO_DE_QUIEN_AVISO = 80;
export const LARGO_MAXIMO_DEL_PROBLEMA = 500;
/** Un contacto de la ficha editado hace menos de esto se avisa al confirmar (dueño, 25/12/2026). El aviso no traba. */
export const DIAS_DE_CONTACTO_RECIEN_CAMBIADO = 30;

export type DatosDeCuenta = Readonly<{
  titular: string;
  cuitDelTitular: string;
  banco: string;
  cbu: string;
  alias: string | null;
}>;

export type EntradaDeDatosDeCuenta = Readonly<{
  titular: string;
  cuitDelTitular: string;
  banco: string;
  cbu: string;
  alias?: string | undefined;
}>;

export type ErrorDeDatosDeCuenta =
  "CBU_INVALIDO" | "CUIT_DEL_TITULAR_INVALIDO" | "ALIAS_INVALIDO" | "CUENTA_INVALIDA";

export const textoObligatorio = (texto: string, maximo: number): string | null => {
  const leido = textoDeUnaLineaDesdeTexto(texto, { maximo, exigirUnaLetra: false });
  return leido.ok ? leido.valor : null;
};

export function leerDatosDeCuenta(
  entrada: EntradaDeDatosDeCuenta,
): Resultado<DatosDeCuenta, ErrorDeDatosDeCuenta> {
  const cbu = cbuDesdeTexto(entrada.cbu);
  if (!cbu.ok) return err("CBU_INVALIDO");
  const titular = textoObligatorio(entrada.titular, LARGO_MAXIMO_DEL_TITULAR);
  const banco = textoObligatorio(entrada.banco, LARGO_MAXIMO_DEL_BANCO);
  const cuit = cuitDesdeTexto(entrada.cuitDelTitular.trim());
  if (titular === null || banco === null) return err("CUENTA_INVALIDA");
  if (!cuit.ok) return err("CUIT_DEL_TITULAR_INVALIDO");
  let alias: string | null = null;
  if (entrada.alias !== undefined && entrada.alias.trim() !== "") {
    const leido = aliasDeCuentaDesdeTexto(entrada.alias);
    if (!leido.ok) return err("ALIAS_INVALIDO");
    alias = leido.valor;
  }
  return ok({ titular, cuitDelTitular: cuit.valor, banco, cbu: cbu.valor, alias });
}

export const sonLaMismaCuenta = (a: DatosDeCuenta, b: DatosDeCuenta): boolean =>
  a.titular === b.titular &&
  a.cuitDelTitular === b.cuitDelTitular &&
  a.banco === b.banco &&
  a.cbu === b.cbu &&
  a.alias === b.alias;

export type EstadoDeLaCuenta = "SIN_CUENTA" | "SIN_CONFIRMAR" | "CONFIRMADA" | "CON_PROBLEMA";

export function estadoDeLaCuenta(
  cuenta: Readonly<{ confirmada: boolean; conProblema: boolean }> | null,
): EstadoDeLaCuenta {
  if (cuenta === null) return "SIN_CUENTA";
  if (cuenta.conProblema) return "CON_PROBLEMA";
  return cuenta.confirmada ? "CONFIRMADA" : "SIN_CONFIRMAR";
}

/**
 * ¿El número de esta cuenta puede salir en un mail? Solo si está CONFIRMADA y sin problema (dueño, 25/12/2026: «cierro esa puerta»). Si no, el mail dice «CBU pendiente», sin número, titular, banco ni alias.
 */
export const puedeSalirEnElMail = (
  c: Readonly<{ confirmacion: unknown; problema: unknown }>,
): boolean => c.confirmacion !== null && c.problema === null;

export const COMO_SE_HABLO = ["TELEFONO", "WHATSAPP", "EN_PERSONA", "OTRO"] as const;
export type ComoSeHablo = (typeof COMO_SE_HABLO)[number];
export const ORIGENES_DEL_CONTACTO = ["FACTURA", "WEB", "EN_PERSONA", "OTRO"] as const;
// fuente-unica: ajeno — el largo del detalle de «Otro» origen del contacto; coincide por azar con el de otros textos
export const LARGO_MAXIMO_DEL_DETALLE_DEL_ORIGEN = 120;
export type OrigenDelContacto = (typeof ORIGENES_DEL_CONTACTO)[number];

/** Un contacto de la ficha y lo que pasó con él en el período en que un cambio lo vuelve dudoso. */
export type ContactoDeLaFicha = Readonly<{
  actual: string | null;
  cambiado: boolean;
  /** Quiénes lo cambiaron en el período. */
  por: readonly string[];
  /** El que había antes del período, si quedó guardado. */
  anterior: string | null;
}>;

/**
 * ¿Se puede confirmar con ese dato? (dueño, 25/12/2026: un contacto cambiado en los últimos 30 días BLOQUEA.) Sin cambios, el actual. Cambiado: el anterior, que ya teníamos; o el actual si quien confirma no es
 * ninguna de las personas que lo cambiaron. `null`: no sirve.
 */
export function contactoParaConfirmar(
  contacto: ContactoDeLaFicha,
  elegido: string,
  quienConfirma: string,
): Readonly<{ anterior: boolean }> | "BLOQUEADO" | null {
  if (contacto.cambiado && contacto.anterior !== null && elegido === contacto.anterior) {
    return { anterior: true };
  }
  if (contacto.actual === null || elegido !== contacto.actual) return null;
  if (contacto.cambiado && contacto.por.includes(quienConfirma)) return "BLOQUEADO";
  return { anterior: false };
}
