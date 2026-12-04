import { fechaCivilHastaHoyDesdeTexto } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import { textoDeUnaLineaDesdeTexto } from "../../../primitivas/texto/texto-de-una-linea";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { leerImporte, textoDeImporte } from "./decimal";

/**
 * Las retenciones que se practican al pagar a un proveedor (Compras CP-2a; decisiones del dueño del 04/12/2026): se cargan a MANO, cancelan deuda igual que lo transferido y no mueven caja ni banco. Solo obligan el tipo y el
 * importe; el número de certificado, su fecha, el régimen o código, la base y la alícuota son opcionales y SOLO se guardan: el sistema no calcula ni valida contra ARCA (la advertencia de lo que falta es de pantalla y no bloquea).
 * Puro: sin reloj ni azar (el «hoy» entra como dato).
 *
 * Los tipos son una lista cerrada (`OTRA` exige su descripción). Los largos máximos viven UNA vez, acá; la base los copia en `0133` y `compras-persistencia.test.ts` falla si difieren.
 */
export const TIPOS_DE_RETENCION = ["GANANCIAS", "IVA", "INGRESOS_BRUTOS", "SUSS", "OTRA"] as const;
export type TipoDeRetencion = (typeof TIPOS_DE_RETENCION)[number];
export const esTipoDeRetencion = (texto: unknown): texto is TipoDeRetencion =>
  typeof texto === "string" && (TIPOS_DE_RETENCION as readonly string[]).includes(texto);

/** Cuántas retenciones admite un solo pago (el `numero` de la base va de 1 a 100; el tope práctico es mucho menor). */
export const MAXIMO_DE_RETENCIONES_POR_PAGO = 20;
export const LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_RETENCION = 60;
export const LARGO_MAXIMO_DEL_CERTIFICADO = 40;
export const LARGO_MAXIMO_DEL_REGIMEN = 60;
export const LARGO_MAXIMO_DE_LA_REFERENCIA_DE_RETENCION = 120;

/** Lo mismo que el tope de un importe del libro (999.999.999,99) y la base de `numeric(5,2)` para la alícuota (0 a 100). */
const TOPE_DEL_IMPORTE = 99_999_999_999n;
const CIEN_EN_CENTESIMAS = 10_000n;

/** Los datos del certificado, tal como se guardan: texto decimal canónico de 2 decimales o `null` si no se informó. */
export type DatosDelCertificado = Readonly<{
  numeroDeCertificado: string | null;
  fechaDelCertificado: string | null;
  regimenOCodigo: string | null;
  base: string | null;
  alicuota: string | null;
  referencia: string | null;
}>;

export type RetencionPedida = Readonly<{
  tipo: TipoDeRetencion;
  descripcion: string | null;
  /** Texto decimal canónico de 2 decimales, mayor que cero. */
  importe: string;
  datos: DatosDelCertificado;
}>;

export type ErrorDeRetencion = "RETENCION_INVALIDA" | "FECHA_INVALIDA";

const comoObjeto = (valor: unknown): Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};

const ausente = (valor: unknown): boolean => valor === undefined || valor === null;

/** Un texto opcional de una línea con su largo máximo: ausente es `null`; lo que no es un texto, vacío o fuera de la lista de permitidos, `RETENCION_INVALIDA`. */
function textoOpcional(
  valor: unknown,
  maximo: number,
  exigirUnaLetra = false,
): Resultado<string | null, "RETENCION_INVALIDA"> {
  if (ausente(valor)) return ok(null);
  if (typeof valor !== "string") return err("RETENCION_INVALIDA");
  const texto = textoDeUnaLineaDesdeTexto(valor, { maximo, exigirUnaLetra });
  return texto.ok ? ok(texto.valor) : err("RETENCION_INVALIDA");
}

/** Un decimal opcional de hasta 2 decimales entre 0 y `tope` (en centésimas): ausente es `null`. */
function decimalOpcional(
  valor: unknown,
  tope: bigint,
): Resultado<string | null, "RETENCION_INVALIDA"> {
  if (ausente(valor)) return ok(null);
  const unidades = typeof valor === "string" ? leerImporte(valor) : null;
  if (unidades === null || unidades < 0n || unidades > tope) return err("RETENCION_INVALIDA");
  return ok(textoDeImporte(unidades));
}

/**
 * Los datos del certificado de una retención (todos opcionales): lo que viene mal formado es un error, no un «falta». La fecha del certificado es civil y no futura (el «hoy» de Argentina de `ahora`). La alícuota va de 0 a 100 y
 * la base de 0 al tope del libro, con hasta 2 decimales. Lo usan el alta de la retención y completar los datos de una ya cargada (una regla, un lugar).
 */
export function leerDatosDelCertificado(
  valor: unknown,
  ahora: Date,
): Resultado<DatosDelCertificado, ErrorDeRetencion> {
  const d = comoObjeto(valor);
  const numero = textoOpcional(d["numeroDeCertificado"], LARGO_MAXIMO_DEL_CERTIFICADO);
  if (!numero.ok) return numero;
  const regimen = textoOpcional(d["regimen"], LARGO_MAXIMO_DEL_REGIMEN);
  if (!regimen.ok) return regimen;
  const referencia = textoOpcional(d["referencia"], LARGO_MAXIMO_DE_LA_REFERENCIA_DE_RETENCION);
  if (!referencia.ok) return referencia;
  const base = decimalOpcional(d["base"], TOPE_DEL_IMPORTE);
  if (!base.ok) return base;
  const alicuota = decimalOpcional(d["alicuota"], CIEN_EN_CENTESIMAS);
  if (!alicuota.ok) return alicuota;
  let fecha: string | null = null;
  if (!ausente(d["fechaDelCertificado"])) {
    const f = d["fechaDelCertificado"];
    if (typeof f !== "string" || !fechaCivilHastaHoyDesdeTexto(f, ahora).ok) {
      return err("FECHA_INVALIDA");
    }
    fecha = f;
  }
  return ok({
    numeroDeCertificado: numero.valor,
    fechaDelCertificado: fecha,
    regimenOCodigo: regimen.valor,
    base: base.valor,
    alicuota: alicuota.valor,
    referencia: referencia.valor,
  });
}

/** Una retención pedida: el tipo de la lista, el importe mayor que cero (tope del libro) y, para `OTRA`, su descripción (las demás no la llevan); más los datos opcionales del certificado. */
export function leerRetencion(
  valor: unknown,
  ahora: Date,
): Resultado<RetencionPedida, ErrorDeRetencion> {
  const r = comoObjeto(valor);
  const tipo = r["tipo"];
  if (!esTipoDeRetencion(tipo)) return err("RETENCION_INVALIDA");
  const importe = typeof r["importe"] === "string" ? leerImporte(r["importe"]) : null;
  if (importe === null || importe <= 0n || importe > TOPE_DEL_IMPORTE) {
    return err("RETENCION_INVALIDA");
  }
  const descripcion = textoOpcional(
    r["descripcion"],
    LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_RETENCION,
    true,
  );
  if (!descripcion.ok) return descripcion;
  if ((tipo === "OTRA") !== (descripcion.valor !== null)) return err("RETENCION_INVALIDA");
  const datos = leerDatosDelCertificado(r, ahora);
  if (!datos.ok) return datos;
  return ok({
    tipo,
    descripcion: descripcion.valor,
    importe: textoDeImporte(importe),
    datos: datos.valor,
  });
}

/** Las retenciones de un pago (ausente es ninguna): a lo sumo `MAXIMO_DE_RETENCIONES_POR_PAGO`, cada una válida. El orden es el que mandó quien paga: de él sale el número de cada retención. */
export function leerRetenciones(
  valor: unknown,
  ahora: Date,
): Resultado<readonly RetencionPedida[], ErrorDeRetencion> {
  if (ausente(valor)) return ok([]);
  if (!Array.isArray(valor) || valor.length > MAXIMO_DE_RETENCIONES_POR_PAGO) {
    return err("RETENCION_INVALIDA");
  }
  const leidas: RetencionPedida[] = [];
  for (const cruda of valor as readonly unknown[]) {
    const r = leerRetencion(cruda, ahora);
    if (!r.ok) return r;
    leidas.push(r.valor);
  }
  return ok(leidas);
}

/** Los campos de una retención para la huella de su pedido (todos, en un orden fijo): el mismo pedido da la misma huella. */
export const camposDeHuellaDeRetencion = (r: RetencionPedida): readonly (string | null)[] => [
  r.tipo,
  r.descripcion,
  r.importe,
  r.datos.numeroDeCertificado,
  r.datos.fechaDelCertificado,
  r.datos.regimenOCodigo,
  r.datos.base,
  r.datos.alicuota,
  r.datos.referencia,
];
