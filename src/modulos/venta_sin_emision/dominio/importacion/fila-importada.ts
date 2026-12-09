import {
  FICHA_DE_TIPO_DE_VENTA_CARGADA,
  type TipoDeVentaCargada,
} from "../../../../primitivas/comprobante-fiscal/tipos-de-venta-cargada";
import { cuitDesdeTexto } from "../../../../primitivas/identificacion-fiscal/cuit";
import { err, ok, type Resultado } from "../../../../primitivas/resultado/resultado";
import { textoDeUnaLineaDesdeTexto } from "../../../../primitivas/texto/texto-de-una-linea";
import { ivaDeUnNeto } from "../desglose";
import { CARACTERES_MAXIMOS_POR_CELDA } from "./limites";
import type { CampoDelArchivo } from "./encabezados";
import { superaLaTolerancia, TOLERANCIA_DE_CIERRE_DE_IMPORTACION } from "./tolerancia";
import {
  CODIGO_DE_DOCUMENTO_SIN_IDENTIFICAR,
  codigoDeDocumentoDeArca,
  tipoDeArca,
} from "./tipos-y-documentos";
import {
  centavosDeArca,
  enteroDeArca,
  esMonedaPesos,
  esTipoDeCambioUno,
  fechaDeArca,
  type FormatoDeArchivo,
} from "./valores-de-arca";

/**
 * El MODELO INTERNO ÚNICO de un comprobante leído del archivo de ARCA (CVC-7a; brief PR-CVC-7 §4): los dos lectores (Excel y CSV) terminan acá y desde acá todo es común. Dinero en centavos enteros (`bigint`, pesos);
 * nada que el archivo no traiga se inventa (una celda vacía es `null`). El IVA que entra al libro es el que INFORMA ARCA (criterio P2, 09/12/2026); el CALCULADO por el sistema (neto × alícuota, redondeado por alícuota con
 * la política vigente, `ivaDeUnNeto`) se guarda aparte, como control: la diferencia entre ambos y la del cierre contra el total son las que disparan la alarma «Diferencia con ARCA» (informa, NO bloquea).
 * Reglas de tipo: los tiques 81 y 83 vienen sin CAE; el 83 sin documento y el 81 con el documento del receptor; el tique sin neto ni IVA entra «solo con el total» y no se controla. La factura T (195) entra con los
 * importes tal como vienen: el REINTEGRO (IVA devuelto al turista) se DERIVA del archivo (suma de las partes − total, solo si pasa la tolerancia) y queda marcado como derivado; sin T o sin diferencia no se inventa.
 * Previene: dos formatos que cargan lo mismo distinto, una diferencia de centavos que bloquea un comprobante legítimo, o un IVA que se «arregla» para que cierre. Chequeo: `fila-importada.test.ts`.
 */

export type AlicuotaDeLaImportacion = "0" | "2.5" | "5" | "10.5" | "21" | "27";
const ALICUOTAS: readonly AlicuotaDeLaImportacion[] = ["0", "2.5", "5", "10.5", "21", "27"];

const CAMPO_DEL_NETO: Readonly<Record<AlicuotaDeLaImportacion, CampoDelArchivo>> = {
  "0": "neto0",
  "2.5": "neto2_5",
  "5": "neto5",
  "10.5": "neto10_5",
  "21": "neto21",
  "27": "neto27",
};
const CAMPO_DEL_IVA: Readonly<Record<Exclude<AlicuotaDeLaImportacion, "0">, CampoDelArchivo>> = {
  "2.5": "iva2_5",
  "5": "iva5",
  "10.5": "iva10_5",
  "21": "iva21",
  "27": "iva27",
};

export type ImportePorAlicuotaImportado = Readonly<{
  alicuota: AlicuotaDeLaImportacion;
  netoEnCentavos: bigint;
  /** El IVA que informa ARCA (0 en la alícuota 0 %: no hay columna). */
  ivaDeArcaEnCentavos: bigint;
  /** El IVA que calcula el sistema a partir del neto (control). */
  ivaCalculadoEnCentavos: bigint;
}>;

export type FilaDeComprobanteImportado = Readonly<{
  /** Número de fila en el archivo (1 = la primera de la hoja o del CSV): para decirle a la persona dónde está el problema. */
  filaDeOrigen: number;
  puntoDeVenta: number;
  tipo: TipoDeVentaCargada;
  numero: number;
  /** Fecha civil `AAAA-MM-DD` (sin zona horaria). */
  fecha: string;
  /** `null`: sin documento (tique 83, consumidor final sin identificar). El documento va solo al comprobante, nunca a la auditoría ni al log. */
  receptor: Readonly<{ codigoDeTipoDeDocumento: number; numero: string }> | null;
  denominacion: string | null;
  cae: string | null;
  /** Solo las alícuotas que el archivo informa (neto o IVA distinto de vacío), en el orden de siempre. */
  importesPorAlicuota: readonly ImportePorAlicuotaImportado[];
  netoGravadoTotalEnCentavos: bigint;
  noGravadoEnCentavos: bigint;
  exentoEnCentavos: bigint;
  /** Un importe único, tal como llega (no se desglosa). */
  otrosTributosEnCentavos: bigint;
  ivaTotalDeArcaEnCentavos: bigint;
  ivaTotalCalculadoEnCentavos: bigint;
  totalEnCentavos: bigint;
  /** Solo la factura T cuando la suma de las partes supera al total más que la tolerancia: lo derivado del archivo. */
  reintegro: Readonly<{ importeEnCentavos: bigint; derivado: true }> | null;
  /** Tique sin neto ni IVA: entra solo con el total y no se controla. */
  soloConElTotal: boolean;
  /** Las diferencias (con signo, en centavos) que se miran contra la tolerancia; todas 0 si `soloConElTotal`. */
  diferencias: Readonly<{
    cierreContraElTotal: bigint;
    ivaDeArcaContraElCalculado: bigint;
    netoPorAlicuotaContraElTotal: bigint;
    ivaPorAlicuotaContraElTotal: bigint;
  }>;
  /** «Diferencia con ARCA»: alguna de las diferencias pasa de la tolerancia. Informa; no bloquea. */
  conAlarma: boolean;
}>;

export type MotivoDeFilaConProblema =
  | "TIPO_NO_SOPORTADO"
  | "FECHA_INVALIDA"
  | "PUNTO_DE_VENTA_INVALIDO"
  | "NUMERO_INVALIDO"
  | "RANGO_DE_NUMEROS"
  | "MONEDA_DISTINTA_DE_PESOS"
  | "TIPO_DE_CAMBIO_INVALIDO"
  | "CAE_INVALIDO"
  | "DOCUMENTO_NO_SOPORTADO"
  | "DOCUMENTO_INVALIDO"
  | "DENOMINACION_INVALIDA"
  | "IMPORTE_INVALIDO"
  | "SIGNO_NO_ESPERADO"
  | "FILA_MAL_FORMADA"
  | "REPETIDA_EN_EL_ARCHIVO";

export type FilaConProblema = Readonly<{ filaDeOrigen: number; motivo: MotivoDeFilaConProblema }>;

const MAXIMO_DE_PUNTO_DE_VENTA = 99999;
const MAXIMO_DE_NUMERO = 99999999;
const FORMA_DEL_CAE = /^\d{14}$/;

type Celdas = ReadonlyMap<CampoDelArchivo, string | null>;

function importeOpcional(
  celdas: Celdas,
  campo: CampoDelArchivo,
  formato: FormatoDeArchivo,
): Resultado<bigint | null, "IMPORTE_INVALIDO"> {
  const texto = celdas.get(campo) ?? null;
  if (texto === null) return ok(null);
  const centavos = centavosDeArca(texto, formato);
  return centavos === null ? err("IMPORTE_INVALIDO") : ok(centavos);
}

/** Interpreta UNA fila del archivo (ya separada por columna). Lo que no se entiende la manda a «Con problemas» con su motivo: no se corrige, no se redondea, no se adivina. */
export function interpretarFila(
  filaDeOrigen: number,
  celdas: Celdas,
  formato: FormatoDeArchivo,
): Resultado<FilaDeComprobanteImportado, MotivoDeFilaConProblema> {
  const celda = (campo: CampoDelArchivo): string | null => celdas.get(campo) ?? null;

  const textoDelTipo = celda("tipo");
  const tipo = textoDelTipo === null ? null : tipoDeArca(textoDelTipo, formato);
  if (tipo === null) return err("TIPO_NO_SOPORTADO");
  const ficha = FICHA_DE_TIPO_DE_VENTA_CARGADA[tipo];

  const textoDeLaFecha = celda("fecha");
  const fecha = textoDeLaFecha === null ? null : fechaDeArca(textoDeLaFecha, formato);
  if (fecha === null) return err("FECHA_INVALIDA");

  const textoDelPunto = celda("puntoDeVenta");
  const puntoDeVenta =
    textoDelPunto === null ? null : enteroDeArca(textoDelPunto, MAXIMO_DE_PUNTO_DE_VENTA);
  if (puntoDeVenta === null) return err("PUNTO_DE_VENTA_INVALIDO");

  const textoDesde = celda("numeroDesde");
  const textoHasta = celda("numeroHasta");
  const desde = textoDesde === null ? null : enteroDeArca(textoDesde, MAXIMO_DE_NUMERO);
  const hasta = textoHasta === null ? null : enteroDeArca(textoHasta, MAXIMO_DE_NUMERO);
  if (desde === null || hasta === null) return err("NUMERO_INVALIDO");
  if (desde !== hasta) return err("RANGO_DE_NUMEROS");

  const moneda = celda("moneda");
  if (moneda === null || !esMonedaPesos(moneda)) return err("MONEDA_DISTINTA_DE_PESOS");
  const textoDelCambio = celda("tipoDeCambio");
  if (textoDelCambio !== null) {
    const esUno = esTipoDeCambioUno(textoDelCambio);
    if (esUno === null) return err("TIPO_DE_CAMBIO_INVALIDO");
    if (!esUno) return err("MONEDA_DISTINTA_DE_PESOS");
  }

  const cae = celda("cae");
  if (cae !== null && !FORMA_DEL_CAE.test(cae)) return err("CAE_INVALIDO");

  let receptor: FilaDeComprobanteImportado["receptor"] = null;
  const textoDelTipoDeDocumento = celda("tipoDeDocumento");
  const numeroDeDocumento = celda("numeroDeDocumento");
  if (textoDelTipoDeDocumento !== null) {
    const codigo = codigoDeDocumentoDeArca(textoDelTipoDeDocumento, formato);
    if (codigo === null) return err("DOCUMENTO_NO_SOPORTADO");
    if (codigo !== CODIGO_DE_DOCUMENTO_SIN_IDENTIFICAR) {
      if (numeroDeDocumento === null || !/^\d{1,20}$/.test(numeroDeDocumento)) {
        return err("DOCUMENTO_INVALIDO");
      }
      if (codigo === 80 && !cuitDesdeTexto(numeroDeDocumento).ok) return err("DOCUMENTO_INVALIDO");
      receptor = { codigoDeTipoDeDocumento: codigo, numero: numeroDeDocumento };
    }
  } else if (numeroDeDocumento !== null && !/^0*$/.test(numeroDeDocumento)) {
    return err("DOCUMENTO_INVALIDO");
  }

  let denominacion: string | null = null;
  const textoDeLaDenominacion = celda("denominacion");
  if (textoDeLaDenominacion !== null) {
    const texto = textoDeUnaLineaDesdeTexto(textoDeLaDenominacion, {
      maximo: CARACTERES_MAXIMOS_POR_CELDA,
      exigirUnaLetra: false,
    });
    if (!texto.ok) return err("DENOMINACION_INVALIDA");
    denominacion = texto.valor;
  }

  // Importes: cualquier celda con algo que no es un importe, o con signo, descarta la fila.
  const importe = (campo: CampoDelArchivo): Resultado<bigint | null, "IMPORTE_INVALIDO"> =>
    importeOpcional(celdas, campo, formato);
  const leidos = new Map<CampoDelArchivo, bigint | null>();
  const camposDeImporte: readonly CampoDelArchivo[] = [
    ...ALICUOTAS.map((a) => CAMPO_DEL_NETO[a]),
    "iva2_5",
    "iva5",
    "iva10_5",
    "iva21",
    "iva27",
    "netoGravadoTotal",
    "noGravado",
    "exento",
    "otrosTributos",
    "totalIva",
    "total",
  ];
  for (const campo of camposDeImporte) {
    const leido = importe(campo);
    if (!leido.ok) return leido;
    leidos.set(campo, leido.valor);
  }
  const total = leidos.get("total") ?? null;
  if (total === null) return err("IMPORTE_INVALIDO");
  if ([...leidos.values()].some((v) => v !== null && v < 0n)) {
    return err(
      ficha.clase === "FACTURA" || ficha.clase === "TIQUE"
        ? "IMPORTE_INVALIDO"
        : "SIGNO_NO_ESPERADO",
    );
  }
  const valor = (campo: CampoDelArchivo): bigint => leidos.get(campo) ?? 0n;

  const importesPorAlicuota: ImportePorAlicuotaImportado[] = [];
  let sumaDeNetos = 0n;
  let sumaDeIvaDeArca = 0n;
  let sumaDeIvaCalculado = 0n;
  for (const alicuota of ALICUOTAS) {
    const neto = leidos.get(CAMPO_DEL_NETO[alicuota]) ?? null;
    const iva = alicuota === "0" ? null : (leidos.get(CAMPO_DEL_IVA[alicuota]) ?? null);
    if (neto === null && iva === null) continue;
    const netoEnCentavos = neto ?? 0n;
    const ivaDeArcaEnCentavos = iva ?? 0n;
    const ivaCalculadoEnCentavos = alicuota === "0" ? 0n : ivaDeUnNeto(netoEnCentavos, alicuota);
    importesPorAlicuota.push({
      alicuota,
      netoEnCentavos,
      ivaDeArcaEnCentavos,
      ivaCalculadoEnCentavos,
    });
    sumaDeNetos += netoEnCentavos;
    sumaDeIvaDeArca += ivaDeArcaEnCentavos;
    sumaDeIvaCalculado += ivaCalculadoEnCentavos;
  }

  const netoGravadoTotal = leidos.get("netoGravadoTotal") ?? sumaDeNetos;
  const ivaTotal = leidos.get("totalIva") ?? sumaDeIvaDeArca;
  const noGravado = valor("noGravado");
  const exento = valor("exento");
  const otrosTributos = valor("otrosTributos");

  const soloConElTotal =
    ficha.clase === "TIQUE" &&
    netoGravadoTotal === 0n &&
    ivaTotal === 0n &&
    noGravado === 0n &&
    exento === 0n &&
    otrosTributos === 0n &&
    importesPorAlicuota.every((i) => i.netoEnCentavos === 0n && i.ivaDeArcaEnCentavos === 0n);

  const suma = netoGravadoTotal + noGravado + exento + otrosTributos + ivaTotal;
  let reintegro: FilaDeComprobanteImportado["reintegro"] = null;
  if (tipo === "FACTURA_T" && suma - total > TOLERANCIA_DE_CIERRE_DE_IMPORTACION) {
    reintegro = { importeEnCentavos: suma - total, derivado: true };
  }
  const diferencias = soloConElTotal
    ? {
        cierreContraElTotal: 0n,
        ivaDeArcaContraElCalculado: 0n,
        netoPorAlicuotaContraElTotal: 0n,
        ivaPorAlicuotaContraElTotal: 0n,
      }
    : {
        cierreContraElTotal: suma - (reintegro?.importeEnCentavos ?? 0n) - total,
        ivaDeArcaContraElCalculado: ivaTotal - sumaDeIvaCalculado,
        netoPorAlicuotaContraElTotal: netoGravadoTotal - sumaDeNetos,
        ivaPorAlicuotaContraElTotal: ivaTotal - sumaDeIvaDeArca,
      };

  return ok({
    filaDeOrigen,
    puntoDeVenta,
    tipo,
    numero: desde,
    fecha,
    receptor,
    denominacion,
    cae,
    importesPorAlicuota,
    netoGravadoTotalEnCentavos: netoGravadoTotal,
    noGravadoEnCentavos: noGravado,
    exentoEnCentavos: exento,
    otrosTributosEnCentavos: otrosTributos,
    ivaTotalDeArcaEnCentavos: ivaTotal,
    ivaTotalCalculadoEnCentavos: sumaDeIvaCalculado,
    totalEnCentavos: total,
    reintegro,
    soloConElTotal,
    diferencias,
    conAlarma: Object.values(diferencias).some(superaLaTolerancia),
  });
}
