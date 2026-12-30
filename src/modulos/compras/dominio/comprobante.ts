import { dividirRedondeando } from "../../../primitivas/cantidad/redondeo-entero";
import { porcentajeDesdeTexto } from "../../../primitivas/cantidad/porcentaje";
import type { CondicionIva } from "../../../primitivas/identificacion-fiscal/condicion-iva";
import { POLITICA_VIGENTE } from "../../../primitivas/dinero/redondeo";
import {
  ALICUOTAS_DE_COMPROBANTE as ALICUOTAS_DE_COMPRA,
  FICHA_DE_TIPO_DE_COMPROBANTE,
  NUMERO_DE_COMPROBANTE_MAXIMO,
  NUMERO_DE_COMPROBANTE_MINIMO,
  PUNTO_DE_VENTA_MAXIMO,
  PUNTO_DE_VENTA_MINIMO,
  TIPOS_DE_COMPROBANTE_FISCAL as TIPOS_DE_COMPROBANTE_DE_PROVEEDOR,
  claseDeTipoDeComprobante,
  discriminaIva,
  esAlicuotaDeComprobante as esAlicuotaDeCompra,
  esNumeroDeComprobanteValido,
  esPuntoDeVentaValido,
  esTipoDeComprobanteFiscal as esTipoDeComprobanteDeProveedor,
  type AlicuotaDeComprobante as AlicuotaDeCompra,
  type ClaseDeComprobante,
  type LetraDeComprobante,
  type TipoDeComprobanteFiscal as TipoDeComprobanteDeProveedor,
} from "../../../primitivas/comprobante-fiscal/tipos-de-comprobante";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { textoDeUnaLineaDesdeTexto } from "../../../primitivas/texto/texto-de-una-linea";
import { LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_TRIBUTO } from "../../../primitivas/texto/descripcion-de-tributo";
import {
  MAXIMO_DE_UNIDADES_EXACTAS,
  UNO_DE_CANTIDAD,
  UNO_DE_IMPORTE,
  UNO_DE_PRECIO,
  leerCantidadPositiva,
  leerImporte,
  leerPrecioPositivo,
  textoDeImporte,
} from "./decimal";
import { aplicarIvaImpreso, type EntradaDeIvaImpreso, type ErrorDeIvaImpreso } from "./iva-impreso";

/**
 * El comprobante del proveedor (E9 §3.3 y §3.4; `e9-arca-datos-de-compras-panorama.md`): tipos, letras, alícuotas, tributos y las cuentas del Libro
 * de IVA Digital (neto gravado, no gravado, exento, IVA por alícuota, tributos y crédito fiscal computable aparte). Pura, con `bigint`: sin `number`
 * para importes, sin reloj ni azar. No calcula retenciones ni decide nada contable (PC-1 a PC-5 siguen abiertas).
 *
 * Los nueve tipos y las ocho alícuotas viven en `fiscal/dominio` y la regla de módulos impide importarlos (D-E9-9): acá hay una COPIA y la prueba
 * `test/arquitectura/compras-fuente-unica.test.ts` falla si difieren. El IVA se calcula POR LÍNEA, redondeado una vez con la política vigente (PC-5,
 * supuesto). El crédito fiscal computable (DEC-0322; PC-4 a confirmar con el contador): igual al IVA en un comprobante A (factura, nota de crédito o de débito; NV contador) de una empresa responsable inscripto y cero en
 * las demás. En una B o C (sin IVA discriminado) el importe de la línea es el neto y no hay alícuota.
 */
// Los tipos, las letras, las clases, los códigos de ARCA, las alícuotas y los límites del punto de venta y del número viven en la primitiva (CVC-0a) y se re-exportan con los nombres de siempre: Compras y quien la importa no cambian.
export {
  ALICUOTAS_DE_COMPRA,
  FICHA_DE_TIPO_DE_COMPROBANTE,
  NUMERO_DE_COMPROBANTE_MAXIMO,
  NUMERO_DE_COMPROBANTE_MINIMO,
  PUNTO_DE_VENTA_MAXIMO,
  PUNTO_DE_VENTA_MINIMO,
  TIPOS_DE_COMPROBANTE_DE_PROVEEDOR,
  claseDeTipoDeComprobante,
  discriminaIva,
  esAlicuotaDeCompra,
  esNumeroDeComprobanteValido,
  esPuntoDeVentaValido,
  esTipoDeComprobanteDeProveedor,
  type AlicuotaDeCompra,
  type ClaseDeComprobante,
  type LetraDeComprobante,
  type TipoDeComprobanteDeProveedor,
};

/**
 * La condición de la EMPRESA frente al IVA (la de sus datos fiscales: son tres; compras no importa fiscal, así que la lista se copia y la prueba
 * `compras-fuente-unica.test.ts` la compara). De ella depende si el IVA discriminado es crédito fiscal o costo (DEC-0322, DEC del dueño del 11/11/2026).
 */
export const CONDICIONES_DE_IVA_DE_LA_EMPRESA = [
  "RESPONSABLE_INSCRIPTO",
  "MONOTRIBUTO",
  "EXENTO",
] as const;
export type CondicionDeIvaDeLaEmpresa = (typeof CONDICIONES_DE_IVA_DE_LA_EMPRESA)[number];

/**
 * La letra que se espera de un proveedor según su condición frente al IVA (D110, S-15): inscripto → A, monotributo → C; el resto, `null` («se elige a
 * mano»). SUPUESTO (E9-T5, DEC-0301): solo `MONOTRIBUTO` (no el social ni el promovido) da C; el resto queda a mano. Costo de revertir: bajo (una entrada).
 */
export function letraEsperadaDesdeCondicion(
  condicion: CondicionIva | null,
): LetraDeComprobante | null {
  if (condicion === "RESPONSABLE_INSCRIPTO") return "A";
  if (condicion === "MONOTRIBUTO") return "C";
  return null;
}

/** El aviso de D112: la letra del comprobante no es la esperada (no frena; sin letra esperada no hay nada que avisar). */
export function esLetraNoEsperada(
  esperada: LetraDeComprobante | null,
  tipo: TipoDeComprobanteDeProveedor,
): boolean {
  return esperada !== null && FICHA_DE_TIPO_DE_COMPROBANTE[tipo].letra !== esperada;
}

// ---- tributos ---------------------------------------------------------------------------------

/**
 * Los tributos que se CARGAN con una factura (PERCEP-1), en el orden fijo de la pantalla, de la huella y del reparto del gasto. «Sin clasificar» no se ofrece en una carga nueva: queda solo para lo ya cargado con el campo único.
 * Una lista, un lugar: `TIPOS_DE_TRIBUTO` la extiende.
 */
export const TIPOS_DE_TRIBUTO_QUE_SE_CARGAN = [
  "PERCEPCION_IVA",
  "PERCEPCION_OTROS_NACIONALES",
  "PERCEPCION_INGRESOS_BRUTOS",
  "PERCEPCION_MUNICIPAL",
  "IMPUESTO_INTERNO",
  "OTRO_TRIBUTO",
] as const;
export type TipoDeTributoQueSeCarga = (typeof TIPOS_DE_TRIBUTO_QUE_SE_CARGAN)[number];

export const TIPOS_DE_TRIBUTO = [
  ...TIPOS_DE_TRIBUTO_QUE_SE_CARGAN,
  "PERCEPCION_SIN_CLASIFICAR",
] as const;
export type TipoDeTributo = (typeof TIPOS_DE_TRIBUTO)[number];

// La descripción de un «otro tributo» (una línea de hasta 80 caracteres) vive en su primitiva; se reexporta para quien ya la pedía acá.
export { LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_TRIBUTO };

export type EntradaDeTributo = Readonly<{
  tipo: string;
  descripcion?: string | null;
  baseImponible?: string | null;
  /** Porcentaje de 0 a 100 con hasta 2 decimales (`numeric(5,2)`). */
  alicuota?: string | null;
  importe: string;
}>;

export type TributoValido = Readonly<{
  tipo: TipoDeTributo;
  descripcion: string | null;
  baseImponible: string | null;
  alicuota: string | null;
  importe: string;
}>;

// ---- el comprobante completo --------------------------------------------------------------------

export type EntradaDeLineaDeComprobante = Readonly<{
  /** Texto decimal de hasta 4 decimales, mayor que cero. */
  cantidadFacturada: string;
  /** Texto decimal de hasta 6 decimales, mayor que cero. */
  precioNeto: string;
  /** Una de las ocho; `null` en una B o C (no discriminan IVA) y obligatoria en una A. */
  alicuota: string | null;
}>;

export type EntradaDeComprobante = Readonly<{
  tipo: string;
  lineas: readonly EntradaDeLineaDeComprobante[];
  tributos?: readonly EntradaDeTributo[];
  totalSegunFactura: string;
  /** La condición de la empresa frente al IVA, o `null` si no se pudo leer: con IVA discriminado (una A) hace falta (`CONDICION_DE_IVA_NO_DISPONIBLE`). */
  condicionDeLaEmpresa: CondicionDeIvaDeLaEmpresa | null;
  /** El IVA tal como está impreso en el papel, por alícuota (solo en un comprobante que lo discrimina); sin él, rige el calculado. */
  ivaImpreso?: EntradaDeIvaImpreso | null | undefined;
}>;

export type LineaCalculada = Readonly<{
  netoDeLinea: string;
  ivaDeLinea: string;
  alicuota: AlicuotaDeCompra | null;
}>;

export type ImportePorAlicuota = Readonly<{
  alicuota: AlicuotaDeCompra;
  neto: string;
  /** El IVA del papel: el impreso si se escribió, si no el calculado. */
  iva: string;
  /** Solo con IVA impreso: el crédito computable de esta alícuota (el resto de `iva` es el excedente no computable). */
  ivaComputable?: string;
}>;

export type ComprobanteCalculado = Readonly<{
  tipo: TipoDeComprobanteDeProveedor;
  lineas: readonly LineaCalculada[];
  importesPorAlicuota: readonly ImportePorAlicuota[];
  netoGravado: string;
  noGravado: string;
  exento: string;
  iva: string;
  tributos: readonly TributoValido[];
  tributosTotal: string;
  creditoFiscalComputable: string;
  totalCalculado: string;
  totalSegunFactura: string;
  /** `true` si los dos totales difieren a lo sumo en un centavo (la tolerancia del WSFE). */
  totalCoincide: boolean;
  /** El motivo del IVA impreso fuera de la tolerancia; ausente si no hizo falta. */
  motivoDeIvaImpreso?: string;
}>;

export type ErrorDeComprobante =
  | "TIPO_DE_COMPROBANTE_INVALIDO"
  | "LINEAS_REQUERIDAS"
  | "CANTIDAD_INVALIDA"
  | "PRECIO_INVALIDO"
  | "ALICUOTA_INVALIDA"
  | "ALICUOTA_REQUERIDA"
  | "ALICUOTA_NO_DISCRIMINADA"
  | "TRIBUTO_INVALIDO"
  | "TOTAL_INVALIDO"
  | "CONDICION_DE_IVA_NO_DISPONIBLE"
  | "FUERA_DE_RANGO"
  | ErrorDeIvaImpreso;

type R<T> = Resultado<T, ErrorDeComprobante>;

/** La tolerancia entre el total calculado y el de la factura: un centavo (0,01, la de ARCA, códigos 10029 y 10048 del WSFE). */
export const TOLERANCIA_DEL_TOTAL_EN_CENTAVOS = 1n;

export function totalCoincide(calculado: bigint, segunFactura: bigint): boolean {
  // Stryker disable next-line EqualityOperator: con diferencia cero el orden de la resta no cambia el resultado
  const diferencia = calculado > segunFactura ? calculado - segunFactura : segunFactura - calculado;
  return diferencia <= TOLERANCIA_DEL_TOTAL_EN_CENTAVOS;
}

/** El 100 % en las unidades mínimas de un porcentaje (la escala sale de la primitiva). */
export const CIEN_POR_CIENTO = porcentajeDesdeTexto("100").unidades;

/** El porcentaje de una alícuota en las unidades mínimas (centésimas de punto); `EXENTO` y `NO_GRAVADO` no llevan IVA (cero). Una sola lectura para el IVA de la línea y para el IVA que entra al costo. */
export function porcentajeDeAlicuota(alicuota: AlicuotaDeCompra): bigint {
  return alicuota === "EXENTO" || alicuota === "NO_GRAVADO"
    ? 0n
    : porcentajeDesdeTexto(alicuota).unidades;
}

/** El IVA de una línea: `neto × porcentaje`, redondeado una vez (PC-5). `neto` en centavos; el porcentaje en centésimas de punto (`porcentajeDesdeTexto`). */
export function ivaDeLinea(neto: bigint, alicuota: AlicuotaDeCompra): bigint {
  return dividirRedondeando(
    neto * porcentajeDeAlicuota(alicuota),
    CIEN_POR_CIENTO,
    POLITICA_VIGENTE,
  );
}

/** El neto de una línea en centavos: `precio × cantidad`, redondeado una vez. */
export function netoDeLinea(precio: bigint, cantidad: bigint): bigint {
  return dividirRedondeando(
    precio * cantidad * UNO_DE_IMPORTE,
    UNO_DE_PRECIO * UNO_DE_CANTIDAD,
    POLITICA_VIGENTE,
  );
}

function leerTributo(entrada: EntradaDeTributo): TributoValido | null {
  const tipo = entrada.tipo;
  if (!(TIPOS_DE_TRIBUTO as readonly string[]).includes(tipo)) return null;
  const importe = leerImporte(entrada.importe);
  if (importe === null || importe < 0n) return null;
  let descripcion: string | null = null;
  const texto = entrada.descripcion ?? null;
  if (texto !== null && texto.trim() !== "") {
    const valida = textoDeUnaLineaDesdeTexto(texto, {
      maximo: LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_TRIBUTO,
      exigirUnaLetra: true,
    });
    if (!valida.ok) return null;
    descripcion = valida.valor;
  }
  if (tipo === "OTRO_TRIBUTO" && descripcion === null) return null;
  const base = entrada.baseImponible ?? null;
  if (base !== null) {
    const unidades = leerImporte(base);
    if (unidades === null || unidades < 0n) return null;
  }
  const alicuota = entrada.alicuota ?? null;
  if (alicuota !== null) {
    const unidades = leerImporte(alicuota);
    if (unidades === null || unidades < 0n || unidades > 100n * UNO_DE_IMPORTE) return null;
  }
  return {
    tipo: tipo as TipoDeTributo,
    descripcion,
    baseImponible: base,
    alicuota,
    importe: textoDeImporte(importe),
  };
}

/**
 * Las cuentas del comprobante. El primer error, en el orden: tipo, líneas, cada línea (cantidad, precio, alícuota), tributos y total según la factura.
 * Los dos totales (el calculado y el que dice el papel) se devuelven siempre y su diferencia NO frena la carga (`compras.md D-64`): `totalCoincide` solo informa.
 */
export function calcularComprobante(entrada: EntradaDeComprobante): R<ComprobanteCalculado> {
  if (!esTipoDeComprobanteDeProveedor(entrada.tipo)) return err("TIPO_DE_COMPROBANTE_INVALIDO");
  const tipo = entrada.tipo;
  if (entrada.lineas.length === 0) return err("LINEAS_REQUERIDAS");
  const discrimina = discriminaIva(tipo);
  if (discrimina && entrada.condicionDeLaEmpresa === null) {
    return err("CONDICION_DE_IVA_NO_DISPONIBLE");
  }

  const lineas: LineaCalculada[] = [];
  // La clave `null` (B y C) no sale: el resultado recorre solo las ocho alícuotas.
  const porAlicuota = new Map<AlicuotaDeCompra | null, { neto: bigint; iva: bigint }>();
  let netoGravado = 0n;
  let noGravado = 0n;
  let exento = 0n;
  let iva = 0n;
  for (const linea of entrada.lineas) {
    const cantidad = leerCantidadPositiva(linea.cantidadFacturada);
    if (cantidad === null) return err("CANTIDAD_INVALIDA");
    const precio = leerPrecioPositivo(linea.precioNeto);
    if (precio === null) return err("PRECIO_INVALIDO");
    let alicuota: AlicuotaDeCompra | null = null;
    if (discrimina) {
      if (linea.alicuota === null) return err("ALICUOTA_REQUERIDA");
      if (!esAlicuotaDeCompra(linea.alicuota)) return err("ALICUOTA_INVALIDA");
      alicuota = linea.alicuota;
    } else if (linea.alicuota !== null) {
      return err("ALICUOTA_NO_DISCRIMINADA");
    }
    const neto = netoDeLinea(precio, cantidad);
    const ivaLinea = alicuota === null ? 0n : ivaDeLinea(neto, alicuota);
    lineas.push({
      netoDeLinea: textoDeImporte(neto),
      ivaDeLinea: textoDeImporte(ivaLinea),
      alicuota,
    });
    iva += ivaLinea;
    if (alicuota === "NO_GRAVADO") noGravado += neto;
    else if (alicuota === "EXENTO") exento += neto;
    else netoGravado += neto;
    const previo = porAlicuota.get(alicuota) ?? { neto: 0n, iva: 0n };
    porAlicuota.set(alicuota, { neto: previo.neto + neto, iva: previo.iva + ivaLinea });
  }

  const tributos: TributoValido[] = [];
  let tributosTotal = 0n;
  for (const crudo of entrada.tributos ?? []) {
    const tributo = leerTributo(crudo);
    if (tributo === null) return err("TRIBUTO_INVALIDO");
    tributos.push(tributo);
    tributosTotal += leerImporte(tributo.importe) ?? 0n;
  }

  const segun = leerImporte(entrada.totalSegunFactura);
  if (segun === null || segun < 0n) return err("TOTAL_INVALIDO");

  let motivoDeIvaImpreso: string | null = null;
  const impresos = new Map<string, Readonly<{ iva: bigint; computable: bigint }>>();
  if (entrada.ivaImpreso !== undefined && entrada.ivaImpreso !== null) {
    const presentes = new Map(
      [...porAlicuota].flatMap(([alicuota, suma]) =>
        alicuota === null || porcentajeDeAlicuota(alicuota) === 0n
          ? []
          : [[alicuota, { ...suma, tope: ivaDeLinea(suma.neto, alicuota) }] as const],
      ),
    );
    const aplicado = aplicarIvaImpreso(entrada.ivaImpreso, presentes);
    if (!aplicado.ok) return aplicado;
    motivoDeIvaImpreso = aplicado.valor.motivo;
    for (const [alicuota, importes] of aplicado.valor.porAlicuota) {
      impresos.set(alicuota, importes);
    }
  }
  // El IVA del comprobante es el del papel; el crédito computable nunca pasa del tope.
  let excedente = 0n;
  for (const [alicuota, importes] of impresos) {
    iva += importes.iva - (porAlicuota.get(alicuota as AlicuotaDeCompra)?.iva ?? 0n);
    excedente += importes.iva - importes.computable;
  }

  const total = netoGravado + noGravado + exento + iva + tributosTotal;
  if (total > MAXIMO_DE_UNIDADES_EXACTAS) return err("FUERA_DE_RANGO");
  return ok({
    tipo,
    lineas,
    importesPorAlicuota: ALICUOTAS_DE_COMPRA.flatMap((alicuota) => {
      const suma = porAlicuota.get(alicuota);
      if (suma === undefined) return [];
      const impreso = impresos.get(alicuota);
      return [
        {
          alicuota,
          neto: textoDeImporte(suma.neto),
          iva: textoDeImporte(impreso?.iva ?? suma.iva),
          ...(impreso === undefined ? {} : { ivaComputable: textoDeImporte(impreso.computable) }),
        },
      ];
    }),
    netoGravado: textoDeImporte(netoGravado),
    noGravado: textoDeImporte(noGravado),
    exento: textoDeImporte(exento),
    iva: textoDeImporte(iva),
    tributos,
    tributosTotal: textoDeImporte(tributosTotal),
    // Crédito fiscal computable (DEC-0322; notas A, dueño 05/12/2026, NV contador): el IVA discriminado (cero en B y C, que no lo discriminan) si la empresa es inscripta; cero si no. Se guarda positivo: el signo lo pone el Libro IVA.
    creditoFiscalComputable: textoDeImporte(
      entrada.condicionDeLaEmpresa === "RESPONSABLE_INSCRIPTO" ? iva - excedente : 0n,
    ),
    totalCalculado: textoDeImporte(total),
    totalSegunFactura: textoDeImporte(segun),
    totalCoincide: totalCoincide(total, segun),
    ...(motivoDeIvaImpreso === null ? {} : { motivoDeIvaImpreso }),
  });
}
