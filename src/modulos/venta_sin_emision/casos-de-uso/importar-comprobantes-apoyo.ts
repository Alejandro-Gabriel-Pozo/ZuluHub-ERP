import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  FICHA_DE_TIPO_DE_VENTA_CARGADA,
  type TipoDeVentaCargada,
} from "../../../primitivas/comprobante-fiscal/tipos-de-venta-cargada";
import { importeATextoDeCentavos } from "../dominio/desglose";
import { huellaDelPedido } from "../dominio/huella";
import type {
  FilaDeComprobanteImportado,
  MotivoDeFilaConProblema,
} from "../dominio/importacion/fila-importada";
import type { AltaDeComprobanteImportado } from "../persistencia/repositorio-de-importaciones";
import type { PuntoDeVentaExterno } from "../persistencia/repositorio-de-puntos";
import type { TxDeVentaSinEmision } from "./contrato";

/** Lo puro de la importación de ARCA (CVC-7b): cómo una fila del archivo pasa a ser el alta del comprobante. Sin base ni reloj: el mismo archivo da siempre la misma huella. */

export type MotivoDeFilaDeImportacion =
  MotivoDeFilaConProblema | "TIPO_O_LETRA_NO_CORRESPONDE" | "YA_CARGADA";

export const importe = (centavos: bigint): string => importeATextoDeCentavos(centavos);
const conSigno = (centavos: bigint): string =>
  centavos < 0n ? `-${importe(-centavos)}` : importe(centavos);

const CLASE_DE_LA_BASE = {
  FACTURA: "FACTURA",
  TIQUE: "TIQUE",
  NOTA_DE_DEBITO: "NOTA_DE_DEBITO",
  NOTA_DE_CREDITO: "NOTA_DE_CREDITO",
} as const;

/** El comprobante tal como entra de ARCA: pendiente de completar, con lo que informa el archivo y el IVA calculado aparte; el documento y la denominación solo van al comprobante. */
export function aAlta(
  fila: FilaDeComprobanteImportado,
  punto: PuntoDeVentaExterno,
  importacionId: string,
  persona: string,
): AltaDeComprobanteImportado {
  const ficha = FICHA_DE_TIPO_DE_VENTA_CARGADA[fila.tipo];
  const huella = huellaDelPedido([
    punto.id,
    fila.tipo,
    fila.numero,
    fila.fecha,
    fila.receptor === null ? null : [fila.receptor.codigoDeTipoDeDocumento, fila.receptor.numero],
    fila.denominacion,
    fila.cae,
    importe(fila.totalEnCentavos),
    importe(fila.netoGravadoTotalEnCentavos),
    importe(fila.noGravadoEnCentavos),
    importe(fila.exentoEnCentavos),
    importe(fila.otrosTributosEnCentavos),
    importe(fila.ivaTotalDeArcaEnCentavos),
  ]);
  return {
    puntoId: punto.id,
    sucursalId: punto.sucursalId,
    clase: CLASE_DE_LA_BASE[ficha.clase],
    tipo: fila.tipo,
    numero: fila.numero,
    fechaDelComprobante: fila.fecha,
    receptorDocumento: fila.receptor?.numero ?? null,
    receptorNombre: fila.denominacion,
    receptorTipoDocumento: fila.receptor?.codigoDeTipoDeDocumento ?? null,
    desglose: fila.soloConElTotal
      ? null
      : {
          netoGravado: importe(fila.netoGravadoTotalEnCentavos),
          noGravado: importe(fila.noGravadoEnCentavos),
          exento: importe(fila.exentoEnCentavos),
          iva: importe(fila.ivaTotalDeArcaEnCentavos),
        },
    total: importe(fila.totalEnCentavos),
    otrosTributos: importe(fila.otrosTributosEnCentavos),
    ivaCalculado: fila.soloConElTotal ? null : importe(fila.ivaTotalCalculadoEnCentavos),
    diferenciaDeCierre: fila.soloConElTotal ? null : conSigno(fila.diferencias.cierreContraElTotal),
    diferenciaDeIva: fila.soloConElTotal
      ? null
      : conSigno(fila.diferencias.ivaDeArcaContraElCalculado),
    diferenciaConArca: fila.conAlarma,
    reintegro: fila.reintegro === null ? null : importe(fila.reintegro.importeEnCentavos),
    cae: fila.cae,
    importacionId,
    filaDeImportacion: fila.filaDeOrigen,
    claveDeIdempotencia: `imp-${importacionId}-${String(fila.filaDeOrigen)}`,
    huella,
    registradoPor: persona,
  };
}

/** La letra que se compara con las que el emisor puede emitir; `null` si el tipo no la lleva (el tique 83). La T no se compara: se rechaza antes. */
const letraAComparar = (tipo: TipoDeVentaCargada): "A" | "B" | "C" | null => {
  const letra = FICHA_DE_TIPO_DE_VENTA_CARGADA[tipo].letra;
  return letra === "A" || letra === "B" || letra === "C" ? letra : null;
};

export type Clasificada =
  | Readonly<{ fila: FilaDeComprobanteImportado; estado: "NUEVA" }>
  | Readonly<{ fila: FilaDeComprobanteImportado; estado: "YA_CARGADA" }>
  | Readonly<{
      fila: FilaDeComprobanteImportado;
      estado: "CON_PROBLEMAS";
      motivo: MotivoDeFilaDeImportacion;
    }>;

/** Clasifica las filas de UN punto de la sucursal contra la base de este momento: la letra contra la condición del emisor a la fecha y lo ya cargado (vigente, mismo tipo y número). */
export async function clasificarLasDelPunto(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  punto: PuntoDeVentaExterno,
  filas: readonly FilaDeComprobanteImportado[],
): Promise<readonly Clasificada[]> {
  if (filas.length === 0) return [];
  const numeros = filas.map((f) => f.numero);
  const vigentes = await tx.importaciones.numerosVigentes(
    contexto.empresaId,
    punto.id,
    Math.min(...numeros),
    Math.max(...numeros),
  );
  const letrasPorFecha = new Map<string, readonly ("A" | "B" | "C")[] | null>();
  const resultado: Clasificada[] = [];
  for (const fila of filas) {
    if (fila.tipo === "FACTURA_T") {
      resultado.push({ fila, estado: "CON_PROBLEMAS", motivo: "TIPO_O_LETRA_NO_CORRESPONDE" });
      continue;
    }
    const letra = letraAComparar(fila.tipo);
    if (letra !== null) {
      if (!letrasPorFecha.has(fila.fecha)) {
        letrasPorFecha.set(
          fila.fecha,
          await tx.letrasDelEmisor.letrasPermitidas(contexto.empresaId, punto.emisorId, fila.fecha),
        );
      }
      const permitidas = letrasPorFecha.get(fila.fecha) ?? null;
      // Sin condición verificable a esa fecha no se supone ninguna letra: cierra.
      if (permitidas === null || !permitidas.includes(letra)) {
        resultado.push({ fila, estado: "CON_PROBLEMAS", motivo: "TIPO_O_LETRA_NO_CORRESPONDE" });
        continue;
      }
    }
    resultado.push({
      fila,
      estado: vigentes.has(`${fila.tipo}:${String(fila.numero)}`) ? "YA_CARGADA" : "NUEVA",
    });
  }
  return resultado;
}

/** Las filas agrupadas por punto de venta, en el orden en que aparece cada punto. */
export function agruparPorPunto(
  filas: readonly FilaDeComprobanteImportado[],
): ReadonlyMap<number, readonly FilaDeComprobanteImportado[]> {
  const grupos = new Map<number, FilaDeComprobanteImportado[]>();
  for (const fila of filas) {
    const grupo = grupos.get(fila.puntoDeVenta);
    if (grupo === undefined) grupos.set(fila.puntoDeVenta, [fila]);
    else grupo.push(fila);
  }
  return grupos;
}
