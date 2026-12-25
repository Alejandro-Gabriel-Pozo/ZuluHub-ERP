import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearCantidad, formatearImporte } from "../../patrones/formato-fiscal";
import type { CasillaDeLaFicha } from "./modelo-de-precios-de-tarifa";

/** El modelo de las reglas por día y feriado de una temporada (maqueta aprobada, DEC-RES-077). Puro. Chequeo: `test/web/modelo-de-reglas.test.ts`. */
export type ReglaDeLaFicha = Readonly<{
  id: string;
  cuando: string;
  diaDeSemana: number | null;
  productoId: string;
  categoriaId: string | null;
  tipoDeHabitacion: string | null;
  clave: string | null;
  adultos: number | null;
  armadoId: string | null;
  armado: string | null;
  tipo: string;
  valor: string;
}>;

/** Lo que identifica a una regla: se manda igual para quitarla. */
export type CombinacionDeRegla = Pick<
  ReglaDeLaFicha,
  "cuando" | "diaDeSemana" | "productoId" | "categoriaId" | "clave" | "adultos" | "armadoId"
>;

type OpcionDeRegla = Readonly<{ valor: string; etiqueta: string }>;

/** Un concepto al que se le puede poner una regla, con sus tipos y lo que se puede elegir en cada uno. */
export type ConceptoParaRegla = Readonly<{
  productoId: string;
  producto: string;
  /** El campo de la ocupación: «Armado», «Adultos» o ninguno (por persona o por menor). */
  ocupacion: Readonly<{ etiqueta: string; todas: string }> | null;
  tipos: readonly Readonly<{
    valor: string;
    etiqueta: string;
    ocupaciones: readonly OpcionDeRegla[];
  }>[];
  /** Las ocupaciones con «Todos los tipos». */
  ocupacionesDeTodos: readonly OpcionDeRegla[];
}>;

export type TextosDeReglas = Readonly<{
  agregar: string;
  cuando: string;
  cuandos: readonly OpcionDeRegla[];
  dia: string;
  dias: readonly OpcionDeRegla[];
  concepto: string;
  habitacion: string;
  todosLosTipos: string;
  tipo: string;
  tipos: readonly OpcionDeRegla[];
  valor: string;
  guardar: string;
  cancelar: string;
  cerrar: string;
  quitar: string;
}>;

const DIAS = [1, 2, 3, 4, 5, 6, 7] as const;
const TIPOS = {
  PORCENTAJE: "reservas.tarifas.regla.porcentaje",
  SUMA_FIJA: "reservas.tarifas.regla.monto_fijo",
  REEMPLAZO: "reservas.tarifas.regla.reemplazo",
} as const;

const adultosDe = (n: number, d: DiccionarioResuelto): string =>
  n === 1
    ? texto(d, "reservas.capacidad.resumen.adulto")
    : texto(d, "reservas.capacidad.resumen.adultos", { n: String(n) });

export const textosDeReglas = (d: DiccionarioResuelto = {}): TextosDeReglas => ({
  agregar: texto(d, "reservas.tarifas.agregar_regla"),
  cuando: texto(d, "reservas.tarifas.regla.cuando"),
  cuandos: [
    { valor: "DIA_DE_SEMANA", etiqueta: texto(d, "reservas.tarifas.regla.dia_de_semana") },
    { valor: "FERIADO", etiqueta: texto(d, "reservas.tarifas.regla.feriado") },
  ],
  dia: texto(d, "reservas.tarifas.regla.dia"),
  dias: DIAS.map((n) => ({ valor: String(n), etiqueta: texto(d, `reservas.tarifas.dia.${n}`) })),
  concepto: texto(d, "reservas.tarifas.concepto"),
  habitacion: texto(d, "reservas.tarifas.regla.habitacion"),
  todosLosTipos: texto(d, "reservas.tarifas.regla.todos_los_tipos"),
  tipo: texto(d, "reservas.tarifas.regla.tipo"),
  tipos: Object.entries(TIPOS).map(([valor, clave]) => ({ valor, etiqueta: texto(d, clave) })),
  valor: texto(d, "reservas.tarifas.regla.valor"),
  guardar: texto(d, "catalogo.accion.guardar"),
  cancelar: texto(d, "catalogo.accion.cancelar"),
  cerrar: texto(d, "salon.texto.escritorio_cerrar"),
  quitar: texto(d, "catalogo.accion.quitar"),
});

const sinRepetir = (opciones: readonly OpcionDeRegla[]): readonly OpcionDeRegla[] => [
  ...new Map(opciones.map((o) => [o.valor, o])).values(),
];

/** Los conceptos con casillas (los incluidos no tienen), con los tipos, armados o cantidades que se pueden elegir. */
export function conceptosParaReglas(
  casillas: readonly CasillaDeLaFicha[],
  conceptos: readonly Readonly<{ productoId: string; producto: string }>[],
  d: DiccionarioResuelto = {},
): readonly ConceptoParaRegla[] {
  const opcionDe = (c: CasillaDeLaFicha): OpcionDeRegla | null => {
    if (c.clave === "ARMADO") return { valor: c.armadoId as string, etiqueta: c.armado as string };
    if (c.clave === "ADULTOS") {
      return { valor: String(c.adultos), etiqueta: adultosDe(c.adultos as number, d) };
    }
    return null;
  };
  const opciones = (suyas: readonly CasillaDeLaFicha[]) =>
    sinRepetir(suyas.flatMap((c) => opcionDe(c) ?? []));
  return conceptos.flatMap(({ productoId, producto }) => {
    const suyas = casillas.filter((c) => c.productoId === productoId);
    const primera = suyas[0];
    if (primera === undefined) return [];
    const ocupacion =
      primera.clave === "ARMADO"
        ? {
            etiqueta: texto(d, "reservas.tarifas.regla.armado"),
            todas: texto(d, "reservas.tarifas.regla.todos_los_armados"),
          }
        : primera.clave === "ADULTOS"
          ? {
              etiqueta: texto(d, "reservas.tarifas.regla.adultos"),
              todas: texto(d, "reservas.tarifas.regla.todas_las_ocupaciones"),
            }
          : null;
    const tipos = [...new Map(suyas.map((c) => [c.categoriaId, c.tipo])).entries()];
    return [
      {
        productoId,
        producto,
        ocupacion,
        tipos: tipos.map(([valor, etiqueta]) => ({
          valor,
          etiqueta,
          ocupaciones: opciones(suyas.filter((c) => c.categoriaId === valor)),
        })),
        ocupacionesDeTodos: opciones(suyas),
      },
    ];
  });
}

export type FilaDeRegla = Readonly<{
  id: string;
  /** «Sábado, Alojamiento». */
  titulo: string;
  /** «Doble, Matrimonial. Porcentaje +30 %». */
  detalle: string;
  combinacion: CombinacionDeRegla;
}>;

/** «+20 %», «-$ 1.000,00» o el precio de reemplazo. */
function valorParaMostrar(tipo: string, valor: string): string {
  const signo = tipo !== "REEMPLAZO" && !valor.startsWith("-") ? "+" : "";
  return tipo === "PORCENTAJE"
    ? `${signo}${formatearCantidad(valor)} %`
    : `${signo}${formatearImporte(valor)}`;
}

/** Las reglas de una temporada, primero las de día (de lunes a domingo) y después las de feriado. */
export function armarLasReglas(
  reglas: readonly ReglaDeLaFicha[],
  conceptos: readonly Readonly<{ productoId: string; producto: string }>[],
  todas: readonly ConceptoParaRegla[],
  d: DiccionarioResuelto = {},
): readonly FilaDeRegla[] {
  const textos = textosDeReglas(d);
  const nombre = (productoId: string): string =>
    conceptos.find((c) => c.productoId === productoId)?.producto as string;
  const orden = (r: ReglaDeLaFicha) => r.diaDeSemana ?? DIAS.length + 1;
  return [...reglas]
    .sort((a, b) => orden(a) - orden(b) || nombre(a.productoId).localeCompare(nombre(b.productoId)))
    .map((r) => {
      const dia = textos.dias.find((x) => x.valor === String(r.diaDeSemana))?.etiqueta;
      const concepto = todas.find((c) => c.productoId === r.productoId);
      const ocupacion = r.armado ?? (r.adultos === null ? null : adultosDe(r.adultos, d));
      const alcance = [
        r.tipoDeHabitacion ?? textos.todosLosTipos,
        ocupacion ?? concepto?.ocupacion?.todas ?? null,
      ].filter((x) => x !== null);
      const tipo = textos.tipos.find((x) => x.valor === r.tipo)?.etiqueta as string;
      const { cuando, diaDeSemana, productoId, categoriaId, clave, adultos, armadoId } = r;
      return {
        id: r.id,
        titulo: `${dia ?? texto(d, "reservas.tarifas.regla.feriado")}, ${nombre(r.productoId)}`,
        detalle: `${alcance.join(", ")}. ${tipo} ${valorParaMostrar(r.tipo, r.valor)}`,
        combinacion: { cuando, diaDeSemana, productoId, categoriaId, clave, adultos, armadoId },
      };
    });
}
