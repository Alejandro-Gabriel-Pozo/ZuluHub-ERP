import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS TOLERANCIAS DE COMPRAS (DDD:174). Una pantalla (`/compras/diferencias/tolerancias`) a la que se llega desde las diferencias. La comprueba `test/web/ficha-de-tolerancias-de-compras.test.ts`. No crea acciones ni permisos.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  /** El botón ausente es solo una ayuda: decide el servidor. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeToleranciasDeCompras = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  /** La acción que exige la fila del menú y la lectura. */
  acceso: ClaveAccion;
  botones: readonly BotonDeFicha[];
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const APROBADO: FuenteDeTexto = {
  decidio:
    "el dueño (14 y 16/11/2026, las tolerancias) y el orquestador por la delegación de la fila 173 (rótulos nuevos y reutilización de aprobados), 23/12/2026",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-COM-226",
};
const USO = "apps/web/ui/plantillas/compras/diferencias/textos-de-tolerancias.ts";
const texto = (para: string): TextoDeFicha => ({ usos: [USO, para], fuente: APROBADO });

export const FICHA_DE_TOLERANCIAS_DE_COMPRAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/diferencias/tolerancias/page.tsx",
    "apps/web/app/s/app/acciones-de-tolerancias-de-compras.ts",
    "apps/web/servidor/tolerancias-de-compras.ts",
    "apps/web/ui/plantillas/compras/diferencias/FormularioDeTolerancias.cliente.tsx",
    USO,
    "src/composicion/tolerancias-de-compras-web.ts",
  ],
  rutas: ["/compras/diferencias/tolerancias"],
  titulo: "roles.accion.compras.configurar_tolerancias",
  acceso: "diferencias_de_compra.ver",
  botones: [
    {
      id: "guardar",
      texto: "catalogo.accion.guardar",
      hace: { envia: "compras.configurar_tolerancias" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "roles.accion.compras.configurar_tolerancias": texto("título y enlace"),
    "roles.accion.diferencias_de_compra.ver": texto("enlace de vuelta"),
    "compras.tolerancia.cantidad": texto("rótulo"),
    "compras.tolerancia.precio": texto("rótulo"),
    "compras.tolerancia.importe": texto("rótulo"),
    "compras.tolerancia.recepcion": texto("rótulo"),
    "catalogo.accion.guardar": texto("guardar"),
    "compras.error.sin_permiso": texto("cualquier rechazo del servidor (el genérico)"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeToleranciasDeCompras;
