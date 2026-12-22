import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  sumar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  multiplicarPorPersonas,
  variarPorcentaje,
  type PasoDeRedondeo,
} from "../../../primitivas/dinero/variacion-de-tarifa";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { diaDeLaSemana } from "../../../primitivas/tiempo/dias";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { nochesDe, nochesEntre } from "../../../primitivas/tiempo/noches";

/**
 * Cotizar una estadía con una tarifa (T2 de Reservas, PR-R8): el precio de cada noche y de cada producto, sin escribir nada. Es la «foto» que la reserva copia al guardar (tramo T3).
 * Puro: recibe lo VIGENTE de la tarifa ya leído (un valor y una regla por combinación; los retirados no llegan) y los feriados de la sucursal. Nunca inventa un precio (D-13): si a una noche le
 * falta algo, devuelve `SIN_VALOR` con TODAS las noches que fallan y por qué.
 *
 * Reglas (DEC-RES-051 a 053 y 067):
 *  - La noche cae en UN período (la base no deja que se pisen). Sin período: `SIN_PERIODO`.
 *  - CONCEPTOS: la tarifa dice qué productos cobra, si cada uno es BASE (obligatorio) o ADICIONAL, cómo se cobra y si va incluido. Lo cargado de un producto que no es concepto no se mira. Sin
 *    ningún BASE del lado de la habitación: `SIN_CONCEPTO_BASE`.
 *  - Cómo se cobra: `POR_ARMADO` (el precio del tipo armado así; sin armado en el pedido, `SIN_ARMADO`), `POR_CANTIDAD_DE_ADULTOS` (un total para esa cantidad exacta), `POR_PERSONA_ADULTA`
 *    (precio × adultos) y `POR_MENOR` (precio × menores). Un precio 0 es «sin cargo», no es falta de precio.
 *  - Un BASE sin ningún precio para ese tipo: `SIN_VALOR_PARA_EL_TIPO`. Un concepto con precios para ese tipo pero no para esta cantidad o armado: `SIN_VALOR_PARA_LA_OCUPACION`. Un ADICIONAL
 *    sin ningún precio para ese tipo en ese período no aplica. Nunca se cotiza una parte: si falta algo, la noche entera queda sin tarifa.
 *  - Con menores: hace falta un BASE `POR_MENOR` y que todos tengan precio; si no, `SIN_VALOR_PARA_MENORES`.
 *  - INCLUIDO: la noche lo trae; sale con importe 0 y clave `INCLUIDO` (o `MENOR_INCLUIDO`), sin valor ni regla.
 *  - Regla: feriado > día de la semana > base; dentro del mismo nivel gana la más específica (tipo, después ocupación, después cantidad de adultos). PORCENTAJE varía la base y redondea
 *    al paso de la tarifa (la mitad sube); SUMA_FIJA y REEMPLAZO son exactos. Una noche que da negativa: `REGLA_NEGATIVA`, nunca un cero silencioso.
 *  - Las fechas son civiles (texto `AAAA-MM-DD`): el resultado no depende de la zona horaria de la máquina.
 */

/** Noches de un período y de una cotización: las mismas que admite una estadía (0173) y que la base copia en `periodo_noches_ck` (0191). */
export const MAXIMO_DE_NOCHES = 366;

export type ClaveDeOcupacion = "ADULTOS" | "ADULTO" | "ARMADO" | "MENOR";
export type RolDeConcepto = "BASE" | "ADICIONAL";
export type CobroDeConcepto =
  "POR_ARMADO" | "POR_CANTIDAD_DE_ADULTOS" | "POR_PERSONA_ADULTA" | "POR_MENOR";
/** Lo que marca un renglón de un concepto incluido (sin valor): del lado de la habitación o de los menores. */
export type ClaveDeRenglon = ClaveDeOcupacion | "INCLUIDO" | "MENOR_INCLUIDO";
/** La forma de cobro a la que corresponde cada clave de un precio (la base la copia en los disparadores de 0215). */
export const COBRO_DE_LA_CLAVE: Readonly<Record<ClaveDeOcupacion, CobroDeConcepto>> = {
  ARMADO: "POR_ARMADO",
  ADULTOS: "POR_CANTIDAD_DE_ADULTOS",
  ADULTO: "POR_PERSONA_ADULTA",
  MENOR: "POR_MENOR",
};
export type TipoDeRegla = "PORCENTAJE" | "SUMA_FIJA" | "REEMPLAZO";
export type Cuando = "DIA_DE_SEMANA" | "FERIADO";
/** De dónde salió el precio de un renglón: el valor base o la regla aplicada. Se copia a la reserva (dato para el revenue management, decisión del 19/11). */
export type OrigenDelPrecio = "BASE" | Cuando;

export type PeriodoVigente = Readonly<{ id: string; desde: string; hasta: string }>;

export type ValorVigente = Readonly<{
  id: string;
  periodoId: string;
  categoriaId: string;
  productoId: string;
  clave: ClaveDeOcupacion;
  /** `null` en la clave `MENOR`. */
  adultos: number | null;
  /** Solo en la clave `ARMADO`. */
  armadoId: string | null;
  /** Texto decimal con dos decimales (el importe de la base). */
  importe: string;
}>;

export type ReglaVigente = Readonly<{
  id: string;
  periodoId: string;
  cuando: Cuando;
  /** 1 = lunes … 7 = domingo; `null` en un feriado. */
  diaDeSemana: number | null;
  productoId: string;
  categoriaId: string | null;
  clave: ClaveDeOcupacion | null;
  adultos: number | null;
  /** `null` = cualquier armado. */
  armadoId: string | null;
  tipo: TipoDeRegla;
  /** Texto decimal: puntos de porcentaje, pesos a sumar o el precio de reemplazo. */
  valor: string;
}>;

export type ConceptoVigente = Readonly<{
  productoId: string;
  rol: RolDeConcepto;
  cobro: CobroDeConcepto;
  /** La noche lo trae: figura y no suma. */
  incluido: boolean;
}>;

export type TarifaParaCotizar = Readonly<{
  id: string;
  pausada: boolean;
  redondeo: PasoDeRedondeo;
  periodos: readonly PeriodoVigente[];
  conceptos: readonly ConceptoVigente[];
  valores: readonly ValorVigente[];
  reglas: readonly ReglaVigente[];
}>;

export type PedidoDeCotizacion = Readonly<{
  categoriaId: string;
  /** La primera noche (`AAAA-MM-DD`). */
  entrada: string;
  /** El día de salida: su noche NO se cobra. */
  salida: string;
  adultos: number;
  menores: number;
  /** Cómo se prepara la habitación; `null` = sin especificar. */
  armadoId: string | null;
  /** Las fechas de los feriados vigentes de la sucursal. */
  feriados: readonly string[];
}>;

export type RenglonCotizado = Readonly<{
  noche: FechaCivil;
  productoId: string;
  clave: ClaveDeRenglon;
  /** 1 en lo que es un total (armado o cantidad de adultos); los adultos o los menores en lo que es por persona. */
  cantidad: number;
  /** Precio de una unidad (texto decimal). */
  importeUnitario: string;
  /** `importeUnitario × cantidad` (texto decimal). */
  importe: string;
  periodoId: string;
  /** `null` en lo incluido. */
  valorId: string | null;
  reglaId: string | null;
  origen: OrigenDelPrecio;
}>;

export type MotivoSinValor =
  | "SIN_PERIODO"
  | "SIN_VALOR_PARA_EL_TIPO"
  | "SIN_VALOR_PARA_LA_OCUPACION"
  | "SIN_VALOR_PARA_MENORES"
  | "SIN_CONCEPTO_BASE"
  | "SIN_ARMADO"
  | "REGLA_NEGATIVA";

export type NocheSinValor = Readonly<{ noche: FechaCivil; motivo: MotivoSinValor }>;

export type ErrorDeCotizar =
  | Readonly<{ codigo: "TARIFA_PAUSADA" }>
  | Readonly<{ codigo: "RANGO_DE_NOCHES_INVALIDO" }>
  | Readonly<{ codigo: "PERSONAS_INVALIDAS" }>
  | Readonly<{ codigo: "SIN_VALOR"; noches: readonly NocheSinValor[] }>;

export type Cotizacion = Readonly<{ renglones: readonly RenglonCotizado[]; total: string }>;

/** Personas de una habitación (las mismas cotas de la estadía, 0173): adultos de 1 a 99 y menores de 0 a 99. */
function personasValidas(adultos: number, menores: number): boolean {
  return (
    Number.isSafeInteger(adultos) &&
    Number.isSafeInteger(menores) &&
    adultos >= 1 &&
    adultos <= 99 &&
    menores >= 0 &&
    menores <= 99
  );
}

/** ¿La regla alcanza a ese valor? Una dimensión nula de la regla es «todos». */
function alcanza(regla: ReglaVigente, valor: ValorVigente): boolean {
  return (
    regla.periodoId === valor.periodoId &&
    regla.productoId === valor.productoId &&
    (regla.categoriaId === null || regla.categoriaId === valor.categoriaId) &&
    (regla.clave === null || regla.clave === valor.clave) &&
    (regla.adultos === null || regla.adultos === valor.adultos) &&
    (regla.armadoId === null || regla.armadoId === valor.armadoId)
  );
}

/** Cuánto más específica es una regla: el tipo pesa más que la ocupación y la ocupación más que la cantidad o el armado, que nunca van juntos (orden lexicográfico, sin empates entre reglas distintas). */
function especificidad(regla: ReglaVigente): number {
  return (
    (regla.categoriaId === null ? 0 : 4) +
    (regla.clave === null ? 0 : 2) +
    (regla.adultos === null && regla.armadoId === null ? 0 : 1)
  );
}

/** La regla que manda en esa noche para ese valor: feriado > día de la semana; dentro del nivel, la más específica. `null` = vale la base. */
function reglaQueManda(
  reglas: readonly ReglaVigente[],
  valor: ValorVigente,
  noche: FechaCivil,
  esFeriado: boolean,
): ReglaVigente | null {
  const dia = diaDeLaSemana(noche);
  const candidatas = reglas.filter((r) => alcanza(r, valor));
  const delNivel = (cuando: Cuando, aplica: (r: ReglaVigente) => boolean) =>
    candidatas
      .filter((r) => r.cuando === cuando && aplica(r))
      .reduce<ReglaVigente | null>(
        // Stryker disable next-line EqualityOperator: dos reglas que alcanzan al mismo valor con la misma especificidad tienen las mismas dimensiones y son la misma combinación, de la que rige una sola (`regla_vigencia_uk`): `>` y `>=` no se distinguen.
        (mejor, r) => (mejor === null || especificidad(r) > especificidad(mejor) ? r : mejor),
        null,
      );
  const deFeriado = esFeriado ? delNivel("FERIADO", () => true) : null;
  return deFeriado ?? delNivel("DIA_DE_SEMANA", (r) => r.diaDeSemana === dia);
}

/** El precio de una unidad con la regla aplicada, o `null` si da negativo. */
function precioConRegla(
  base: Importe,
  regla: ReglaVigente | null,
  paso: PasoDeRedondeo,
): Importe | null {
  if (regla === null) return base;
  if (regla.tipo === "REEMPLAZO") return importeDesdeTexto(ARS, regla.valor);
  if (regla.tipo === "SUMA_FIJA") {
    const suma = sumar(base, importeDesdeTexto(ARS, regla.valor));
    return suma.unidades < 0n ? null : suma;
  }
  const variado = variarPorcentaje(base, regla.valor, paso);
  // La base valida la regla (`regla_tipo_ck`); una que no pasa la primitiva es un estado imposible y no se cotiza con ella.
  if (!variado.ok) throw new Error(`regla ${regla.id}: variación fuera de la lista admitida`);
  return variado.valor;
}

type ResultadoDeLaNoche =
  | Readonly<{ ok: true; renglones: readonly RenglonCotizado[] }>
  | Readonly<{ ok: false; motivo: MotivoSinValor }>;

function renglonDe(
  noche: FechaCivil,
  valor: ValorVigente,
  cantidad: number,
  tarifa: TarifaParaCotizar,
  esFeriado: boolean,
): RenglonCotizado | null {
  const regla = reglaQueManda(tarifa.reglas, valor, noche, esFeriado);
  const unitario = precioConRegla(importeDesdeTexto(ARS, valor.importe), regla, tarifa.redondeo);
  if (unitario === null) return null;
  const total = multiplicarPorPersonas(unitario, cantidad);
  // `cantidad` ya pasó `personasValidas`: un error acá es un estado imposible y no se cotiza con él.
  // Stryker disable next-line all: inalcanzable (1 o los menores ya validados).
  if (!total.ok) throw new Error("cantidad de personas fuera de rango");
  return {
    noche,
    productoId: valor.productoId,
    clave: valor.clave,
    cantidad,
    importeUnitario: importeATexto(unitario),
    importe: importeATexto(total.valor),
    periodoId: valor.periodoId,
    valorId: valor.id,
    reglaId: regla === null ? null : regla.id,
    origen: regla === null ? "BASE" : regla.cuando,
  };
}

/** El renglón de un concepto incluido: figura, no suma. */
function renglonIncluido(
  noche: FechaCivil,
  concepto: ConceptoVigente,
  pedido: PedidoDeCotizacion,
  periodoId: string,
): RenglonCotizado {
  const deMenor = concepto.cobro === "POR_MENOR";
  const porPersona = concepto.cobro === "POR_PERSONA_ADULTA" ? pedido.adultos : 1;
  const cero = importeATexto(importeCero(ARS));
  return {
    noche,
    productoId: concepto.productoId,
    clave: deMenor ? "MENOR_INCLUIDO" : "INCLUIDO",
    cantidad: deMenor ? pedido.menores : porPersona,
    importeUnitario: cero,
    importe: cero,
    periodoId,
    valorId: null,
    reglaId: null,
    origen: "BASE",
  };
}

type Elegido =
  | Readonly<{ valor: ValorVigente; cantidad: number }>
  | Readonly<{ incluido: ConceptoVigente }>
  | Readonly<{ motivo: MotivoSinValor }>
  | null;

/** El precio que corresponde a UN concepto para este pedido; `null` = no aplica (un adicional sin ningún precio para el tipo). */
function elegirElValor(
  concepto: ConceptoVigente,
  delTipo: readonly ValorVigente[],
  pedido: PedidoDeCotizacion,
): Elegido {
  if (concepto.incluido) return { incluido: concepto };
  const deMenor = concepto.cobro === "POR_MENOR";
  const candidatos = delTipo.filter(
    (v) => v.productoId === concepto.productoId && COBRO_DE_LA_CLAVE[v.clave] === concepto.cobro,
  );
  if (candidatos.length === 0) {
    if (concepto.rol === "ADICIONAL") return null;
    return { motivo: deMenor ? "SIN_VALOR_PARA_MENORES" : "SIN_VALOR_PARA_EL_TIPO" };
  }
  if (concepto.cobro === "POR_ARMADO" && pedido.armadoId === null) return { motivo: "SIN_ARMADO" };
  const valor = candidatos.find(
    (v) =>
      (v.clave !== "ADULTOS" || v.adultos === pedido.adultos) &&
      (v.clave !== "ARMADO" || v.armadoId === pedido.armadoId),
  );
  if (valor === undefined) return { motivo: "SIN_VALOR_PARA_LA_OCUPACION" };
  const porPersona = concepto.cobro === "POR_PERSONA_ADULTA" ? pedido.adultos : 1;
  return { valor, cantidad: deMenor ? pedido.menores : porPersona };
}

function cotizarNoche(
  noche: FechaCivil,
  tarifa: TarifaParaCotizar,
  pedido: PedidoDeCotizacion,
  feriados: ReadonlySet<string>,
): ResultadoDeLaNoche {
  const periodo = tarifa.periodos.find((p) => p.desde <= noche && noche < p.hasta);
  if (periodo === undefined) return { ok: false, motivo: "SIN_PERIODO" };
  const delTipo = tarifa.valores.filter(
    (v) => v.periodoId === periodo.id && v.categoriaId === pedido.categoriaId,
  );
  const porProducto = [...tarifa.conceptos].sort((a, b) =>
    a.productoId.localeCompare(b.productoId),
  );
  const deLaHabitacion = porProducto.filter((c) => c.cobro !== "POR_MENOR");
  if (!deLaHabitacion.some((c) => c.rol === "BASE")) {
    return { ok: false, motivo: "SIN_CONCEPTO_BASE" };
  }
  const deMenores = pedido.menores === 0 ? [] : porProducto.filter((c) => c.cobro === "POR_MENOR");
  if (pedido.menores > 0 && !deMenores.some((c) => c.rol === "BASE")) {
    return { ok: false, motivo: "SIN_VALOR_PARA_MENORES" };
  }
  const esFeriado = feriados.has(noche);
  const renglones: RenglonCotizado[] = [];
  for (const concepto of [...deLaHabitacion, ...deMenores]) {
    const elegido = elegirElValor(concepto, delTipo, pedido);
    if (elegido === null) continue;
    if ("motivo" in elegido) return { ok: false, motivo: elegido.motivo };
    if ("incluido" in elegido) {
      renglones.push(renglonIncluido(noche, elegido.incluido, pedido, periodo.id));
      continue;
    }
    const renglon = renglonDe(noche, elegido.valor, elegido.cantidad, tarifa, esFeriado);
    if (renglon === null) return { ok: false, motivo: "REGLA_NEGATIVA" };
    renglones.push(renglon);
  }
  return { ok: true, renglones };
}

export function cotizar(
  tarifa: TarifaParaCotizar,
  pedido: PedidoDeCotizacion,
): Resultado<Cotizacion, ErrorDeCotizar> {
  if (tarifa.pausada) return err({ codigo: "TARIFA_PAUSADA" });
  if (!personasValidas(pedido.adultos, pedido.menores)) {
    return err({ codigo: "PERSONAS_INVALIDAS" });
  }
  const entrada = fechaCivilDesdeTexto(pedido.entrada);
  const salida = fechaCivilDesdeTexto(pedido.salida);
  if (!entrada.ok || !salida.ok) return err({ codigo: "RANGO_DE_NOCHES_INVALIDO" });
  // Primero la cantidad, después las fechas: un rango enorme no arma una lista enorme.
  const cantidad = nochesEntre(entrada.valor, salida.valor);
  if (!cantidad.ok || cantidad.valor > MAXIMO_DE_NOCHES) {
    return err({ codigo: "RANGO_DE_NOCHES_INVALIDO" });
  }
  const noches = nochesDe({ entrada: entrada.valor, salida: salida.valor });
  // Stryker disable next-line all: inalcanzable, `nochesEntre` ya validó el mismo rango; la guarda es para el tipo.
  if (!noches.ok) return err({ codigo: "RANGO_DE_NOCHES_INVALIDO" });
  const feriados = new Set(pedido.feriados);
  const renglones: RenglonCotizado[] = [];
  const sinValor: NocheSinValor[] = [];
  for (const noche of noches.valor) {
    const r = cotizarNoche(noche, tarifa, pedido, feriados);
    if (r.ok) renglones.push(...r.renglones);
    else sinValor.push({ noche, motivo: r.motivo });
  }
  if (sinValor.length > 0) return err({ codigo: "SIN_VALOR", noches: sinValor });
  const total = renglones.reduce(
    (suma, r) => sumar(suma, importeDesdeTexto(ARS, r.importe)),
    importeCero(ARS),
  );
  return ok({ renglones, total: importeATexto(total) });
}
