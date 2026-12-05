import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LA PANTALLA «GASTO POR RUBRO Y SUCURSAL» (DDD:174: toda pantalla nueva nace con ficha; Compras GS-4). Una ruta (`/compras/gasto-por-rubro`) y su descarga (`/compras/gasto-por-rubro/exportar`): el período (dos fechas y
 * «Aplicar filtros»), el enlace «Exportar», la tabla por rubro, sucursal y mes con las columnas «Compras» y «Caja» y su total, la nota «Las salidas de caja no discriminan IVA» (SIEMPRE visible) y la sección «Salidas con factura».
 * SOLO LECTURA: ningún botón envía nada. Solo quien ve los gastos y los costos (`gastos.ver` y `costos.ver`: gerente y administrador; el Excel suma `compras.exportar`) y cada uno ve las filas de sus sucursales. La comprueba
 * `test/web/ficha-de-gasto-por-rubro.test.ts` contra el catálogo de textos, el de permisos y la tabla del menú. No crea acciones ni permisos. Previene: un texto o un botón que nadie aprobó, y una ruta o una fila de menú que se
 * mueve sin que la ficha lo note.
 *
 * Qué NO tiene: ningún texto por motivo (todo error sale con el genérico aprobado) y ningún gráfico ni comparación (fuera de alcance).
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  /** El botón apagado o ausente es solo una ayuda: decide el servidor. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDelGastoPorRubro = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  /** La acción que exige la fila del menú (la lectura pide además `costos.ver`; el Excel, además `compras.exportar`). */
  acceso: ClaveAccion;
  botones: readonly BotonDeFicha[];
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DEL_DUENO_Y_DEL_ORQUESTADOR: FuenteDeTexto = {
  decidio:
    "el dueño (04/12/2026, «sí a todos», relayado por el orquestador): los seis textos nuevos del informe (DEC-COM-101)",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/compras/PR-GS-4-gasto-por-rubro-sucursal-y-mes.md §6; arquitectura/decisiones/registro/DEC-COM-101.json",
};
const YA_EXISTENTE: FuenteDeTexto = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (las claves de cada fila, en src/capacidades/vocabulario/); PR-GS-4 §6 los lista como reutilizados",
};
const USO = "apps/web/ui/plantillas/compras/gasto-por-rubro/";
const TEXTOS_DEL_ARCHIVO = "src/composicion/gasto-por-rubro-textos.ts";

export const FICHA_DE_GASTO_POR_RUBRO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/gasto-por-rubro/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/gasto-por-rubro/exportar/route.ts",
    "apps/web/pantallas/descarga-del-gasto-por-rubro.ts",
    "apps/web/servidor/gasto-por-rubro.ts",
    "apps/web/ui/plantillas/compras/gasto-por-rubro/FormularioDelGastoPorRubro.cliente.tsx",
    "apps/web/ui/plantillas/compras/gasto-por-rubro/PantallaDelGastoPorRubro.tsx",
    "apps/web/ui/plantillas/compras/gasto-por-rubro/modelo-del-gasto-por-rubro.ts",
    "src/composicion/gasto-por-rubro-textos.ts",
    "src/composicion/gasto-por-rubro-web.ts",
  ],
  rutas: ["/compras/gasto-por-rubro"],
  titulo: "compras.gasto_por_rubro.titulo",
  acceso: "gastos.ver",
  botones: [
    {
      id: "aplicar-periodo",
      texto: "fiscal.pantalla.listado_aplicar",
      hace: { navega: "/compras/gasto-por-rubro" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "exportar-informe",
      texto: "compras.exportacion.exportar",
      hace: { navega: "/compras/gasto-por-rubro/exportar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "compras.gasto_por_rubro.titulo": {
      usos: [
        TEXTOS_DEL_ARCHIVO,
        "título de la pantalla, fila del menú, nombre de la hoja y del archivo",
      ],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto_por_rubro.columna_compras": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado de la columna «Compras»"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto_por_rubro.columna_caja": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado de la columna «Caja»"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto_por_rubro.sin_rubro": {
      usos: [
        TEXTOS_DEL_ARCHIVO,
        "el rubro de la fila de lo que no tiene rubro (explícita, no vacía)",
      ],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto_por_rubro.salidas_con_factura": {
      usos: [TEXTOS_DEL_ARCHIVO, "título de la sección y de la segunda hoja del archivo"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto_por_rubro.nota_sin_iva": {
      usos: [
        TEXTOS_DEL_ARCHIVO,
        "nota fiscal que se ve SIEMPRE que el informe se muestra o se baja (pantalla y primera hoja del Excel)",
      ],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto.rubro": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado de la columna «Rubro»"],
      fuente: YA_EXISTENTE,
    },
    "sucursal.etiqueta": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado de la columna «Sucursal»"],
      fuente: YA_EXISTENTE,
    },
    "compras.gasto.sin_sucursal": {
      usos: [TEXTOS_DEL_ARCHIVO, "la sucursal de lo que no tiene (administración central)"],
      fuente: YA_EXISTENTE,
    },
    "compras.gasto.periodo": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado de la columna del mes («Período»)"],
      fuente: YA_EXISTENTE,
    },
    "ventas.cobro.importe": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado del importe de las salidas con factura"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.rotulo_total": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado del total y rótulo de la fila de totales"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_rotulo_desde": {
      usos: [USO, "rótulo del campo «Desde» del período"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_rotulo_hasta": {
      usos: [USO, "rótulo del campo «Hasta» del período"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_aplicar": {
      usos: [USO, "botón «Aplicar filtros» del período"],
      fuente: YA_EXISTENTE,
    },
    "compras.exportacion.exportar": {
      usos: [USO, "enlace de la descarga de Excel"],
      fuente: YA_EXISTENTE,
    },
    "compras.error.sin_permiso": {
      usos: [
        "cualquier rechazo del servidor y quien no tiene permiso (el genérico, interfaz sobria)",
      ],
      fuente: YA_EXISTENTE,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDelGastoPorRubro;
