import { ErrorDeValor } from "../../../primitivas/cantidad/errores";
import { importeDesdeTexto, type ImporteJson } from "../../../primitivas/dinero/importe";
import { moneda } from "../../../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  letraDeComprobante,
  type ClaseDeComprobante,
  type TipoDeComprobante,
} from "./comprobante-emitido";
import type { Receptor } from "./receptor";

/**
 * El TOPE de la factura a consumidor final sin identificar (PR-VFCP-TOPE-CF; DEC-FIS-001, dueño 07/12 y 08/12/2026 según el brief; norma: RG 5700/2025, control
 * 10015 de ARCA). Desde el 29/05/2025 ARCA exige identificar al receptor cuando el total del comprobante LLEGA al tope y RECHAZA si no (documento tipo 99 no
 * admitido). Nuestro sistema lo frena ANTES de crear el comprobante, de que nada llegue a ARCA y de que se reserve un número.
 *
 * El monto NO está escrito en el código: es un dato global de la plataforma, versionado con vigencia (`tope_de_consumidor_final`, migración 0153) y con quién
 * lo cambió. Acá solo hay las reglas puras: cuál versión rige en una fecha, si un total necesita identificar a quien compra y qué se acepta al cargar o anular una versión.
 * Todo en centavos (`bigint`, ARS); sin reloj ni azar (la fecha de emisión y la de hoy entran por parámetro).
 *
 * Se compara con «mayor o igual» (el total que LLEGA al tope ya necesita documento): la norma dice «igual o superior» (RG 5866/2026 art. 1 inc. f).
 * Previene: el rechazo de ARCA después de crear el comprobante y de reservar el número (queda `RECHAZADO` y con el número gastado), y un monto de la norma
 * escrito en el código. Chequeo: `tope-de-consumidor-final.test.ts` (los bordes de un centavo en cada lado, y una prueba por cada cláusula de las reglas).
 */

/** La moneda del tope: hoy solo pesos argentinos (la base lo impone con un CHECK). */
export const MONEDA_DEL_TOPE = "ARS";

/** El largo máximo de la norma («RG 5700/2025»): la base lo copia (`tope_de_consumidor_final_norma_ck`) y una prueba falla si difieren. */
export const LARGO_MAXIMO_DE_LA_NORMA = 100;

/**
 * Con qué se escribe una norma: letras latinas con tilde y ñ, dígitos, espacio, «/», «.» y «-» (lista de permitidos, no de prohibidos: «RG 5700/2025», «Resolución General 5700/2025»).
 * La base la repite en `tope_de_consumidor_final_norma_ck` y una prueba de paridad falla si difieren. SUPUESTO (DEC-FIS-001) (ingeniero): con tildes y ñ, porque una norma se escribe en castellano.
 */
export const CARACTERES_PERMITIDOS_DE_LA_NORMA = "A-Za-zÀ-ÖØ-öø-ÿ0-9 /.-";
const NORMA_PERMITIDA = new RegExp(`^[${CARACTERES_PERMITIDOS_DE_LA_NORMA}]+$`);

/**
 * Una versión del tope tal como la guarda la base (solo inserción; una anulación es otra fila con `anulaA`), con lo que necesita quien emite: la aplicación
 * lee solo estas columnas (la norma, el quién y el cuándo son de la plataforma).
 */
export type VersionDelTope = Readonly<{
  numero: number;
  importeEnCentavos: bigint;
  moneda: typeof MONEDA_DEL_TOPE;
  vigenteDesde: FechaCivil;
  /** El número de la versión que esta fila anula (la fila espejo); `null` en una versión normal. */
  anulaA: number | null;
}>;

/** La versión con la norma que la fija: lo que lee y escribe la plataforma. */
export type VersionConNorma = VersionDelTope & Readonly<{ norma: string }>;

export type ResultadoDelTope = "PERMITIDO" | "HAY_QUE_IDENTIFICAR";

/**
 * La versión que rige en `fecha` (la fecha de emisión del comprobante en Argentina): la de MAYOR número entre las que ya empezaron (`vigenteDesde <= fecha`)
 * y no están anuladas. Las filas espejo de anulación no son versiones: solo marcan la que anulan. Una versión que arranca ese mismo día rige ese día.
 * `null` si ninguna rige: quien llama FALLA CERRADO (no asume «sin tope»). No depende del orden de la lista.
 */
export function topeVigente<V extends VersionDelTope>(
  versiones: readonly V[],
  fecha: FechaCivil,
): V | null {
  const anuladas = new Set<number>();
  for (const version of versiones) {
    if (version.anulaA !== null) anuladas.add(version.anulaA);
  }
  let vigente: V | null = null;
  for (const version of versiones) {
    // Las fechas son `YYYY-MM-DD` de ancho fijo: el orden del texto es el orden del calendario.
    if (version.anulaA !== null || anuladas.has(version.numero) || version.vigenteDesde > fecha) {
      continue;
    }
    if (vigente === null || version.numero > vigente.numero) vigente = version;
  }
  return vigente;
}

/**
 * Una factura a un receptor SIN IDENTIFICAR cuyo total final (tras descuentos, por comprobante) LLEGA al tope (`total >= tope`) tiene que identificar a quien
 * compra. Cualquier documento cargado (CUIT, CUIL, CDI, DNI, pasaporte) no se mide: nunca bloquea, cualquiera sea el monto. Una nota de crédito o de débito no se bloquea
 * (hereda el receptor de la factura que ARCA ya aceptó; supuesto de Diseño que el contador confirma). El total en centavos, SIEMPRE en pesos.
 */
export function evaluarTopeDeConsumidorFinal(
  receptor: Pick<Receptor, "documento">,
  clase: ClaseDeComprobante,
  totalEnCentavos: bigint,
  tope: Pick<VersionDelTope, "importeEnCentavos">,
): ResultadoDelTope {
  if (clase !== "FACTURA") return "PERMITIDO";
  if (receptor.documento.tipo !== "SIN_IDENTIFICAR") return "PERMITIDO";
  return totalEnCentavos >= tope.importeEnCentavos ? "HAY_QUE_IDENTIFICAR" : "PERMITIDO";
}

// --- Cargar o anular una versión (la plataforma) ---------------------------------------------------------------------------------

/** Cargar una versión nueva: el importe es texto decimal en pesos (ADR-006), la vigencia una fecha civil y la norma la que la fija. */
export type CargaDeTope = Readonly<{
  importe: ImporteJson;
  vigenteDesde: string;
  norma: string;
}>;

export type ErrorDeCargaDelTope =
  | "IMPORTE_INVALIDO"
  | "MONEDA_INVALIDA"
  | "VIGENCIA_INVALIDA"
  | "VIGENCIA_RETROACTIVA"
  | "NORMA_OBLIGATORIA"
  | "NORMA_INVALIDA";

export type ErrorDeAnulacionDelTope =
  "VERSION_A_ANULAR_NO_ENCONTRADA" | "VERSION_YA_ANULADA" | "NO_SE_ANULA_UNA_ANULACION";

/** La fila a insertar, con su número (el siguiente al mayor): `anulaA` es `null` salvo en una anulación. */
export type VersionParaInsertar = VersionConNorma;

const siguienteNumero = (versiones: readonly VersionDelTope[]): number =>
  versiones.reduce((mayor, v) => Math.max(mayor, v.numero), 0) + 1;

/**
 * Decide la fila de una carga nueva. El importe es mayor que cero (el techo lo pone el parser de dinero, que entra en la columna `bigint`); la moneda es ARS; la vigencia es una fecha real y NO retroactiva (no anterior a
 * `hoy`, el día civil de Argentina): el tope de ayer no se reescribe, una corrección se carga hacia adelante o anulando. La norma es un texto no vacío, acotado y hecho solo de la lista de permitidos.
 */
export function decidirCargaDelTope(
  carga: CargaDeTope,
  versiones: readonly VersionDelTope[],
  hoy: FechaCivil,
): Resultado<VersionParaInsertar, ErrorDeCargaDelTope> {
  let importeEnCentavos: bigint;
  try {
    importeEnCentavos = importeDesdeTexto(
      moneda(carga.importe.moneda),
      carga.importe.monto,
    ).unidades;
  } catch (error) {
    if (!(error instanceof ErrorDeValor)) throw error;
    return err(error.codigo === "MONEDA_NO_SOPORTADA" ? "MONEDA_INVALIDA" : "IMPORTE_INVALIDO");
  }
  if (importeEnCentavos <= 0n) return err("IMPORTE_INVALIDO");
  const vigencia = fechaCivilDesdeTexto(carga.vigenteDesde);
  if (!vigencia.ok) return err("VIGENCIA_INVALIDA");
  if (vigencia.valor < hoy) return err("VIGENCIA_RETROACTIVA");
  // Recortada y compuesta (NFC) ANTES de mirar la lista: «é» de una o de dos piezas es el mismo texto.
  const norma = carga.norma.trim().normalize("NFC");
  if (norma === "") return err("NORMA_OBLIGATORIA");
  if (norma.length > LARGO_MAXIMO_DE_LA_NORMA || !NORMA_PERMITIDA.test(norma)) {
    return err("NORMA_INVALIDA");
  }
  return ok({
    numero: siguienteNumero(versiones),
    importeEnCentavos,
    moneda: MONEDA_DEL_TOPE,
    vigenteDesde: vigencia.valor,
    norma,
    anulaA: null,
  });
}

/**
 * Decide la fila espejo que ANULA una versión mal cargada: repite su importe, su moneda, su vigencia y su norma (la base lo exige y así la tabla se lee sola) y
 * nunca se edita ni se borra nada. Se anula una versión que existe, que no es ya una anulación y que no está anulada (la base lo impone con una única).
 * Anulada, la versión anterior vuelve a regir (`topeVigente`). SUPUESTO (DEC-FIS-001) (ingeniero): el brief pide «una fila espejo» sin fijar su forma; se eligió repetir los datos de lo que anula. Costo de revertir: una migración nueva.
 */
export function decidirAnulacionDelTope(
  anulaA: number,
  versiones: readonly VersionConNorma[],
): Resultado<VersionParaInsertar, ErrorDeAnulacionDelTope> {
  const version = versiones.find((v) => v.numero === anulaA);
  if (version === undefined) return err("VERSION_A_ANULAR_NO_ENCONTRADA");
  if (version.anulaA !== null) return err("NO_SE_ANULA_UNA_ANULACION");
  if (versiones.some((v) => v.anulaA === anulaA)) return err("VERSION_YA_ANULADA");
  return ok({
    numero: siguienteNumero(versiones),
    importeEnCentavos: version.importeEnCentavos,
    moneda: version.moneda,
    vigenteDesde: version.vigenteDesde,
    norma: version.norma,
    anulaA,
  });
}

/**
 * Un cliente exento o no alcanzado no se factura como consumidor final sin nombre en letra B: la norma obliga a identificarlo sin mirar el importe (dueño, 29/12/2026).
 */
export const faltaIdentificarAlExento = (
  contenido: Readonly<{ tipo: TipoDeComprobante; receptor: Pick<Receptor, "documento"> }>,
  clienteExentoONoAlcanzado: boolean | undefined,
): boolean =>
  clienteExentoONoAlcanzado === true &&
  contenido.receptor.documento.tipo === "SIN_IDENTIFICAR" &&
  letraDeComprobante(contenido.tipo) === "B";
