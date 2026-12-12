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
 * El modelo de vista de «Camas» (maqueta v3 del dueño, 12/12/2026; DEC-RES-040): lo que se ve en cada tarjeta y en cada ventana del catálogo de camas de la empresa. Puro: sin React ni servidor.
 * Las pruebas están en `test/web/modelo-de-camas.test.ts`.
 *
 * Reglas:
 *  - **Cada botón sale solo con su oferta** (`camas.crear`, `camas.editar`; solo una ayuda, decide el guard). El interruptor «Activa» se ve siempre con su estado real y solo se puede mover con
 *    la oferta de esa acción (desactivar si está activa, reactivar si no).
 *  - Sin textos propios: todos salen del catálogo (`reservas.camas.*`).
 */

export type DatosDeLasCamas = Readonly<{
  camas: readonly Readonly<{
    id: string;
    nombre: string;
    descripcion: string;
    activa: boolean;
    version: number;
  }>[];
}>;

export type TextosDeCamas = TextosDeLasVentanas &
  Readonly<{ nombreDeLaCama: string; descripcion: string }>;

type FilaDeCama = Readonly<{
  id: string;
  version: number;
  nombre: string;
  descripcion: string;
  editar: Readonly<{
    texto: string;
    titulo: string;
    nombre: string;
    descripcion: string;
  }> | null;
  /** El interruptor «Activa»: su estado real y si se puede mover. */
  activa: Readonly<{ etiqueta: string; marcada: boolean; apagada: boolean }>;
}>;

export type ListaDeCamasArmada = Readonly<{
  /** «Agregar cama»; `null` sin la oferta. */
  agregar: Readonly<{ texto: string; titulo: string }> | null;
  filas: readonly FilaDeCama[];
  textos: TextosDeCamas;
}>;

export function armarLasCamas(
  datos: DatosDeLasCamas,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto = {},
): ListaDeCamasArmada {
  const textoEditar = texto(d, "reservas.camas.editar");
  const tituloDeLaVentana = texto(d, "reservas.camas.ventana.titulo");
  return {
    agregar: puede(ofertas.crearCama)
      ? { texto: texto(d, "reservas.camas.agregar"), titulo: tituloDeLaVentana }
      : null,
    textos: {
      ...textosDeLasVentanas(d),
      nombreDeLaCama: texto(d, "reservas.camas.nombre"),
      descripcion: texto(d, "reservas.camas.descripcion"),
    },
    filas: datos.camas.map((c) => ({
      id: c.id,
      version: c.version,
      nombre: c.nombre,
      descripcion: c.descripcion,
      editar: puede(ofertas.editarCama)
        ? {
            texto: textoEditar,
            titulo: tituloDeLaVentana,
            nombre: c.nombre,
            descripcion: c.descripcion,
          }
        : null,
      activa: {
        etiqueta: texto(d, "reservas.camas.activa"),
        marcada: c.activa,
        apagada: !puede(c.activa ? ofertas.desactivarCama : ofertas.reactivarCama),
      },
    })),
  };
}
