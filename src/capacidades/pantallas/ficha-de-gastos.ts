import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS PANTALLAS DE «GASTOS» (DDD:174: toda pantalla nueva nace con ficha; Compras GS-2). Tres rutas: la lista (`/compras/gastos`, con el enlace «Nuevo gasto»), «Nuevo gasto» (`/compras/gastos/nuevo`: el
 * proveedor, el comprobante, un renglón por rubro, el reparto por sucursal y «Guardar») y la ficha de un gasto (`/compras/gastos/[id]`, solo lectura). Solo quien mira o registra gastos (`gastos.ver` y `gastos.registrar`:
 * gerente y administrador). La comprueba `test/web/ficha-de-gastos.test.ts` contra el catálogo de textos, el de permisos y la tabla del menú. No crea acciones ni permisos.
 * Previene: un botón o un texto que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 *
 * SIN MAQUETA (el diseño de Gastos y compra de servicios no trae una): la pantalla reutiliza lo ya aprobado y suma solo el inventario de textos §6 del diseño (DEC-COM-028):
 *  1. El comprobante es el bloque de la factura de «Nueva compra»: sus campos y textos son los mismos (cada dato registrado con el gasto como consumidor nuevo).
 *  2. El reparto es una fila por sucursal (rotulada con su nombre) más «Sin sucursal (administración central)», cada una con «Porcentaje»: no hay botón de agregar sucursal; que los porcentajes sumen 100 lo decide
 *     el servidor, y si no, el motivo es «Los porcentajes tienen que sumar 100» (PENDIENTE de OK del orquestador, DEC-COM-029, igual que «Agregar rubro»). Todo otro error sale con el genérico.
 *  3. El estado es «A pagar» o «Anulado» (el de Caja, ya aprobado). Pagar, «Pagar ahora» y anular son de GS-3: esta pantalla no los trae.
 *  4. El aviso de un gasto parecido (mismo proveedor, mismo total, 7 días o menos) no bloquea: aparece en la ficha del gasto recién guardado, con un enlace al primero.
 *  5. Sin `costos.ver` ningún importe llega a la pantalla; sin permiso o con alcance acotado a una sola sucursal (hasta GS-3) todo sale con el genérico.
 */

type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace:
    Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }> | Readonly<{ local: string }>;
  /** El botón apagado o ausente es solo una ayuda: decide el servidor. */
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeGastos = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  /** La acción que exige la lectura de la lista y la fila del menú. */
  acceso: ClaveAccion;
  botones: readonly BotonDeFicha[];
  /** El error y la falta de permiso salen con el mensaje genérico aprobado (salvo la suma de porcentajes, que tiene el suyo pendiente). */
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DEL_DUENO_Y_DEL_ORQUESTADOR: FuenteDeTexto = {
  decidio:
    "el dueño (03/12/2026, diseño de Gastos y compra de servicios, relayado por el orquestador) y el orquestador por la delegación del 15/11/2026 (fila 173) para los textos de DEC-COM-028",
  donde:
    "Pedernal-docs 11-especificaciones/compras-gastos-y-servicios-diseno-2026-12-03.md §6 (inventario de textos); decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-COM-028.json",
};
const PENDIENTE_DEL_ORQUESTADOR: FuenteDeTexto = {
  decidio:
    "el dueño pidió el comportamiento (03/12/2026, prueba «porcentajes que suman 99: no se guarda y dice por qué»); el texto exacto espera el OK del orquestador (plantilla enviada el 03/12/2026)",
  donde:
    "Pedernal-docs brief PR-GS-2-registrar-un-gasto.md §8 (prueba del dueño, punto 4); arquitectura/decisiones/registro/DEC-COM-029.json (PENDIENTE_DE_OK)",
};
const YA_EXISTENTE: FuenteDeTexto = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (`caja.campo.sucursal`, `caja.estado.anulado` y `caja.accion.guardar`/`catalogo.accion.guardar` en los catálogos de Caja y Catálogo; `compras.factura.*` y `compras.compra.proveedor` de la maqueta `compra.html`; `compras.error.sin_permiso`, DEC-0937)",
};
const USO = "apps/web/ui/plantillas/compras/gastos/";

export const FICHA_DE_GASTOS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/gastos/[id]/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/gastos/nuevo/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/gastos/page.tsx",
    "apps/web/app/s/app/acciones-de-gastos.ts",
    "apps/web/servidor/gastos.ts",
    "apps/web/ui/plantillas/compras/gastos/BloqueDeGasto.cliente.tsx",
    "apps/web/ui/plantillas/compras/gastos/PantallaDeFichaDeGasto.tsx",
    "apps/web/ui/plantillas/compras/gastos/PantallaDeListaDeGastos.tsx",
    "apps/web/ui/plantillas/compras/gastos/PantallaDeNuevoGasto.cliente.tsx",
    "apps/web/ui/plantillas/compras/gastos/modelo-de-gastos.ts",
    "apps/web/ui/plantillas/compras/gastos/modelo-de-nuevo-gasto.ts",
    "apps/web/ui/plantillas/compras/gastos/textos-de-gastos.ts",
    "src/composicion/entradas-de-gastos.ts",
    "src/composicion/gastos-web.ts",
  ],
  rutas: ["/compras/gastos", "/compras/gastos/nuevo", "/compras/gastos/[id]"],
  titulo: "compras.gasto.titulo_lista",
  acceso: "gastos.ver",
  botones: [
    {
      id: "nuevo-gasto",
      texto: "compras.gasto.nuevo",
      hace: { navega: "/compras/gastos/nuevo" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar-gasto",
      texto: "catalogo.accion.guardar",
      hace: { envia: "gastos.registrar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "agregar-rubro",
      texto: "compras.gasto.agregar_rubro",
      hace: { local: "suma otro renglón por rubro al gasto que se está cargando" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "compras.gasto.titulo_lista": {
      usos: [`${USO}textos-de-gastos.ts`, "título de la lista y de la ficha, y fila del menú"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto.nuevo": {
      usos: [`${USO}textos-de-gastos.ts`, "enlace de la lista y título de la pantalla de alta"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto.rubro": {
      usos: [
        `${USO}textos-de-gastos.ts`,
        "campo de cada renglón y rótulo de la lista de renglones",
      ],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto.porcentaje": {
      usos: [
        `${USO}textos-de-gastos.ts`,
        "título del reparto y rótulo de la imputación en la ficha",
      ],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto.sin_sucursal": {
      usos: [`${USO}textos-de-gastos.ts`, "fila del reparto y de la imputación sin sucursal"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto.periodo": {
      usos: [`${USO}textos-de-gastos.ts`, "campo opcional del alta y dato de la ficha"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto.a_pagar": {
      usos: [`${USO}textos-de-gastos.ts`, "estado de un gasto registrado"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto.aviso_repetido": {
      usos: [
        `${USO}textos-de-gastos.ts`,
        "aviso de la ficha del gasto recién guardado (no bloquea)",
      ],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto.agregar_rubro": {
      usos: [`${USO}textos-de-gastos.ts`, "botón que suma otro renglón por rubro"],
      fuente: PENDIENTE_DEL_ORQUESTADOR,
    },
    "compras.gasto.suma_de_porcentajes": {
      usos: ["el alta de un gasto cuya imputación no suma 100 (`IMPUTACION_INVALIDA`)"],
      fuente: PENDIENTE_DEL_ORQUESTADOR,
    },
    "caja.campo.sucursal": {
      usos: [`${USO}textos-de-gastos.ts`, "rótulo de sucursal"],
      fuente: YA_EXISTENTE,
    },
    "caja.estado.anulado": {
      usos: [`${USO}textos-de-gastos.ts`, "estado de un gasto anulado"],
      fuente: YA_EXISTENTE,
    },
    "catalogo.accion.guardar": {
      usos: [`${USO}textos-de-gastos.ts`, "botón «Guardar» del alta"],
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
} as const satisfies FichaDeGastos;
