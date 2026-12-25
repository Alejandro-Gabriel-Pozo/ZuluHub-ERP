import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { importeParaMostrar } from "../../../../../src/primitivas/dinero/importe-para-mostrar";
import { PASOS_DE_REDONDEO } from "../../../../../src/primitivas/dinero/variacion-de-tarifa";
import { fechaCivilDesdeTexto } from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { nochesEntre } from "../../../../../src/primitivas/tiempo/noches";
import {
  armarLosPrecios,
  textosDeLaGrilla,
  type CasillaDeLaFicha,
  type PreciosDeUnConcepto,
  type TextosDeLaGrilla,
} from "./modelo-de-precios-de-tarifa";
import {
  armarLasReglas,
  conceptosParaReglas,
  textosDeReglas,
  type ConceptoParaRegla,
  type FilaDeRegla,
  type ReglaDeLaFicha,
  type TextosDeReglas,
} from "./modelo-de-reglas";
import {
  armarLosVinculos,
  avisoDeAlcance,
  type VinculosArmados,
  type VinculosDeLaFicha,
} from "./modelo-de-vinculos";
import { rutaDeLaTarifa } from "./rutas-de-reservas";

/**
 * El modelo de vista de «Tarifas» (maqueta aprobada, DEC-RES-077): de lo que entrega la composición, lo que se ve, y NADA más. Puro. Cada botón sale solo con la oferta de SU acción (todo lo
 * que no sea exactamente `true` cierra). Chequeo: `test/web/modelo-de-tarifas.test.ts`.
 */
export type TarifaDeLaLista = Readonly<{
  id: string;
  nombre: string;
  redondeo: string;
  pausada: boolean;
  compartida: boolean;
  version: number;
}>;

export type OfertasDeTarifas = Readonly<{
  crearTarifa: boolean;
  editarTarifa: boolean;
  pausarTarifa: boolean;
  reactivarTarifa: boolean;
}>;

export type Opcion = Readonly<{ valor: string; etiqueta: string }>;

export type TextosDeTarifas = Readonly<{
  nombre: string;
  redondeo: string;
  conceptoBase: string;
  seCobra: string;
  guardar: string;
  cancelar: string;
  cerrar: string;
  redondeos: readonly Opcion[];
  /** Las formas de cobro de un concepto base (sin «Por menor»: el alta de la tarifa). */
  cobros: readonly Opcion[];
  /** Todas las formas de cobro de un concepto. */
  cobrosDeConcepto: readonly Opcion[];
  concepto: string;
  rol: string;
  roles: readonly Opcion[];
  incluido: string;
  quitar: string;
  avisoDeQuitar: string;
  desde: string;
  hasta: string;
  darDeBaja: string;
  /** «Última noche: {fecha}», con la marca sin reemplazar: la ventana la completa al elegir la fecha. */
  ultimaNoche: string;
}>;

const COBROS = [
  { valor: "POR_ARMADO", clave: "reservas.tarifas.cobro.por_armado" },
  { valor: "POR_CANTIDAD_DE_ADULTOS", clave: "reservas.tarifas.cobro.por_adultos" },
  { valor: "POR_PERSONA_ADULTA", clave: "reservas.tarifas.cobro.por_persona" },
  { valor: "POR_MENOR", clave: "reservas.tarifas.cobro.por_menor" },
] as const;

/** «$ 100»: el paso de redondeo como importe. Uno que no se puede mostrar lanza: nunca se ve crudo. */
export function pasoParaMostrar(paso: string): string {
  const r = importeParaMostrar(paso);
  if (!r.ok) throw new RangeError("tarifas: el redondeo no es un importe");
  return r.valor;
}

function textosDeTarifas(d: DiccionarioResuelto = {}): TextosDeTarifas {
  return {
    nombre: texto(d, "catalogo.dato.nombre"),
    redondeo: texto(d, "reservas.tarifas.redondeo"),
    conceptoBase: texto(d, "reservas.tarifas.concepto_base"),
    seCobra: texto(d, "reservas.tarifas.se_cobra"),
    guardar: texto(d, "catalogo.accion.guardar"),
    cancelar: texto(d, "catalogo.accion.cancelar"),
    cerrar: texto(d, "salon.texto.escritorio_cerrar"),
    redondeos: PASOS_DE_REDONDEO.map((p) => ({ valor: p, etiqueta: pasoParaMostrar(p) })),
    cobros: COBROS.filter((c) => c.valor !== "POR_MENOR").map(({ valor, clave }) => ({
      valor,
      etiqueta: texto(d, clave),
    })),
    cobrosDeConcepto: COBROS.map(({ valor, clave }) => ({ valor, etiqueta: texto(d, clave) })),
    concepto: texto(d, "reservas.tarifas.concepto"),
    rol: texto(d, "reservas.tarifas.rol"),
    roles: [
      { valor: "BASE", etiqueta: texto(d, "reservas.tarifas.rol.base") },
      { valor: "ADICIONAL", etiqueta: texto(d, "reservas.tarifas.rol.adicional") },
    ],
    incluido: texto(d, "reservas.tarifas.incluido"),
    quitar: texto(d, "catalogo.accion.quitar"),
    avisoDeQuitar: texto(d, "reservas.tarifas.quitar_concepto"),
    desde: texto(d, "reservas.tarifas.desde"),
    hasta: texto(d, "reservas.tarifas.hasta"),
    darDeBaja: texto(d, "reservas.habitaciones.dar_de_baja"),
    ultimaNoche: texto(d, "reservas.tarifas.ultima_noche", { fecha: "{fecha}" }),
  };
}

type FilaDeTarifa = Readonly<{
  id: string;
  nombre: string;
  href: string;
  /** «Redondeo $ 100». */
  detalle: string;
  pausada: string | null;
  /** «Compartida»; `null` si no está vinculada. */
  compartida: string | null;
}>;

const marcaDePausada = (pausada: boolean, d: DiccionarioResuelto): string | null =>
  pausada ? texto(d, "reservas.tarifas.pausada") : null;

const detalleDe = (redondeo: string, d: DiccionarioResuelto): string =>
  texto(d, "reservas.tarifas.redondeo_de", { paso: pasoParaMostrar(redondeo) });

export type ListaDeTarifasArmada = Readonly<{
  /** «Agregar tarifa»; `null` sin la oferta o sin productos para elegir como concepto. */
  agregar: Readonly<{ texto: string; productos: readonly Opcion[] }> | null;
  /** El texto de la lista sin tarifas; `null` si hay alguna. */
  vacio: string | null;
  filas: readonly FilaDeTarifa[];
  textos: TextosDeTarifas;
}>;

export function armarLasTarifas(
  tarifas: readonly TarifaDeLaLista[],
  productos: readonly Readonly<{ id: string; nombre: string }>[],
  ofertas: OfertasDeTarifas,
  d: DiccionarioResuelto = {},
): ListaDeTarifasArmada {
  return {
    agregar:
      ofertas.crearTarifa === true && productos.length > 0
        ? {
            texto: texto(d, "reservas.tarifas.agregar"),
            productos: productos.map((p) => ({ valor: p.id, etiqueta: p.nombre })),
          }
        : null,
    vacio: tarifas.length === 0 ? texto(d, "reservas.tarifas.vacio") : null,
    filas: tarifas.map((t) => ({
      id: t.id,
      nombre: t.nombre,
      href: rutaDeLaTarifa(t.id),
      detalle: detalleDe(t.redondeo, d),
      pausada: marcaDePausada(t.pausada, d),
      compartida: t.compartida ? texto(d, "reservas.tarifas.compartida") : null,
    })),
    textos: textosDeTarifas(d),
  };
}

type ConceptoDeLaFicha = Readonly<{
  id: string;
  productoId: string;
  producto: string;
  rol: string;
  cobro: string;
  incluido: boolean;
}>;

type FilaDeConcepto = Readonly<{
  id: string;
  producto: string;
  /** El rol, la forma de cobro y, si corresponde, «Incluido». */
  detalle: readonly string[];
  /** Ofrece «Quitar» solo con la oferta de editar. */
  quitar: boolean;
}>;

type FilaDeTemporada = Readonly<{
  id: string;
  /** «Del 01/01/2027 al 01/03/2027 · 59 noches». */
  fechas: string;
  darDeBaja: boolean;
  /** La grilla de la temporada; `null` sin tipos de habitación o conceptos a tarifar que mostrar. */
  precios: Readonly<{ conceptos: readonly PreciosDeUnConcepto[]; editar: boolean }> | null;
  /** «Faltan precios: Triple», o una línea por sucursal en una vinculada; vacío si no falta ninguno. */
  faltan: readonly string[];
  /** Las reglas de la temporada; `null` sin nada que mostrar ni que agregar. */
  reglas: Readonly<{
    titulo: string;
    filas: readonly FilaDeRegla[];
    conceptos: readonly ConceptoParaRegla[];
    editar: boolean;
  }> | null;
}>;

export type TarifaArmada = Readonly<{
  id: string;
  nombre: string;
  version: number;
  redondeo: string;
  detalle: string;
  pausada: string | null;
  volver: Readonly<{ texto: string; href: string }>;
  editar: Readonly<{ texto: string; titulo: string }> | null;
  /** «Pausar» o «Reactivar»; `null` sin la oferta de esa acción. */
  estado: Readonly<{ texto: string; reactivar: boolean }> | null;
  tituloDeConceptos: string;
  conceptos: readonly FilaDeConcepto[];
  /** «Agregar concepto»; `null` sin la oferta de editar o sin productos para elegir. */
  agregarConcepto: Readonly<{ texto: string; productos: readonly Opcion[] }> | null;
  tituloDeTemporadas: string;
  /** El texto de la tarifa sin temporadas; `null` si hay alguna. */
  sinTemporadas: string | null;
  temporadas: readonly FilaDeTemporada[];
  /** «Agregar temporada»; `null` sin la oferta de editar. */
  agregarTemporada: string | null;
  textos: TextosDeTarifas;
  grilla: TextosDeLaGrilla;
  textosDeReglas: TextosDeReglas;
  vinculos: VinculosArmados;
  /** «Se aplica a 2 sucursales.» en las ventanas de una vinculada; `null` si no lo está. */
  alcance: string | null;
}>;

/** «Del … al … · N noches»: `hasta` es el día siguiente a la última noche. Una fecha que no lo es lanza. */
function fechasDeLaTemporada(desde: string, hasta: string, d: DiccionarioResuelto): string {
  const a = fechaCivilDesdeTexto(desde);
  const b = fechaCivilDesdeTexto(hasta);
  if (!a.ok || !b.ok) throw new RangeError("tarifas: la temporada no tiene fechas civiles");
  const cantidad = nochesEntre(a.valor, b.valor);
  if (!cantidad.ok) throw new RangeError("tarifas: la temporada no tiene noches");
  const noches = cantidad.valor;
  const marcas = { desde: fechaParaMostrar(a.valor), hasta: fechaParaMostrar(b.valor) };
  return noches === 1
    ? texto(d, "reservas.bloqueos.fechas_una", marcas)
    : texto(d, "reservas.bloqueos.fechas", { ...marcas, n: String(noches) });
}

export function armarLaTarifa(
  t: TarifaDeLaLista &
    Readonly<{
      conceptos: readonly ConceptoDeLaFicha[];
      temporadas: readonly Readonly<{
        id: string;
        desde: string;
        hasta: string;
        precios: Readonly<Record<string, string>>;
        sinPrecio: readonly string[];
        reglas: readonly ReglaDeLaFicha[];
      }>[];
      casillas: readonly CasillaDeLaFicha[] | null;
      vinculos: VinculosDeLaFicha;
    }>,
  ofertas: OfertasDeTarifas,
  volver: string,
  productos: readonly Readonly<{ id: string; nombre: string }>[] = [],
  d: DiccionarioResuelto = {},
): TarifaArmada {
  const textos = textosDeTarifas(d);
  const paraReglas = conceptosParaReglas(t.casillas ?? [], t.conceptos, d);
  const etiqueta = (opciones: readonly Opcion[], valor: string): string => {
    const hallada = opciones.find((o) => o.valor === valor);
    if (hallada === undefined) throw new RangeError("tarifas: valor de concepto desconocido");
    return hallada.etiqueta;
  };
  return {
    id: t.id,
    nombre: t.nombre,
    version: t.version,
    redondeo: t.redondeo,
    detalle: detalleDe(t.redondeo, d),
    pausada: marcaDePausada(t.pausada, d),
    volver: { texto: texto(d, "reservas.tarifas.titulo"), href: volver },
    editar:
      ofertas.editarTarifa === true
        ? {
            texto: texto(d, "catalogo.accion.editar"),
            titulo: texto(d, "reservas.tarifas.editar"),
          }
        : null,
    estado: t.pausada
      ? ofertas.reactivarTarifa === true
        ? { texto: texto(d, "salon.texto.admin_reactivar"), reactivar: true }
        : null
      : ofertas.pausarTarifa === true
        ? { texto: texto(d, "reservas.tarifas.pausar"), reactivar: false }
        : null,
    tituloDeConceptos: texto(d, "reservas.tarifas.conceptos"),
    conceptos: t.conceptos.map((c) => ({
      id: c.id,
      producto: c.producto,
      detalle: [
        etiqueta(textos.roles, c.rol),
        etiqueta(textos.cobrosDeConcepto, c.cobro),
        ...(c.incluido ? [textos.incluido] : []),
      ],
      quitar: ofertas.editarTarifa === true,
    })),
    agregarConcepto:
      ofertas.editarTarifa === true && productos.length > 0
        ? {
            texto: texto(d, "reservas.tarifas.agregar_concepto"),
            productos: productos.map((p) => ({ valor: p.id, etiqueta: p.nombre })),
          }
        : null,
    tituloDeTemporadas: texto(d, "reservas.tarifas.temporadas"),
    sinTemporadas: t.temporadas.length === 0 ? texto(d, "reservas.tarifas.sin_temporadas") : null,
    temporadas: t.temporadas.map((p) => {
      const conceptos = armarLosPrecios(t.casillas ?? [], p.precios, t.conceptos, d);
      const filas = armarLasReglas(p.reglas, t.conceptos, paraReglas, d);
      const editar = ofertas.editarTarifa === true;
      return {
        reglas:
          filas.length === 0 && !(editar && paraReglas.length > 0)
            ? null
            : {
                titulo: texto(d, "reservas.tarifas.reglas"),
                filas,
                conceptos: paraReglas,
                editar,
              },
        id: p.id,
        fechas: fechasDeLaTemporada(p.desde, p.hasta, d),
        darDeBaja: ofertas.editarTarifa === true,
        precios:
          conceptos.length === 0 ? null : { conceptos, editar: ofertas.editarTarifa === true },
        faltan:
          t.vinculos.cantidad > 0
            ? (t.vinculos.faltan[p.id] ?? []).map((f) =>
                texto(d, "reservas.tarifas.faltan_precios_de", {
                  sucursal: f.sucursal,
                  tipos: f.tipos.join(", "),
                }),
              )
            : p.sinPrecio.length === 0
              ? []
              : [texto(d, "reservas.tarifas.faltan_precios", { tipos: p.sinPrecio.join(", ") })],
      };
    }),
    agregarTemporada:
      ofertas.editarTarifa === true ? texto(d, "reservas.tarifas.agregar_temporada") : null,
    textos,
    grilla: textosDeLaGrilla(d),
    textosDeReglas: textosDeReglas(d),
    vinculos: armarLosVinculos(t.vinculos, ofertas.editarTarifa, d),
    alcance: avisoDeAlcance(t.vinculos.cantidad, d),
  };
}
