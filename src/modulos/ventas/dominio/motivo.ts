import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { explicacionDesdeTexto } from "../../cierre/publico";

/**
 * FICHA DEL DATO: MOTIVO DE UNA ANULACIÓN (decisión 155: «con todo auditado, quién, cuándo y por qué»; E4 §3.4 y §3.8). Obligatorio, de 1
 * a 500 caracteres de la lista de permitidos de la explicación del cierre (una sola lista, la de `cierre/dominio/explicacion.ts`; la base
 * la repite en `cuenta_motivo_ck`, `linea_motivo_ck` y `correccion_motivo_ck`). En pantalla se limita a 200; el servidor admite 500.
 * Códigos: `MOTIVO_OBLIGATORIO` (vacío o ausente) y `MOTIVO_INVALIDO` (largo o caracteres fuera de la lista).
 */
export type ErrorDeMotivo = "MOTIVO_OBLIGATORIO" | "MOTIVO_INVALIDO";

export function motivoDeAnulacion(
  texto: string | null | undefined,
): Resultado<string, ErrorDeMotivo> {
  const explicacion = explicacionDesdeTexto(texto);
  if (!explicacion.ok) return err("MOTIVO_INVALIDO");
  return explicacion.valor === null ? err("MOTIVO_OBLIGATORIO") : ok(explicacion.valor);
}

/**
 * Los códigos que el SISTEMA escribe como motivo cuando anula algo él (salón y comandas). Viven solo acá. Nadie puede escribirlos a mano (`motivoEscritoDeAnulacion`): si no, anular escribiendo
 * «MESA_LIBERADA» escondería la anulación del cierre del día.
 */
export const MOTIVO_DEL_SISTEMA = {
  MESA_LIBERADA: "MESA_LIBERADA",
  UNIDA_COBRADA: "UNIDA_COBRADA",
  DIVISION_COBRADA: "DIVISION_COBRADA",
  TRASLADADA: "TRASLADADA",
  SIN_ENVIAR: "SIN_ENVIAR",
} as const;
export type MotivoDelSistema = (typeof MOTIVO_DEL_SISTEMA)[keyof typeof MOTIVO_DEL_SISTEMA];

/**
 * Lo que el sistema anula y NO es una anulación para el cierre del día: liberar una mesa sin consumo y las cuentas que quedan vacías al cobrar lo unido o lo dividido. (Los traslados ya se excluyen por
 * sus líneas copiadas.) `SIN_ENVIAR` (quitar un plato antes de mandarlo a cocina) se sigue contando hasta que se puedan reconocer sus dos excepciones (cuenta ya mostrada, producto sin comanda).
 */
export const MOTIVOS_QUE_NO_SON_ANULACION: readonly MotivoDelSistema[] = [
  MOTIVO_DEL_SISTEMA.MESA_LIBERADA,
  MOTIVO_DEL_SISTEMA.UNIDA_COBRADA,
  MOTIVO_DEL_SISTEMA.DIVISION_COBRADA,
];

const esMotivoDelSistema = (motivo: string): boolean =>
  (Object.values(MOTIVO_DEL_SISTEMA) as readonly string[]).includes(motivo);

/** El motivo que se le MUESTRA a una persona: un código del sistema no es un texto para nadie y se muestra vacío. */
export const motivoParaMostrar = (motivo: string): string =>
  esMotivoDelSistema(motivo) ? "" : motivo;

/** El motivo que escribe una PERSONA: las reglas de siempre y, además, ninguno de los códigos del sistema. */
export function motivoEscritoDeAnulacion(
  texto: string | null | undefined,
): Resultado<string, ErrorDeMotivo> {
  const motivo = motivoDeAnulacion(texto);
  if (!motivo.ok) return motivo;
  return esMotivoDelSistema(motivo.valor) ? err("MOTIVO_INVALIDO") : motivo;
}

/** Con qué motivo se anula dentro de una transacción: el que escribió una persona, o el código con el que anula el sistema. */
export type MotivoDeQuienAnula =
  | Readonly<{ motivo: string; motivoDelSistema?: never }>
  | Readonly<{ motivoDelSistema: MotivoDelSistema; motivo?: never }>;

export const motivoAGuardar = (de: MotivoDeQuienAnula): Resultado<string, ErrorDeMotivo> =>
  de.motivoDelSistema === undefined ? motivoEscritoDeAnulacion(de.motivo) : ok(de.motivoDelSistema);
