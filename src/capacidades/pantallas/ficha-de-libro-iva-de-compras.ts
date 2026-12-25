import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LA PANTALLA «LIBRO IVA COMPRAS» (DDD:174: toda pantalla nueva nace con ficha; Compras PR-LIVA-1). Una ruta (`/compras/libro-iva`) y su descarga (`/compras/libro-iva/exportar`): el período (dos fechas y «Aplicar
 * filtros»), el enlace «Exportar» y la tabla del libro con una fila por comprobante de proveedor y una por cada anulación, con los totales por columna. SOLO LECTURA: ningún botón envía nada. Solo quien exporta compras y ve costos
 * (`compras.exportar` y `costos.ver`: gerente y administrador) y mira todas las sucursales. La comprueba `test/web/ficha-de-libro-iva-de-compras.test.ts` contra el catálogo de textos, el de permisos y la tabla del menú.
 * No crea acciones ni permisos. Previene: un texto o un botón que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 *
 * Cada tipo de percepción o tributo que aparece en el período tiene su columna antes de «Total» (dueño 22/12, DEC-COM-221); lo cargado sin clasificar va en «Otro tributo» (SUPUESTO, no hay rótulo aprobado).
 *
 * Qué NO tiene todavía (esperan su aprobación o su decisión):
 *  1. La columna de naturaleza (compra o gasto) y la de la fecha de la anulación: no hay texto aprobado para sus rótulos.
 *  2. Todo error sale con el genérico aprobado: sin textos por motivo.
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

export type FichaDeLibroIvaDeCompras = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  /** La acción que exige la lectura de la pantalla y la fila del menú (la pantalla pide además `costos.ver`). */
  acceso: ClaveAccion;
  botones: readonly BotonDeFicha[];
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DEL_DUENO_Y_DEL_ORQUESTADOR: FuenteDeTexto = {
  decidio:
    "el dueño (04/12/2026, «sí, con dos agregados», relayado por el orquestador): el título y «Crédito fiscal computable» (DEC-COM-071)",
  donde:
    "Pedernal-docs 11-especificaciones/briefs/compras/PR-LIVA-1-libro-iva-compras.md §6; arquitectura/decisiones/registro/DEC-COM-071.json",
};
const YA_EXISTENTE: FuenteDeTexto = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (las claves de cada fila, en src/capacidades/vocabulario/); PR-LIVA-1 §6 los lista como reutilizados",
};
const DE_LAS_COLUMNAS: FuenteDeTexto = {
  decidio:
    "el dueño: los rótulos de las percepciones (05/12/2026, DEC-COM-090) y que el libro las separe por tipo (22/12/2026, DEC-COM-221)",
  donde:
    "arquitectura/decisiones/registro/DEC-COM-090.json y DEC-COM-221.json (esta todavía no está en Pedernal-docs)",
};
const DEL_AVISO: FuenteDeTexto = {
  decidio:
    "el dueño: pidió el aviso y aprobó la redacción («5 sí» y «Con ese texto.», 23/12/2026, relayado por el orquestador; DEC-COM-233)",
  donde:
    "arquitectura/decisiones/registro/DEC-COM-233.json (esta todavía no está en Pedernal-docs)",
};
const USO = "apps/web/ui/plantillas/compras/libro-iva/";
const TEXTOS_DEL_ARCHIVO = "src/composicion/libro-iva-textos.ts";

export const FICHA_DE_LIBRO_IVA_DE_COMPRAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/libro-iva/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/libro-iva/exportar/route.ts",
    "apps/web/pantallas/descarga-del-libro-iva.ts",
    "apps/web/servidor/libro-iva.ts",
    "apps/web/ui/plantillas/compras/libro-iva/FormularioDelLibroIva.cliente.tsx",
    "apps/web/ui/plantillas/compras/libro-iva/PantallaDelLibroIva.tsx",
    "apps/web/ui/plantillas/compras/libro-iva/modelo-del-libro-iva.ts",
    "src/composicion/libro-iva-textos.ts",
    "src/composicion/libro-iva-web.ts",
  ],
  rutas: ["/compras/libro-iva"],
  titulo: "compras.libro_iva.titulo",
  acceso: "compras.exportar",
  botones: [
    {
      id: "aplicar-periodo",
      texto: "fiscal.pantalla.listado_aplicar",
      hace: { navega: "/compras/libro-iva" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "exportar-libro",
      texto: "compras.exportacion.exportar",
      hace: { navega: "/compras/libro-iva/exportar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "compras.libro_iva.titulo": {
      usos: [
        `${TEXTOS_DEL_ARCHIVO}`,
        "título de la pantalla, fila del menú, nombre de la hoja y del archivo",
      ],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.libro_iva.credito_fiscal_computable": {
      usos: [`${TEXTOS_DEL_ARCHIVO}`, "encabezado de la columna del crédito fiscal computable"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.libro_iva.aviso_otro_tributo_uno": {
      usos: [TEXTOS_DEL_ARCHIVO, "aviso de la pantalla con un solo importe en «Otro tributo»"],
      fuente: DEL_AVISO,
    },
    "compras.libro_iva.aviso_otro_tributo": {
      usos: [TEXTOS_DEL_ARCHIVO, "aviso de la pantalla con varios importes en «Otro tributo»"],
      fuente: DEL_AVISO,
    },
    "compras.factura.percepcion_iva": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado de la columna de ese tributo"],
      fuente: DE_LAS_COLUMNAS,
    },
    "compras.factura.percepcion_otros_nacionales": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado de la columna de ese tributo"],
      fuente: DE_LAS_COLUMNAS,
    },
    "compras.factura.percepcion_ingresos_brutos": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado de la columna de ese tributo"],
      fuente: DE_LAS_COLUMNAS,
    },
    "compras.factura.percepcion_municipal": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado de la columna de ese tributo"],
      fuente: DE_LAS_COLUMNAS,
    },
    "compras.factura.impuesto_interno": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado de la columna de ese tributo"],
      fuente: DE_LAS_COLUMNAS,
    },
    "compras.factura.otro_tributo": {
      usos: [TEXTOS_DEL_ARCHIVO, "encabezado de la columna de ese tributo"],
      fuente: DE_LAS_COLUMNAS,
    },
    "fiscal.pantalla.listado_rotulo_desde": {
      usos: [`${USO}`, "rótulo del campo «Desde» del período"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_rotulo_hasta": {
      usos: [`${USO}`, "rótulo del campo «Hasta» del período"],
      fuente: YA_EXISTENTE,
    },
    "fiscal.pantalla.listado_aplicar": {
      usos: [`${USO}`, "botón «Aplicar filtros» del período"],
      fuente: YA_EXISTENTE,
    },
    "compras.exportacion.exportar": {
      usos: [`${USO}`, "enlace de la descarga de Excel"],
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
} as const satisfies FichaDeLibroIvaDeCompras;
