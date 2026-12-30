import {
  numeroDeDocumentoDesdeTexto,
  TIPOS_DE_DOCUMENTO_DE_IDENTIDAD,
  type TipoDeDocumentoDeIdentidad,
} from "../../../primitivas/identificacion-fiscal/documento";
import { FORMA_DEL_IMPORTE } from "../../../primitivas/dinero/forma-del-importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { sumarDiasCiviles, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { diasEntre } from "./bloqueos";
import { fechaDelModulo } from "./habitaciones";

/**
 * Las reglas puras de las estadías (Reservas; migración 0173): una estadía ocupa UNA habitación las noches `[entrada, salida)` (la noche del día `salida` NO se ocupa) y pasa por un ciclo
 * de estados que la base también impone (`estadia_validar_cambio`). Cada límite vive acá una vez y la base lo repite; `reservas-estadias-migracion.test.ts` compara los dos. Sin reloj, sin azar
 * y sin I/O: el «hoy» (el día civil de Argentina del pedido) entra como dato.
 */

/** Cuántas noches seguidas puede cubrir una estadía (el mismo tope de `estadia_fechas_ck`). */
export const MAXIMO_DE_NOCHES_DE_UNA_ESTADIA = 366;

/**
 * El titular de una estadía cuyo cliente se anonimizó (0178). Vive acá una vez: el paso de anonimización lo escribe y la base lo repite en `estadia_anonimizada_ck`;
 * `reservas-estadia-cliente-anonimizar.test.ts` compara los dos lados.
 */
export const ESTADIA_ANONIMIZADA_TEXTO = "Anonimizado";

export const ESTADOS_DE_ESTADIA = [
  "CONFIRMADA",
  "EN_CASA",
  "FINALIZADA",
  "CANCELADA",
  "NO_SHOW",
] as const;
export type EstadoDeEstadia = (typeof ESTADOS_DE_ESTADIA)[number];

export function esEstadoDeEstadia(valor: unknown): valor is EstadoDeEstadia {
  // Stryker disable next-line ConditionalExpression: equivalente; `includes` sobre una lista de textos da falso para todo lo que no es texto.
  return typeof valor === "string" && (ESTADOS_DE_ESTADIA as readonly string[]).includes(valor);
}

/** Abierta = todavía puede cambiar: sus datos se corrigen y ocupa la habitación. Las otras tres son finales. */
export function estaAbierta(estado: EstadoDeEstadia): boolean {
  return estado === "CONFIRMADA" || estado === "EN_CASA";
}

/** A qué estadías se les puede completar el precio de una noche sin él: las abiertas y la finalizada (DEC-RES-124), nunca la cancelada ni la que no se presentó. */
export function admitePrecioNuevo(estado: EstadoDeEstadia): boolean {
  return estaAbierta(estado) || estado === "FINALIZADA";
}

/** Las transiciones que existen (las mismas de `estadia_validar_cambio`): de confirmada a en casa, cancelada o no se presentó; de en casa a finalizada. */
const TRANSICIONES: Readonly<Record<EstadoDeEstadia, readonly EstadoDeEstadia[]>> = {
  CONFIRMADA: ["EN_CASA", "CANCELADA", "NO_SHOW"],
  EN_CASA: ["FINALIZADA"],
  // Stryker disable next-line ArrayDeclaration: equivalente; `TRANSICIONES` es privada y `transicionPermitida` recibe un `EstadoDeEstadia`: ningún estado es «Stryker was here».
  FINALIZADA: [],
  // Stryker disable next-line ArrayDeclaration: equivalente, por lo mismo que FINALIZADA.
  CANCELADA: [],
  // Stryker disable next-line ArrayDeclaration: equivalente, por lo mismo que FINALIZADA.
  NO_SHOW: [],
};

export function transicionPermitida(desde: EstadoDeEstadia, hacia: EstadoDeEstadia): boolean {
  return TRANSICIONES[desde].includes(hacia);
}

export type NochesDeLaEstadia = Readonly<{
  entrada: FechaCivil;
  salida: FechaCivil;
  noches: number;
}>;

/**
 * El rango pedido: dos fechas del módulo, `salida` posterior a `entrada` (al menos una noche) y hasta `MAXIMO_DE_NOCHES_DE_UNA_ESTADIA` noches. Se admiten fechas pasadas (registro tardío):
 * lo que ya pasó se puede cargar y queda en la auditoría.
 */
export function nochesDeLaEstadia(
  entrada: unknown,
  salida: unknown,
): Resultado<NochesDeLaEstadia, "FECHA_INVALIDA" | "RANGO_DE_NOCHES_INVALIDO"> {
  const e = fechaDelModulo(entrada);
  if (!e.ok) return e;
  const s = fechaDelModulo(salida);
  if (!s.ok) return s;
  const noches = diasEntre(e.valor, s.valor);
  if (noches < 1 || noches > MAXIMO_DE_NOCHES_DE_UNA_ESTADIA)
    return err("RANGO_DE_NOCHES_INVALIDO");
  return ok({ entrada: e.valor, salida: s.valor, noches });
}

export const LIMITES_DE_LAS_PERSONAS = {
  adultos: { minimo: 1, maximo: 99 },
  menores: { minimo: 0, maximo: 99 },
} as const;

/** Quiénes se alojan: al menos un adulto; la capacidad del tipo no se impone (queda a criterio del hotel y de su registro). */
export function personasDeLaEstadia(
  adultos: unknown,
  menores: unknown,
): Resultado<Readonly<{ adultos: number; menores: number }>, "PERSONAS_INVALIDAS"> {
  const dentro = (v: unknown, l: Readonly<{ minimo: number; maximo: number }>): v is number =>
    // Stryker disable next-line ConditionalExpression: equivalente; `Number.isInteger` da falso para todo lo que no es un número (también para `new Number(1)`).
    typeof v === "number" && Number.isInteger(v) && v >= l.minimo && v <= l.maximo;
  if (!dentro(adultos, LIMITES_DE_LAS_PERSONAS.adultos)) return err("PERSONAS_INVALIDAS");
  if (!dentro(menores, LIMITES_DE_LAS_PERSONAS.menores)) return err("PERSONAS_INVALIDAS");
  return ok({ adultos, menores });
}

export type DocumentoDelTitular = Readonly<{ tipo: TipoDeDocumentoDeIdentidad; numero: string }>;

/** El documento es opcional, pero va completo (tipo y número) o no va; el número se valida según su tipo con la regla única de documentos y se guarda en su forma canónica. */
export function documentoDelTitular(
  tipo: unknown,
  numero: unknown,
): Resultado<DocumentoDelTitular | null, "DOCUMENTO_INVALIDO"> {
  if (tipo === undefined && numero === undefined) return ok(null);
  // Stryker disable next-line ConditionalExpression: equivalente sobre `tipo`; un tipo que no es texto nunca está en la lista de la línea siguiente (`includes` compara por identidad).
  if (typeof tipo !== "string" || typeof numero !== "string") return err("DOCUMENTO_INVALIDO");
  const permitido = (TIPOS_DE_DOCUMENTO_DE_IDENTIDAD as readonly string[]).includes(tipo);
  if (!permitido) return err("DOCUMENTO_INVALIDO");
  const canonico = numeroDeDocumentoDesdeTexto(tipo as TipoDeDocumentoDeIdentidad, numero.trim());
  return canonico.ok
    ? ok({ tipo: tipo as TipoDeDocumentoDeIdentidad, numero: canonico.valor })
    : err("DOCUMENTO_INVALIDO");
}

/**
 * El importe pactado (opcional): texto decimal con punto y hasta dos decimales, sin signo (ADR-006); nunca un número. Se guarda en su forma canónica de dos decimales y sin ceros a la
 * izquierda («240000.5» y «0240000.50» son «240000.50»), la misma con la que la base lo devuelve, así dos escrituras iguales se reconocen. `null` si no se pacta.
 */
export function importePactadoDeLaEstadia(
  valor: unknown,
): Resultado<string | null, "IMPORTE_INVALIDO"> {
  if (valor === undefined || valor === null) return ok(null);
  if (typeof valor !== "string" || !FORMA_DEL_IMPORTE.test(valor)) return err("IMPORTE_INVALIDO");
  // Stryker disable next-line StringLiteral: equivalente; `split` siempre devuelve al menos un elemento, así que el valor por defecto de `enteros` nunca se usa.
  const [enteros = "0", decimales = ""] = valor.split(".");
  return ok(`${enteros.replace(/^0+(?=[0-9])/, "")}.${decimales.padEnd(2, "0")}`);
}

/**
 * Un importe suelto NUEVO no puede ser cero: «no se cobra» es una cortesía por noche, con motivo y con su permiso. `canonico` es lo que devuelve `importePactadoDeLaEstadia`; los
 * negativos no tienen forma válida y `null` es no pactar.
 */
export const importeSueltoEnCero = (canonico: string | null): boolean => canonico === "0.00";

/** El check-in rige desde las 00:00 del día de la entrada y hasta la noche anterior a la salida (después la estadía venció y se reprograma o se cancela). */
export function puedeRegistrarEntrada(
  hoy: FechaCivil,
  entrada: FechaCivil,
  salida: FechaCivil,
): Resultado<null, "ENTRADA_ANTES_DE_FECHA" | "ESTADIA_VENCIDA"> {
  if (hoy < entrada) return err("ENTRADA_ANTES_DE_FECHA");
  if (hoy >= salida) return err("ESTADIA_VENCIDA");
  return ok(null);
}

/**
 * «No se presentó» (DEC-RES-140): desde la jornada siguiente a la de la entrada lo marca quien tiene el permiso común; en la jornada de la entrada, solo quien tiene el de antes de hora; antes de
 * ella no se puede (sería una cancelación). `jornada` es el día de negocio con la hora de corte de la sucursal (DEC-CAJ-172), no el día calendario: a las 02:00 todavía es la noche anterior.
 */
export function puedeMarcarNoShow(
  jornada: FechaCivil,
  entrada: FechaCivil,
): Resultado<"DE_HORA" | "ANTES_DE_HORA", "NO_SHOW_ANTICIPADO"> {
  if (jornada < entrada) return err("NO_SHOW_ANTICIPADO");
  return ok(jornada === entrada ? "ANTES_DE_HORA" : "DE_HORA");
}

/**
 * La salida efectiva al registrar la salida hoy: si es antes de la prevista, la estadía se acorta hasta hoy (las noches que sobran se liberan) pero siempre queda al menos la primera noche
 * (salir el mismo día de la entrada cuenta esa noche: `max(hoy, entrada + 1)`). `null` si no se acorta nada (hoy es la salida prevista o ya pasó).
 */
export function salidaAcortada(
  hoy: FechaCivil,
  entrada: FechaCivil,
  salidaPrevista: FechaCivil,
): FechaCivil | null {
  const primeraNoche = sumarDiasCiviles(entrada, 1);
  // Stryker disable next-line ConditionalExpression: equivalente; si la suma falla, `valor` es indefinido, `hoy > undefined` y `undefined < salidaPrevista` dan falso y el resultado es el mismo `null`.
  if (!primeraNoche.ok) return null;
  // Stryker disable next-line EqualityOperator: equivalente; con `hoy` igual a la primera noche las dos ramas dan la misma fecha.
  const efectiva = hoy > primeraNoche.valor ? hoy : primeraNoche.valor;
  return efectiva < salidaPrevista ? efectiva : null;
}
