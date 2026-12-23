import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { importeParaMostrar } from "../../../../../src/primitivas/dinero/importe-para-mostrar";
import { PASOS_DE_REDONDEO } from "../../../../../src/primitivas/dinero/variacion-de-tarifa";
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
  cobros: readonly Opcion[];
}>;

/** «$ 100»: el paso de redondeo como importe. Uno que no se puede mostrar lanza: nunca se ve crudo. */
export function pasoParaMostrar(paso: string): string {
  const r = importeParaMostrar(paso);
  if (!r.ok) throw new RangeError("tarifas: el redondeo no es un importe");
  return r.valor;
}

export function textosDeTarifas(d: DiccionarioResuelto = {}): TextosDeTarifas {
  return {
    nombre: texto(d, "catalogo.dato.nombre"),
    redondeo: texto(d, "reservas.tarifas.redondeo"),
    conceptoBase: texto(d, "reservas.tarifas.concepto_base"),
    seCobra: texto(d, "reservas.tarifas.se_cobra"),
    guardar: texto(d, "catalogo.accion.guardar"),
    cancelar: texto(d, "catalogo.accion.cancelar"),
    cerrar: texto(d, "salon.texto.escritorio_cerrar"),
    redondeos: PASOS_DE_REDONDEO.map((p) => ({ valor: p, etiqueta: pasoParaMostrar(p) })),
    cobros: [
      { valor: "POR_ARMADO", etiqueta: texto(d, "reservas.tarifas.cobro.por_armado") },
      {
        valor: "POR_CANTIDAD_DE_ADULTOS",
        etiqueta: texto(d, "reservas.tarifas.cobro.por_adultos"),
      },
      { valor: "POR_PERSONA_ADULTA", etiqueta: texto(d, "reservas.tarifas.cobro.por_persona") },
    ],
  };
}

export type FilaDeTarifa = Readonly<{
  id: string;
  nombre: string;
  href: string;
  /** «Redondeo $ 100». */
  detalle: string;
  pausada: string | null;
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
    })),
    textos: textosDeTarifas(d),
  };
}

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
  textos: TextosDeTarifas;
}>;

export function armarLaTarifa(
  t: TarifaDeLaLista,
  ofertas: OfertasDeTarifas,
  volver: string,
  d: DiccionarioResuelto = {},
): TarifaArmada {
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
    textos: textosDeTarifas(d),
  };
}
