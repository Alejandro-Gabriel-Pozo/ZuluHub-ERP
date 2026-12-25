import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { civil } from "./fechas-del-calendario";
import { RUTA_DE_CORTESIAS } from "./rutas-de-reservas";

/** Lo que dibuja «Cortesías»: el período aplicado y una fila por jornada y persona. Solo da formato; no cuenta ni filtra. Sin textos nuevos. */
export type CortesiasArmadas = Readonly<{
  filtros: Readonly<{
    accion: string;
    periodo: Readonly<{ desde: string; hasta: string }>;
    textos: Readonly<{ desde: string; hasta: string; aplicar: string }>;
    /** El período pedido está al revés: se dice en «Hasta» y no hay tabla. */
    error: string | undefined;
  }>;
  columnas: Readonly<{ fecha: string; persona: string; cortesias: string }>;
  titulo: string;
  vacio: string | null;
  filas: readonly Readonly<{ clave: string; fecha: string; persona: string; noches: string }>[];
}>;

export function armarLasCortesias(
  datos: Readonly<{
    desde: string;
    hasta: string;
    fechasInvertidas?: true;
    filas: readonly Readonly<{ dia: string; persona: string | null; noches: number }>[];
  }>,
  d: DiccionarioResuelto = {},
): CortesiasArmadas {
  const titulo = texto(d, "cierre.control.cortesias");
  return {
    filtros: {
      accion: RUTA_DE_CORTESIAS,
      periodo: { desde: datos.desde, hasta: datos.hasta },
      textos: {
        desde: texto(d, "fiscal.pantalla.listado_rotulo_desde"),
        hasta: texto(d, "fiscal.pantalla.listado_rotulo_hasta"),
        aplicar: texto(d, "fiscal.pantalla.listado_aplicar"),
      },
      error: datos.fechasInvertidas
        ? texto(d, "fiscal.pantalla.listado_error_fechas_invertidas")
        : undefined,
    },
    columnas: {
      fecha: texto(d, "fiscal.pantalla.rotulo_fecha"),
      persona: texto(d, "clientes.lista.persona"),
      cortesias: titulo,
    },
    titulo,
    vacio:
      datos.filas.length === 0 && !datos.fechasInvertidas
        ? texto(d, "catalogo.lista.sin_resultados")
        : null,
    filas: datos.filas.map((f, i) => ({
      clave: `${f.dia}-${String(i)}`,
      fecha: fechaParaMostrar(civil(f.dia)),
      persona: f.persona ?? texto(d, "catalogo.carta.no_disponible"),
      noches:
        f.noches === 1
          ? texto(d, "reservas.calendario.noche")
          : texto(d, "reservas.calendario.noches", { n: String(f.noches) }),
    })),
  };
}
