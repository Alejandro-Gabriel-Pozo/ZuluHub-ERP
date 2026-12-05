import { importeDesdeTexto } from "../../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../../src/primitivas/dinero/moneda";
import { formatearFecha, formatearImporte } from "../../../patrones/formato-fiscal";
import { direccionDeLasRetencionesIncompletas } from "../rutas-de-compras";
import { nombreDelTipoDeRetencion } from "./modelo-de-pagos";
import type { TextosDeCuenta } from "./textos-de-cuenta";

/**
 * El modelo de vista del listado «Retenciones con datos incompletos» (Compras CP-2c-2). Puro: sin React ni servidor. Lo que llega es lo que entrega la consulta (importes como texto decimal, fechas civiles `AAAA-MM-DD`,
 * `null` es «falta»); acá solo se arma lo que se dibuja: cada dato del certificado con su valor o «Falta», el importe y la fecha con formato y la dirección de la página siguiente (que conserva el período). No decide permisos ni
 * alcance: el servidor ya lo hizo al leer. Previene: un dato que falta que se vea como vacío en vez de «Falta».
 */

export type RetencionIncompletaParaLaPantalla = Readonly<{
  retencionId: string;
  fechaDePago: string;
  proveedorNombre: string | null;
  proveedorCuit: string | null;
  tipo: string;
  descripcion: string | null;
  importe: string;
  versionDeLosDatos: number;
  datos: Readonly<{
    numeroDeCertificado: string | null;
    fechaDelCertificado: string | null;
    regimenOCodigo: string | null;
    base: string | null;
    alicuota: string | null;
    referencia: string | null;
  }>;
}>;

export type PaginaDeIncompletasParaLaPantalla = Readonly<{
  periodo: Readonly<{ desde: string; hasta: string }>;
  resumen: Readonly<{ incompletas: number; sumaIncompleta: string }>;
  filas: readonly RetencionIncompletaParaLaPantalla[];
  siguiente: string | null;
}>;

export type CeldaDelCertificado = Readonly<{ texto: string; falta: boolean }>;

type FilaDeIncompletaArmada = Readonly<{
  retencionId: string;
  fecha: string;
  proveedor: string;
  tipo: string;
  importe: string;
  numero: CeldaDelCertificado;
  fechaDelCertificado: CeldaDelCertificado;
  regimen: CeldaDelCertificado;
  base: CeldaDelCertificado;
  alicuota: CeldaDelCertificado;
}>;

const celda = (valor: string | null, formato: (v: string) => string): CeldaDelCertificado =>
  valor === null || valor.trim() === ""
    ? { texto: "", falta: true }
    : { texto: formato(valor), falta: false };

/** La alícuota viaja como texto decimal de 2 decimales (`"3.00"`): se dice con coma, sin ceros de relleno. */
const alicuotaConComa = (v: string): string => v.replace(/\.?0+$/, "").replace(".", ",") || "0";

export function armarLasIncompletas(pagina: PaginaDeIncompletasParaLaPantalla, t: TextosDeCuenta) {
  const filas: readonly FilaDeIncompletaArmada[] = pagina.filas.map((f) => ({
    retencionId: f.retencionId,
    fecha: formatearFecha(f.fechaDePago),
    proveedor: f.proveedorNombre ?? "—",
    tipo: nombreDelTipoDeRetencion(f.tipo, f.descripcion, t),
    importe: formatearImporte(f.importe),
    numero: celda(f.datos.numeroDeCertificado, (v) => v),
    fechaDelCertificado: celda(f.datos.fechaDelCertificado, formatearFecha),
    regimen: celda(f.datos.regimenOCodigo, (v) => v),
    base: celda(f.datos.base, formatearImporte),
    alicuota: celda(f.datos.alicuota, alicuotaConComa),
  }));
  return {
    incompletas: String(pagina.resumen.incompletas),
    periodo: pagina.periodo,
    filas,
    siguiente:
      pagina.siguiente === null
        ? null
        : {
            texto: t.paginaSiguiente,
            href: direccionDeLasRetencionesIncompletas(pagina.periodo, pagina.siguiente),
          },
  };
}

/** Un importe o una alícuota (texto decimal, hasta 2 decimales) como centésimas para comparar sin mirar el formato (`"3.00"` y `"3"` son lo mismo), con las primitivas de dinero; vacío o inválido es `null`. */
function centesimasDe(texto: string): bigint | null {
  try {
    return texto.trim() === "" ? null : importeDesdeTexto(ARS, texto.trim()).unidades;
  } catch {
    return null;
  }
}

const mismoNumero = (a: string, b: string): boolean => {
  const x = centesimasDe(a);
  const y = centesimasDe(b);
  return x !== null && y !== null ? x === y : a.trim() === b.trim();
};

export type DatosParaCompletar = Readonly<{
  numero: string;
  fecha: string;
  regimen: string;
  base: string;
  alicuota: string;
}>;

/** Los datos del certificado vigentes como texto de campo (`null` es vacío), para precargar la hoja de «Completar datos». */
export const datosParaCompletar = (d: RetencionIncompletaParaLaPantalla["datos"]) => ({
  numero: d.numeroDeCertificado ?? "",
  fecha: d.fechaDelCertificado ?? "",
  regimen: d.regimenOCodigo ?? "",
  base: d.base ?? "",
  alicuota: d.alicuota ?? "",
  referencia: d.referencia ?? "",
});

/**
 * Lo escrito PISA un dato que ya estaba informado: un dato informado antes que ahora es distinto (no vacío). Con eso el motivo es obligatorio (el servidor lo vuelve a exigir). Completar uno que faltaba no lo pide; dejar
 * vacío un dato informado no lo borra (no se manda), así que no cuenta.
 */
export function pisaUnDatoInformado(
  actual: DatosParaCompletar,
  escrito: DatosParaCompletar,
): boolean {
  const pisa = (antes: string, ahora: string, igual: (a: string, b: string) => boolean) =>
    antes.trim() !== "" && ahora.trim() !== "" && !igual(antes, ahora);
  const texto = (a: string, b: string) => a.trim() === b.trim();
  return (
    pisa(actual.numero, escrito.numero, texto) ||
    pisa(actual.fecha, escrito.fecha, texto) ||
    pisa(actual.regimen, escrito.regimen, texto) ||
    pisa(actual.base, escrito.base, mismoNumero) ||
    pisa(actual.alicuota, escrito.alicuota, mismoNumero)
  );
}
