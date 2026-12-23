import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaCivilDesdeTexto } from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";

/** El modelo de vista de los «Feriados» de «Tarifas» (maqueta aprobada, DEC-RES-077). Puro. Cada botón sale solo con la oferta de editar. Chequeo: `test/web/modelo-de-feriados.test.ts`. */
export type TextosDeFeriados = Readonly<{
  fecha: string;
  nombre: string;
  guardar: string;
  cancelar: string;
  cerrar: string;
  darDeBaja: string;
}>;

export type FeriadosArmados = Readonly<{
  titulo: string;
  /** «Agregar feriado»; `null` sin la oferta de editar. */
  agregar: string | null;
  vacio: string | null;
  filas: readonly Readonly<{ id: string; detalle: string; darDeBaja: boolean }>[];
  textos: TextosDeFeriados;
}>;

export function armarLosFeriados(
  feriados: readonly Readonly<{ id: string; fecha: string; nombre: string }>[],
  ofertas: Readonly<{ editarTarifa: boolean }>,
  d: DiccionarioResuelto = {},
): FeriadosArmados {
  const editar = ofertas.editarTarifa === true;
  return {
    titulo: texto(d, "reservas.tarifas.feriados"),
    agregar: editar ? texto(d, "reservas.tarifas.agregar_feriado") : null,
    vacio: feriados.length === 0 ? texto(d, "reservas.tarifas.sin_feriados") : null,
    filas: feriados.map((f) => {
      const fecha = fechaCivilDesdeTexto(f.fecha);
      if (!fecha.ok) throw new RangeError("tarifas: el feriado no tiene una fecha civil");
      return {
        id: f.id,
        detalle: `${fechaParaMostrar(fecha.valor)} · ${f.nombre}`,
        darDeBaja: editar,
      };
    }),
    textos: {
      fecha: texto(d, "reservas.tarifas.fecha"),
      nombre: texto(d, "catalogo.dato.nombre"),
      guardar: texto(d, "catalogo.accion.guardar"),
      cancelar: texto(d, "catalogo.accion.cancelar"),
      cerrar: texto(d, "salon.texto.escritorio_cerrar"),
      darDeBaja: texto(d, "reservas.habitaciones.dar_de_baja"),
    },
  };
}
