import type { ContextoDePlataforma } from "../../contexto/contexto";
import {
  decidirAnulacionDelTope,
  decidirCargaDelTope,
  traducirErroresDelTope,
  type ErrorDeAnulacionDelTope,
  type ErrorDeCargaDelTope,
  type RepositorioDelTope,
  type VersionParaInsertar,
} from "../../modulos/fiscal/publico";
import { explicacionDesdeTexto } from "../../modulos/cierre/publico";
import { formatearDecimalFijo } from "../../primitivas/cantidad/decimal-fijo";
import type { ImporteJson } from "../../primitivas/dinero/importe";
import { decimalesDe } from "../../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { DeclaracionDeAccionDePlataforma } from "../consultas/declaraciones";
import {
  ejecutarCasoDePlataforma,
  type DependenciasDeCasoDePlataforma,
  type ErrorComunDeCasoDePlataforma,
  type TxDeCasoDePlataforma,
} from "./caso-de-plataforma";

/** La operación con la que se guarda la clave de idempotencia (la tabla exige `^[a-z_.]+$`). */
export const OPERACION_CARGAR_TOPE_DE_CONSUMIDOR_FINAL = "tope_de_consumidor_final.cargar";

/** El caso de uso y la acción que exige al guard (cruce X1 de ADR-003): solo ADMIN, con segundo factor reciente. */
export const DECLARACION_DE_CARGAR_TOPE_DE_CONSUMIDOR_FINAL = {
  accion: "tope_de_consumidor_final.cargar",
} as const satisfies DeclaracionDeAccionDePlataforma;

/** Lo que recibe el trabajo de este caso: el repositorio del tope y lo común de plataforma (guard, auditoría, idempotencia). */
export type TxDelTope = TxDeCasoDePlataforma & Readonly<{ tope: RepositorioDelTope }>;
export type DependenciasDelTope = DependenciasDeCasoDePlataforma<TxDelTope>;

type Comun = Readonly<{
  /** Identifica el pedido: repetirlo con la misma clave devuelve lo mismo SIN agregar otra versión ni auditar de nuevo. */
  claveDeIdempotencia: string;
  /** Por qué: obligatorio y queda con quién y cuándo en la fila y en la auditoría de plataforma. */
  motivo: string;
}>;

/** Una versión nueva: el importe en pesos (texto decimal), desde qué día civil de Argentina rige y la norma que lo fija. */
export type EntradaDeCargarTope = Comun &
  Readonly<{ importe: ImporteJson; vigenteDesde: string; norma: string }>;

/** Anular una versión mal cargada con una fila espejo (nada se edita ni se borra): la anterior vuelve a regir. */
export type EntradaDeAnularTope = Comun & Readonly<{ anulaA: number }>;

export type EntradaDeCargarOAnularTope = EntradaDeCargarTope | EntradaDeAnularTope;

export type SalidaDeCargarTope = Readonly<{
  /** El número de la fila que quedó (la versión nueva o la anulación). */
  numero: number;
  repetida: boolean;
}>;

type ErrorDelPedido = "MOTIVO_OBLIGATORIO" | "MOTIVO_INVALIDO" | "PEDIDO_INVALIDO";

/** Lo que la base puede rechazar a último momento (una carrera o una carga que se saltee el código): la segunda barrera, nunca un error sin nombre. */
const MOTIVOS_QUE_ADMITE = [
  "VERSION_CONCURRENTE",
  "VERSION_YA_ANULADA",
  "ANULACION_INVALIDA",
  "VIGENCIA_RETROACTIVA",
  "IMPORTE_INVALIDO",
  "MONEDA_INVALIDA",
  "NORMA_INVALIDA",
  "MOTIVO_INVALIDO",
  "VERSION_A_ANULAR_NO_ENCONTRADA",
] as const;

export type ErrorAlCargarTope =
  | ErrorComunDeCasoDePlataforma
  | ErrorDelPedido
  | ErrorDeCargaDelTope
  | ErrorDeAnulacionDelTope
  | (typeof MOTIVOS_QUE_ADMITE)[number];

type Pedido = Readonly<{ motivo: string; fila: "CARGAR" | "ANULAR" }> &
  (
    | Readonly<{ fila: "CARGAR"; importe: ImporteJson; vigenteDesde: string; norma: string }>
    | Readonly<{ fila: "ANULAR"; anulaA: number }>
  );

const esAnulacion = (entrada: EntradaDeCargarOAnularTope): entrada is EntradaDeAnularTope =>
  "anulaA" in entrada;
const esCarga = (entrada: EntradaDeCargarOAnularTope): entrada is EntradaDeCargarTope =>
  "importe" in entrada && "vigenteDesde" in entrada && "norma" in entrada;

/**
 * Cargar una versión del tope de consumidor final, o anular una mal cargada (PR-VFCP-TOPE-CF, DEC-FIS-001). Contexto de PLATAFORMA, solo ADMIN con segundo factor reciente
 * (`tope_de_consumidor_final.cargar`); ninguna empresa lo tiene. Es un dato GLOBAL y de solo inserción: la fila trae quién (el actor de la sesión, que la base verifica),
 * cuándo, el motivo y la norma, y la auditoría de plataforma lo repite en la misma transacción. La carga NO es retroactiva (rige desde hoy en Argentina o más tarde). El número es
 * el siguiente al mayor: dos cargas a la vez con distinta clave dan números distintos y consecutivos (la que choca reintenta y toma el siguiente) y la de mayor número manda.
 * Con la MISMA clave, repetir devuelve lo del primero sin escribir ni auditar de nuevo; con otra entrada, `CLAVE_REUTILIZADA`.
 * Previene: un tope escrito en el código o editable por una empresa, y un cambio fiscal de todas las empresas sin quién, cuándo ni por qué.
 */
export function armarCargarTopeDeConsumidorFinal(dependencias: DependenciasDelTope) {
  return async function cargarTopeDeConsumidorFinal(
    contexto: ContextoDePlataforma,
    entrada: EntradaDeCargarOAnularTope,
  ): Promise<Resultado<SalidaDeCargarTope, ErrorAlCargarTope>> {
    const resultado = await ejecutarCasoDePlataforma<
      TxDelTope,
      SalidaDeCargarTope,
      Pedido,
      ErrorDelPedido | ErrorDeCargaDelTope | ErrorDeAnulacionDelTope
    >(dependencias, {
      contexto,
      accion: DECLARACION_DE_CARGAR_TOPE_DE_CONSUMIDOR_FINAL.accion,
      operacion: OPERACION_CARGAR_TOPE_DE_CONSUMIDOR_FINAL,
      claveDeIdempotencia: entrada.claveDeIdempotencia,
      validar: () => {
        // El motivo usa LA lista de permitidos de la explicación del cierre (la misma de 0152 y 0027: una regla, un lugar); en blanco es `null`.
        const explicacion = explicacionDesdeTexto(entrada.motivo);
        if (!explicacion.ok) return err("MOTIVO_INVALIDO");
        if (explicacion.valor === null) return err("MOTIVO_OBLIGATORIO");
        const motivo = explicacion.valor;
        // Una carga O una anulación, nunca las dos ni ninguna: la forma decide qué se hace.
        if (esAnulacion(entrada) && !esCarga(entrada)) {
          return ok({
            entrada: { fila: "ANULAR", anulaA: entrada.anulaA, motivo },
            valor: { fila: "ANULAR", anulaA: entrada.anulaA, motivo },
          });
        }
        if (esCarga(entrada) && !esAnulacion(entrada)) {
          // La huella lleva lo pedido en forma canónica: el mismo pedido escrito distinto es el mismo pedido.
          const canonico = {
            fila: "CARGAR",
            importe: { moneda: entrada.importe.moneda, monto: entrada.importe.monto },
            vigenteDesde: entrada.vigenteDesde,
            norma: entrada.norma.trim(),
            motivo,
          } as const;
          return ok({ entrada: canonico, valor: canonico });
        }
        return err("PEDIDO_INVALIDO");
      },
      trabajar: async (tx, pedido) => {
        const hoy = hoyEnArgentina(contexto.ahora);
        if (!hoy.ok) throw new RangeError("no se pudo calcular el día en Argentina");
        const versiones = await tx.tope.versiones();
        const decidida: Resultado<
          VersionParaInsertar,
          ErrorDeCargaDelTope | ErrorDeAnulacionDelTope
        > =
          pedido.fila === "ANULAR"
            ? decidirAnulacionDelTope(pedido.anulaA, versiones)
            : decidirCargaDelTope(
                {
                  importe: pedido.importe,
                  vigenteDesde: pedido.vigenteDesde,
                  norma: pedido.norma,
                },
                versiones,
                hoy.valor,
              );
        if (!decidida.ok) return decidida;
        const fila = decidida.valor;
        // Un choque de número (otra carga entró entre la lectura y la escritura) sale como `Unicidad` y la plantilla repite UNA vez con la foto nueva.
        await tx.tope.insertar(fila, pedido.motivo);
        return ok({
          salida: { numero: fila.numero, repetida: false },
          constancias: [
            {
              accion:
                fila.anulaA === null
                  ? "TOPE_DE_CONSUMIDOR_FINAL_CARGADO"
                  : "TOPE_DE_CONSUMIDOR_FINAL_ANULADO",
              entidad: "tope_de_consumidor_final",
              entidadId: String(fila.numero),
              antes: null,
              despues: {
                numero: fila.numero,
                importe: formatearDecimalFijo(fila.importeEnCentavos, decimalesDe(fila.moneda)),
                moneda: fila.moneda,
                vigenteDesde: fila.vigenteDesde,
                norma: fila.norma,
                anulaA: fila.anulaA,
                motivo: pedido.motivo,
              },
            },
          ],
        });
      },
      comoRepeticion: (guardado) => ({ ...guardado, repetida: true }),
    });
    return traducirErroresDelTope(resultado, MOTIVOS_QUE_ADMITE);
  };
}
