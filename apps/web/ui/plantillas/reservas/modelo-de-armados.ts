import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  puede,
  textosDeLasVentanas,
  type OfertasDeLaPantalla,
  type TextosDeLasVentanas,
} from "./modelo-de-reservas";

/**
 * El modelo de vista de «Armados» (maqueta v3 del dueño, 12/12/2026; DEC-RES-040): lo que se ve en cada tarjeta y en cada ventana del catálogo de armados de la empresa. Puro: sin React ni
 * servidor; comparte con las demás pantallas de Reservas los formateadores de `modelo-de-reservas.ts`. Las pruebas están en `test/web/modelo-de-armados.test.ts`.
 *
 * Reglas:
 *  - **Cada botón sale solo con su oferta** (`armados.crear`, `armados.editar`; solo una ayuda, decide el guard). El interruptor «Activo» se ve siempre con su estado real y solo se puede mover
 *    con la oferta de esa acción (desactivar si está activo, reactivar si no).
 *  - **Las camas de la ventana** son las activas del catálogo más las que el armado ya ofrece (una desactivada después no se pierde en silencio al guardar). Elegir camas pide además `armados.editar`.
 *  - **Las plazas se piden solo al crear**: no cambian nunca (cambiarlas es crear otro armado).
 *  - Sin textos propios: todos salen del catálogo (`reservas.armados.*`) y de los ya aprobados.
 */

/** Los datos de lo que se lista, como los entrega la composición (la UI no importa los módulos). */
export type DatosDeLosArmados = Readonly<{
  armados: readonly Readonly<{
    id: string;
    nombre: string;
    plazas: number;
    activo: boolean;
    version: number;
    camas: readonly Readonly<{ id: string; nombre: string; descripcion: string }>[];
    habitaciones: number;
  }>[];
  camas: readonly Readonly<{ id: string; nombre: string; descripcion: string; activa: boolean }>[];
}>;

/** Una opción de un grupo de casillas: una cama de «Camas que ofrece» («Doble twin · 2 camas individuales») o un armado de «Armados que admite» («Single · 1 plaza»). */
export type OpcionDeGrupo = Readonly<{ id: string; etiqueta: string }>;

export type TextosDeArmados = TextosDeLasVentanas &
  Readonly<{ nombreDelArmado: string; plazas: string; camasQueOfrece: string }>;

type FilaDeArmado = Readonly<{
  id: string;
  version: number;
  nombre: string;
  /** «2 plazas · Doble twin · 3 habitaciones lo admiten». */
  resumen: string;
  /** «Editar» con su ventana y lo que tiene hoy; `null` sin la oferta. */
  editar: Readonly<{
    texto: string;
    titulo: string;
    nombre: string;
    camasElegidas: readonly string[];
    camas: readonly OpcionDeGrupo[];
  }> | null;
  /** El interruptor «Activo»: su estado real y si se puede mover. */
  activo: Readonly<{ etiqueta: string; marcada: boolean; apagada: boolean }>;
}>;

export type ListaDeArmadosArmada = Readonly<{
  /** «Agregar armado»; `null` sin la oferta. `conCamas`: si además se ofrece elegir sus camas (`armados.editar`). */
  agregar: Readonly<{
    texto: string;
    titulo: string;
    conCamas: boolean;
    camas: readonly OpcionDeGrupo[];
  }> | null;
  filas: readonly FilaDeArmado[];
  textos: TextosDeArmados;
}>;

/** «Doble twin · 2 camas individuales». */
const etiquetaDeCama = (c: Readonly<{ nombre: string; descripcion: string }>): string =>
  `${c.nombre} · ${c.descripcion}`;

function textosDeArmados(d: DiccionarioResuelto): TextosDeArmados {
  return {
    ...textosDeLasVentanas(d),
    nombreDelArmado: texto(d, "reservas.armados.nombre"),
    plazas: texto(d, "reservas.armados.plazas"),
    camasQueOfrece: texto(d, "reservas.armados.camas_que_ofrece"),
  };
}

/** «1 plaza» o «2 plazas». */
export const plazasDe = (n: number, d: DiccionarioResuelto): string =>
  n === 1
    ? texto(d, "reservas.capacidad.resumen.plaza")
    : texto(d, "reservas.capacidad.resumen.plazas", { n: String(n) });

const habitacionesDe = (n: number, d: DiccionarioResuelto): string =>
  texto(d, "reservas.tipos.habitaciones", { n: String(n) });

/** «2 plazas · Doble twin, Cuna · 3 habitaciones lo admiten»; sin camas, sin ese tramo («2 plazas · 3 habitaciones lo admiten»). */
export function resumenDelArmado(
  armado: DatosDeLosArmados["armados"][number],
  d: DiccionarioResuelto = {},
): string {
  const partes = {
    plazas: plazasDe(armado.plazas, d),
    camas: armado.camas.map((c) => c.nombre).join(", "),
  };
  // Con una sola habitación el verbo va en singular («1 habitación lo admite»).
  const completo =
    armado.habitaciones === 1
      ? texto(d, "reservas.armados.resumen_una", partes)
      : texto(d, "reservas.armados.resumen", {
          ...partes,
          habitaciones: habitacionesDe(armado.habitaciones, d),
        });
  return armado.camas.length === 0 ? completo.replace(" ·  · ", " · ") : completo;
}

export function armarLosArmados(
  datos: DatosDeLosArmados,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto = {},
): ListaDeArmadosArmada {
  const textoEditar = texto(d, "reservas.armados.editar");
  const tituloDeLaVentana = texto(d, "reservas.armados.ventana.titulo");
  const camasActivas = datos.camas.filter((c) => c.activa);
  return {
    agregar: puede(ofertas.crearArmado)
      ? {
          texto: texto(d, "reservas.armados.agregar"),
          titulo: tituloDeLaVentana,
          conCamas: puede(ofertas.editarArmado),
          camas: camasActivas.map((c) => ({ id: c.id, etiqueta: etiquetaDeCama(c) })),
        }
      : null,
    textos: textosDeArmados(d),
    filas: datos.armados.map((a) => {
      const ofrecidas = new Set(a.camas.map((c) => c.id));
      return {
        id: a.id,
        version: a.version,
        nombre: a.nombre,
        resumen: resumenDelArmado(a, d),
        editar: puede(ofertas.editarArmado)
          ? {
              texto: textoEditar,
              titulo: tituloDeLaVentana,
              nombre: a.nombre,
              camasElegidas: a.camas.map((c) => c.id),
              camas: datos.camas
                .filter((c) => c.activa || ofrecidas.has(c.id))
                .map((c) => ({ id: c.id, etiqueta: etiquetaDeCama(c) })),
            }
          : null,
        activo: {
          etiqueta: texto(d, "reservas.armados.activo"),
          marcada: a.activo,
          apagada: !puede(a.activo ? ofertas.desactivarArmado : ofertas.reactivarArmado),
        },
      };
    }),
  };
}
