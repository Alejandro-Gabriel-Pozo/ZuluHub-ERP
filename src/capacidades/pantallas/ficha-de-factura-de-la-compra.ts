import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE «CARGAR FACTURA» SOBRE UNA COMPRA YA RECIBIDA (DDD:174; DEC-COM-212). Una pantalla (`/compras/[id]/cargar-factura`) y el enlace que la abre en la ficha de la compra «recibida sin facturar». El formulario es el mismo
 * bloque de factura de «Nueva compra» (sus textos y campos ya están declarados): el producto y la cantidad vienen precargados con lo recibido y el precio se escribe. La comprueba `test/web/ficha-de-factura-de-la-compra.test.ts`.
 * No crea acciones, permisos ni textos.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  /** Sin permiso el botón no se ofrece (denegar por defecto); el servidor vuelve a decidir al actuar. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeFacturaDeLaCompra = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  /** La acción que exige cada ruta. */
  accesos: Readonly<Record<string, ClaveAccion>>;
  botones: readonly BotonDeFicha[];
  estados: Readonly<Record<"SIN_PERMISO" | "ERROR", ClaveDeTexto>>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const YA_EXISTENTE: FuenteDeTexto = {
  decidio:
    "el dueño (22/12/2026: que se pueda cargar la factura sobre la compra, DEC-COM-212) y textos ya aprobados y en uso, que se reutilizan sin duplicar",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173 y 174; catálogo de textos",
};
const DE_LOS_AVISOS: FuenteDeTexto = {
  decidio:
    "el dueño (22/12/2026: los dos avisos, DEC-COM-212) y la redacción aceptada por el orquestador (fila 173, DEC-COM-220)",
  donde: "arquitectura/decisiones/registro/DEC-COM-220.json (todavía no está en Pedernal-docs)",
};
const USO = "apps/web/ui/plantillas/compras/factura-de-la-compra/";

export const FICHA_DE_FACTURA_DE_LA_COMPRA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/[id]/cargar-factura/page.tsx",
    "apps/web/app/s/app/acciones-de-factura-de-la-compra.ts",
    "apps/web/servidor/factura-de-la-compra.ts",
    "apps/web/ui/plantillas/compras/factura-de-la-compra/FormularioDeCargarLaFactura.cliente.tsx",
    "apps/web/ui/plantillas/compras/factura-de-la-compra/textos-de-factura-de-la-compra.ts",
    "apps/web/ui/plantillas/compras/rutas-de-compras.ts",
    "src/composicion/entradas-de-factura-de-la-compra.ts",
    "src/composicion/factura-de-la-compra-web.ts",
    "src/modulos/compras/casos-de-uso/lectura-de-avisos-de-la-factura.ts",
    "src/modulos/compras/consultas/avisos-de-la-factura.ts",
  ],
  rutas: ["/compras/[id]/cargar-factura"],
  accesos: { "/compras/[id]/cargar-factura": "comprobantes_de_proveedor.registrar" },
  botones: [
    {
      id: "cargar-la-factura",
      texto: "compras.factura.cargar_factura",
      hace: { envia: "comprobantes_de_proveedor.registrar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "enlace-a-cargar-la-factura",
      texto: "compras.factura.cargar_factura",
      hace: { navega: "/compras/[id]/cargar-factura" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { SIN_PERMISO: "compras.error.sin_permiso", ERROR: "compras.error.sin_permiso" },
  textos: {
    "compras.factura.cargar_factura": {
      usos: [
        `${USO}textos-de-factura-de-la-compra.ts`,
        "título, botón y enlace de la ficha de la compra",
      ],
      fuente: YA_EXISTENTE,
    },
    "compras.factura.aviso_mas_cantidad": {
      usos: ["aviso: se factura más de lo recibido; no frena"],
      fuente: DE_LOS_AVISOS,
    },
    "compras.factura.aviso_otro_precio": {
      usos: ["aviso: el precio no es el que cargó el stock; no frena"],
      fuente: DE_LOS_AVISOS,
    },
    "conexion.enviando": { usos: ["botón mientras se envía"], fuente: YA_EXISTENTE },
    "estado.reintentar": { usos: ["reintento de un envío incierto"], fuente: YA_EXISTENTE },
    "compras.error.sin_permiso": {
      usos: ["cualquier rechazo del servidor (el genérico, interfaz sobria)"],
      fuente: YA_EXISTENTE,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeFacturaDeLaCompra;
