import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LA PANTALLA «RUBROS DE GASTO» (DDD:174: toda pantalla nueva nace con ficha; Compras GS-1). Una ruta (`/compras/rubros-de-gasto`): un campo con el nombre de un rubro nuevo y «Guardar», y debajo
 * la lista de los rubros de la empresa; cada rubro activo con «Desactivar», cada desactivado con la marca «Desactivado» y sin botón. Solo quien administra los rubros (`rubros_de_gasto.administrar`: gerente y
 * administrador). La comprueba `test/web/ficha-de-rubros-de-gasto.test.ts` contra el catálogo de textos, el de permisos y la tabla del menú. No crea acciones ni permisos.
 * Previene: un botón o un texto que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 *
 * SIN MAQUETA (el diseño de Gastos y compra de servicios no trae una): la pantalla es lo mínimo que pide el alcance de GS-1 y no suma ningún texto fuera de los cuatro aceptados:
 *  1. El campo del nombre se rotula con «Nuevo rubro» y el botón de alta es el «Guardar» que ya existe; no hay un botón «Nuevo rubro» aparte ni una pantalla de alta.
 *  2. Un rubro desactivado se muestra con la marca «Desactivado» que ya existe (`caja.estado.desactivado`) y sin botón: no hay «Reactivar» (no hay texto aprobado; queda en preguntas pendientes).
 *  3. El código contable del rubro (texto libre opcional) todavía no tiene campo en la pantalla: no hay texto aprobado para rotularlo (pregunta pendiente).
 *  4. Todo error que no sea el nombre repetido (permiso, versión vieja, nombre inválido) sale con el genérico aprobado.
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

export type FichaDeRubrosDeGasto = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  /** La acción que exige la lectura de la pantalla y la fila del menú. */
  acceso: ClaveAccion;
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado (salvo el nombre repetido, que tiene el suyo). */
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DEL_DUENO_Y_DEL_ORQUESTADOR: FuenteDeTexto = {
  decidio:
    "el dueño (03/12/2026, diseño de Gastos y compra de servicios, relayado por el orquestador) y el orquestador por la delegación del 15/11/2026 (fila 173) para los cuatro textos de DEC-COM-026",
  donde:
    "Pedernal-docs 11-especificaciones/compras-gastos-y-servicios-diseno-2026-12-03.md §3 y §6 (inventario de textos); decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-COM-026.json",
};
const YA_EXISTENTE: FuenteDeTexto = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (`caja.accion.guardar` y `caja.estado.desactivado` en src/capacidades/vocabulario/catalogo-caja.ts; `compras.error.sin_permiso`, DEC-0937)",
};
const USO = "apps/web/ui/plantillas/compras/rubros/";

export const FICHA_DE_RUBROS_DE_GASTO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/rubros-de-gasto/page.tsx",
    "apps/web/app/s/app/acciones-de-rubros-de-gasto.ts",
    "apps/web/servidor/rubros-de-gasto.ts",
    "apps/web/ui/plantillas/compras/rubros/FormularioDeDesactivarRubro.cliente.tsx",
    "apps/web/ui/plantillas/compras/rubros/FormularioDeNuevoRubro.cliente.tsx",
    "apps/web/ui/plantillas/compras/rubros/PantallaDeRubrosDeGasto.tsx",
    "apps/web/ui/plantillas/compras/rubros/modelo-de-rubros-de-gasto.ts",
    "apps/web/ui/plantillas/compras/rubros/textos-de-rubros-de-gasto.ts",
    "src/composicion/entradas-de-rubros-de-gasto.ts",
    "src/composicion/rubros-de-gasto-web.ts",
  ],
  rutas: ["/compras/rubros-de-gasto"],
  titulo: "compras.rubro.titulo",
  acceso: "rubros_de_gasto.administrar",
  botones: [
    {
      id: "guardar-rubro",
      texto: "caja.accion.guardar",
      hace: { envia: "rubros_de_gasto.administrar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "desactivar-rubro",
      texto: "compras.rubro.desactivar",
      hace: { envia: "rubros_de_gasto.administrar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "compras.rubro.titulo": {
      usos: [`${USO}textos-de-rubros-de-gasto.ts`, "título de la pantalla y fila del menú"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.rubro.nuevo": {
      usos: [`${USO}textos-de-rubros-de-gasto.ts`, "rótulo del campo del nombre de un rubro nuevo"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.rubro.desactivar": {
      usos: [`${USO}textos-de-rubros-de-gasto.ts`, "botón de cada rubro activo"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.rubro.ya_existe": {
      usos: ["el alta de un rubro cuyo nombre ya está en uso (`RUBRO_DE_GASTO_YA_EXISTE`)"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "caja.accion.guardar": {
      usos: [`${USO}textos-de-rubros-de-gasto.ts`, "botón «Guardar» del alta"],
      fuente: YA_EXISTENTE,
    },
    "caja.estado.desactivado": {
      usos: [`${USO}textos-de-rubros-de-gasto.ts`, "marca de un rubro desactivado"],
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
} as const satisfies FichaDeRubrosDeGasto;
