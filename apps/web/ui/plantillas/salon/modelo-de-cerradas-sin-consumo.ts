import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { civil } from "../reservas/fechas-del-calendario";
import { RUTA_DE_CERRADAS_SIN_CONSUMO } from "./rutas-del-salon";

/** Lo que dibuja el reporte de cuentas cerradas sin consumo: el período aplicado y una fila por jornada y persona. Solo da formato; no cuenta ni filtra. Los mismos rótulos que «Cortesías»; sin textos nuevos. */
export type CerradasArmadas = Readonly<{
  filtros: Readonly<{
    accion: string;
    periodo: Readonly<{ desde: string; hasta: string }>;
    textos: Readonly<{ desde: string; hasta: string; aplicar: string }>;
    /** El período pedido está al revés: se dice en «Hasta» y no hay tabla. */
    error: string | undefined;
  }>;
  columnas: Readonly<{ fecha: string; persona: string; cuentas: string }>;
  titulo: string;
  vacio: string | null;
  filas: readonly Readonly<{ clave: string; fecha: string; persona: string; cuentas: string }>[];
}>;

export function armarLasCerradas(
  datos: Readonly<{
    desde: string;
    hasta: string;
    fechasInvertidas?: true;
    filas: readonly Readonly<{ dia: string; persona: string | null; cuentas: number }>[];
  }>,
  d: DiccionarioResuelto = {},
): CerradasArmadas {
  const titulo = texto(d, "salon.texto.mesa_cerrar_sin_consumo");
  return {
    filtros: {
      accion: RUTA_DE_CERRADAS_SIN_CONSUMO,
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
      cuentas: texto(d, "salon.texto.unir_cuentas"),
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
      cuentas: String(f.cuentas),
    })),
  };
}
