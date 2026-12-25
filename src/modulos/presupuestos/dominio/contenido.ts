import { cantidadATexto, cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { porcentajeATexto, porcentajeDesdeTexto } from "../../../primitivas/cantidad/porcentaje";
import { importeATexto } from "../../../primitivas/dinero/importe";
import {
  precioUnitarioATexto,
  precioUnitarioDesdeTexto,
} from "../../../primitivas/dinero/precio-unitario";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  descripcionDeSeccionDesdeTexto,
  tituloDePresupuestoDesdeTexto,
} from "../../../primitivas/texto/textos-de-presupuesto";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import {
  esCodigoDeAlicuota,
  LIMITES_DE_COMPROBANTE,
  MODOS_DE_PRECIO,
  type CodigoDeAlicuota,
  type ModoDePrecio,
  type RenglonAFacturar,
} from "../../fiscal/publico";
import { cotizar } from "./totales";

/**
 * El contenido que se pide guardar en un presupuesto, llevado a UNA forma canónica: textos recortados, números en su forma exacta y el importe de cada renglón calculado con la cuenta de la
 * factura. La forma canónica sirve para dos cosas: escribir en la base y comparar dos pedidos (la huella). Lo mismo pedido dos veces da la misma forma. Puro: sin base, reloj ni azar.
 * P2 solo admite renglones LIBRES: los de carta y tarifa entran en sus tramos con su propio origen (la entrada no tiene dónde pedirlos).
 */
export const LIMITE_DE_SECCIONES = 50;

export type EntradaDeRenglon = Readonly<{
  fecha: string | null;
  descripcion: string;
  cantidad: string;
  precioUnitario: string;
  descuento: string | null;
  alicuota: string | null;
  unidad: string | null;
  codigo: string | null;
}>;

export type EntradaDeSeccion = Readonly<{
  titulo: string;
  descripcion: string | null;
  renglones: readonly EntradaDeRenglon[];
}>;

export type EntradaDeContenido = Readonly<{
  parteId: string;
  modoDePrecio: string;
  validezHasta: string;
  titulo: string;
  subtitulo: string | null;
  destinatario: string | null;
  servicioDesde: string | null;
  servicioHasta: string | null;
  secciones: readonly EntradaDeSeccion[];
}>;

export type Renglon = Readonly<{
  seccion: number;
  fecha: FechaCivil | null;
  descripcion: string;
  cantidad: string;
  precioUnitario: string;
  descuento: string | null;
  alicuota: CodigoDeAlicuota | null;
  unidad: string | null;
  codigo: string | null;
  importe: string;
}>;

export type Seccion = Readonly<{ titulo: string; descripcion: string | null }>;

export type Contenido = Readonly<{
  parteId: string;
  modoDePrecio: ModoDePrecio;
  validezHasta: FechaCivil;
  titulo: string;
  subtitulo: string | null;
  destinatario: string | null;
  servicioDesde: FechaCivil | null;
  servicioHasta: FechaCivil | null;
  total: string;
  secciones: readonly Seccion[];
  /** En el orden en que se imprimen; `seccion` es la posición (desde 1) de la suya. */
  renglones: readonly Renglon[];
}>;

export type ErrorDeContenido =
  | "TEXTO_INVALIDO"
  | "FECHA_INVALIDA"
  | "PERIODO_INVALIDO"
  | "MODO_DE_PRECIO_INVALIDO"
  | "SECCIONES_INVALIDAS"
  | "RENGLON_INVALIDO"
  | "ALICUOTAS_INCOMPLETAS"
  | "TOTAL_FUERA_DE_RANGO";

type R<T> = Resultado<T, ErrorDeContenido>;

function texto(crudo: string, leer: typeof tituloDePresupuestoDesdeTexto): R<string> {
  const leido = leer(crudo);
  return leido.ok ? leido : err("TEXTO_INVALIDO");
}

/** Un texto optativo: `null` o vacío es «no hay». */
function textoOptativo(
  crudo: string | null,
  leer: typeof tituloDePresupuestoDesdeTexto,
): R<string | null> {
  return crudo === null || crudo.trim() === "" ? ok(null) : texto(crudo, leer);
}

function fecha(crudo: string): R<FechaCivil> {
  const leida = fechaCivilDesdeTexto(crudo);
  return leida.ok ? leida : err("FECHA_INVALIDA");
}

const fechaOptativa = (crudo: string | null): R<FechaCivil | null> =>
  crudo === null ? ok(null) : fecha(crudo);

type RenglonLeido = RenglonAFacturar & Readonly<{ seccion: number; fecha: FechaCivil | null }>;

/** Los números entran como texto decimal (ADR-006); las primitivas lanzan ante una forma o un rango inválidos. */
function renglonLeido(r: EntradaDeRenglon, seccion: number): R<RenglonLeido> {
  const dia = fechaOptativa(r.fecha);
  if (!dia.ok) return dia;
  const descripcion = texto(r.descripcion, tituloDePresupuestoDesdeTexto);
  if (!descripcion.ok) return err("RENGLON_INVALIDO");
  // Todo renglón de P2 es libre y lleva su alícuota, factura como factura la empresa (dueño, DEC-VEN-124).
  if (r.alicuota === null) return err("ALICUOTAS_INCOMPLETAS");
  if (!esCodigoDeAlicuota(r.alicuota)) return err("RENGLON_INVALIDO");
  try {
    return ok({
      seccion,
      fecha: dia.valor,
      descripcion: descripcion.valor,
      cantidad: cantidadDesdeTexto(r.cantidad),
      precioUnitario: precioUnitarioDesdeTexto(r.precioUnitario),
      descuento: r.descuento === null ? null : porcentajeDesdeTexto(r.descuento),
      alicuota: r.alicuota,
      unidad: r.unidad,
      codigo: r.codigo,
    });
  } catch {
    return err("RENGLON_INVALIDO");
  }
}

export function contenidoDesdeEntrada(entrada: EntradaDeContenido): R<Contenido> {
  const modo = MODOS_DE_PRECIO.find((m) => m === entrada.modoDePrecio);
  if (modo === undefined) return err("MODO_DE_PRECIO_INVALIDO");
  const validezHasta = fecha(entrada.validezHasta);
  if (!validezHasta.ok) return validezHasta;
  const desde = fechaOptativa(entrada.servicioDesde);
  if (!desde.ok) return desde;
  const hasta = fechaOptativa(entrada.servicioHasta);
  if (!hasta.ok) return hasta;
  if ((desde.valor === null) !== (hasta.valor === null)) return err("PERIODO_INVALIDO");
  if (desde.valor !== null && hasta.valor !== null && desde.valor > hasta.valor) {
    return err("PERIODO_INVALIDO");
  }
  const titulo = texto(entrada.titulo, tituloDePresupuestoDesdeTexto);
  if (!titulo.ok) return titulo;
  const subtitulo = textoOptativo(entrada.subtitulo, tituloDePresupuestoDesdeTexto);
  if (!subtitulo.ok) return subtitulo;
  const destinatario = textoOptativo(entrada.destinatario, tituloDePresupuestoDesdeTexto);
  if (!destinatario.ok) return destinatario;

  if (entrada.secciones.length === 0 || entrada.secciones.length > LIMITE_DE_SECCIONES) {
    return err("SECCIONES_INVALIDAS");
  }
  const cuantos = entrada.secciones.reduce((n, s) => n + s.renglones.length, 0);
  if (cuantos > LIMITES_DE_COMPROBANTE.renglones) return err("RENGLON_INVALIDO");

  const secciones: Seccion[] = [];
  const leidos: RenglonLeido[] = [];
  for (const [indice, s] of entrada.secciones.entries()) {
    const tituloDeSeccion = texto(s.titulo, tituloDePresupuestoDesdeTexto);
    if (!tituloDeSeccion.ok) return tituloDeSeccion;
    const descripcion = textoOptativo(s.descripcion, descripcionDeSeccionDesdeTexto);
    if (!descripcion.ok) return descripcion;
    if (s.renglones.length === 0) return err("SECCIONES_INVALIDAS");
    secciones.push({ titulo: tituloDeSeccion.valor, descripcion: descripcion.valor });
    for (const r of s.renglones) {
      const leido = renglonLeido(r, indice + 1);
      if (!leido.ok) return leido;
      leidos.push(leido.valor);
    }
  }

  const cotizacion = cotizar(leidos, modo);
  if (!cotizacion.ok) {
    // Con alícuota en todos los renglones no hay errores de letra C ni de alícuota faltante.
    switch (cotizacion.error.codigo) {
      // Un total en cero o desmesurado: la base exige un total mayor que cero.
      case "TOTAL_FUERA_DE_RANGO":
        return err("TOTAL_FUERA_DE_RANGO");
      default:
        return err("RENGLON_INVALIDO");
    }
  }

  return ok({
    parteId: entrada.parteId,
    modoDePrecio: modo,
    validezHasta: validezHasta.valor,
    titulo: titulo.valor,
    subtitulo: subtitulo.valor,
    destinatario: destinatario.valor,
    servicioDesde: desde.valor,
    servicioHasta: hasta.valor,
    total: importeATexto(cotizacion.valor.total),
    secciones,
    renglones: cotizacion.valor.renglones.map((r) => ({
      seccion: r.seccion,
      fecha: r.fecha,
      descripcion: r.descripcion,
      cantidad: cantidadATexto(r.cantidad),
      precioUnitario: precioUnitarioATexto(r.precioUnitario),
      descuento: r.descuento === null ? null : porcentajeATexto(r.descuento),
      alicuota: r.alicuota,
      unidad: r.unidad,
      codigo: r.codigo,
      importe: importeATexto(r.importe),
    })),
  });
}
