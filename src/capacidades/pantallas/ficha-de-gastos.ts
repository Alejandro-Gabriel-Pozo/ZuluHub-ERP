import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LAS PANTALLAS DE «GASTOS» (DDD:174: toda pantalla nueva nace con ficha; Compras GS-2 y GS-3). Cuatro rutas: la lista (`/compras/gastos`, con el enlace «Nuevo gasto»), «Nuevo gasto» (`/compras/gastos/nuevo`: el
 * proveedor, el comprobante, un renglón por rubro, el reparto por sucursal y «Guardar»), la ficha de un gasto (`/compras/gastos/[id]`: «Ajustar imputación», «Anular» y el historial de imputación) y «Ajustar imputación»
 * (`/compras/gastos/[id]/ajustar`: el reparto nuevo, el motivo y el aviso de que no cambia el cargo, el IVA ni la deuda por sucursal). Solo quien mira, registra, ajusta o anula gastos (`gastos.ver`, `gastos.registrar`,
 * `gastos.ajustar_imputacion` y `gastos.anular`: gerente y administrador). La comprueba `test/web/ficha-de-gastos.test.ts` contra el catálogo de textos, el de permisos y la tabla del menú. No crea acciones ni permisos.
 * Previene: un botón o un texto que nadie aprobó, y una ruta o una fila de menú que se mueve sin que la ficha lo note.
 *
 * SIN MAQUETA (el diseño de Gastos y compra de servicios no trae una): la pantalla reutiliza lo ya aprobado y suma solo el inventario de textos §6 del diseño (DEC-COM-028):
 *  1. El comprobante es el bloque de la factura de «Nueva compra»: sus campos y textos son los mismos (cada dato registrado con el gasto como consumidor nuevo).
 *  Los rubros se cargan por importe (el neto de cada uno) o por porcentaje de un neto a repartir (DEC-COM-277); los netos los calcula el servidor.
 *  2. El reparto es una fila por sucursal (rotulada con su nombre) más «Sin sucursal (administración central)», cada una con «Porcentaje»: no hay botón de agregar sucursal; que los porcentajes sumen 100 lo decide
 *     el servidor, y si no, el motivo es «Los porcentajes tienen que sumar 100» (aceptado por el orquestador, DEC-COM-029, igual que «Agregar rubro»). Todo otro error sale con el genérico.
 *  3. El estado es «A pagar» o «Anulado» (el de Caja, ya aprobado). «Anular» (con el motivo de siempre) y «Ajustar imputación» son de GS-3 y se ofrecen solo con su permiso y con el gasto sin anular; pagar y «Pagar ahora» no están acá.
 *  4. El aviso de un gasto parecido (mismo proveedor, mismo total, 7 días o menos) no bloquea: aparece en la ficha del gasto recién guardado, con un enlace al primero.
 *  5. Sin `costos.ver` ningún importe llega a la pantalla; sin permiso o con un gasto fuera del alcance de la persona (para VER: TODAS o al menos una sucursal de su reparto vigente, DEC-COM-177; «sin sucursal» exige TODAS; para operar, todas las del reparto) todo sale con el genérico.
 *  6. El historial de imputación muestra la original y cada ajuste (quién, cuándo y por qué) y solo aparece si hubo algún ajuste.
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
  /** El error y la falta de permiso salen con el mensaje genérico aprobado (salvo la suma de porcentajes, que tiene el suyo). */
  estados: Readonly<Record<"ERROR" | "SIN_PERMISO", "GENERICO">>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DEL_REPARTO_EN_RUBROS: FuenteDeTexto = {
  decidio:
    "el dueño pidió repartir en rubros por importe o por porcentaje (29/12/2026); los rótulos los aceptó el orquestador",
  donde:
    "Pedernal-docs brief compras/00-estado-vigente.md; arquitectura/decisiones/registro/DEC-COM-277.json, DEC-COM-298.json y DEC-COM-296.json",
};
const DEL_DUENO_Y_DEL_ORQUESTADOR: FuenteDeTexto = {
  decidio:
    "el dueño (03/12/2026, diseño de Gastos y compra de servicios, relayado por el orquestador) y el orquestador por la delegación del 15/11/2026 (fila 173) para los textos de DEC-COM-028",
  donde:
    "Pedernal-docs 11-especificaciones/compras-gastos-y-servicios-diseno-2026-12-03.md §6 (inventario de textos); decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-COM-028.json",
};
const DEL_PERIODO: FuenteDeTexto = {
  decidio:
    "el dueño aprobó el 04/12/2026 «Período» y el aviso de la fecha de un mes anterior (el aviso con la redacción corregida por él); lo asentó el orquestador en DEC-COM-055",
  donde:
    "Pedernal-docs brief PR-PERIODO-1-periodo-de-la-compra-y-factura.md §6 (inventario de textos); arquitectura/decisiones/registro/DEC-COM-055.json",
};
const PENDIENTE_DEL_ORQUESTADOR: FuenteDeTexto = {
  decidio:
    "el dueño pidió el comportamiento (03/12/2026, prueba «porcentajes que suman 99: no se guarda y dice por qué»); el texto exacto lo aceptó el orquestador por la delegación del 15/11/2026 (fila 173) el 03/12/2026",
  donde:
    "Pedernal-docs brief PR-GS-2-registrar-un-gasto.md §8 (prueba del dueño, punto 4); arquitectura/decisiones/registro/DEC-COM-029.json",
};
const YA_EXISTENTE: FuenteDeTexto = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde:
    "Pedernal-docs, catálogo de textos aprobados (`caja.campo.sucursal`, `caja.estado.anulado` y `caja.accion.guardar`/`catalogo.accion.guardar` en los catálogos de Caja y Catálogo; `compras.factura.*` y `compras.compra.proveedor` de la maqueta `compra.html`; `compras.error.sin_permiso`, DEC-0937)",
};
const DEL_AJUSTE: FuenteDeTexto = {
  decidio:
    "el dueño (04/12/2026, «Sí al OK de GS-3»: el aviso, el permiso y las etiquetas) y el orquestador por la delegación del 15/11/2026 (fila 173) para los otros cuatro textos",
  donde:
    "Pedernal-docs brief PR-GS-3-ajuste-de-imputacion-anulacion-y-alcance.md §2.4 y TEXTOS; decisiones-del-dueno-2026-11.md fila 173; arquitectura/decisiones/registro/DEC-COM-035.json y DEC-COM-036.json",
};
const DE_LA_MARCA: FuenteDeTexto = {
  decidio:
    "el dueño (04/12/2026, respuesta «Sí» al brief GS-MARCA: los dos textos, que tocan dinero y permisos); el orquestador por la delegación del 15/11/2026 (fila 174) la ficha, que reutiliza textos ya aprobados",
  donde:
    "Pedernal-docs brief GS-MARCA («Esa salida ya tiene factura») §6; decisiones-del-dueno-2026-11.md filas 173 y 174; arquitectura/decisiones/registro/DEC-COM-065.json a DEC-COM-068.json",
};
const USO = "apps/web/ui/plantillas/compras/gastos/";

const DE_LA_DIFERENCIA: FuenteDeTexto = {
  decidio:
    "el dueño, 07/12/2026 (DEC-COM-175): la etiqueta «Motivo de la diferencia», obligatoria solo si la diferencia supera $ 1 por alícuota; maqueta `compras-motivo-de-la-diferencia.html` aprobada el 07/12/2026",
  donde:
    "Pedernal-docs, brief `PR-COM-02b-motivo-de-la-diferencia-en-pantalla.md` de Compras y maqueta `compras-motivo-de-la-diferencia.html` (10-ux-ui) (commit c430ba2); DEC-COM-175",
};

export const FICHA_DE_GASTOS = {
  archivos: [
    "apps/web/ui/plantillas/compras/CampoDelMotivoDeLaDiferencia.cliente.tsx",
    "apps/web/ui/plantillas/compras/modelo-del-motivo-de-la-diferencia.ts",
    "apps/web/app/s/app/(operacion)/compras/gastos/[id]/ajustar/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/gastos/[id]/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/gastos/nuevo/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/gastos/page.tsx",
    "apps/web/app/s/app/acciones-de-gastos.ts",
    "apps/web/servidor/gastos.ts",
    "apps/web/ui/plantillas/compras/gastos/AnularGasto.cliente.tsx",
    "apps/web/ui/plantillas/compras/gastos/BloqueDeGasto.cliente.tsx",
    "apps/web/ui/plantillas/compras/gastos/FormaDelReparto.tsx",
    "apps/web/ui/plantillas/compras/gastos/PantallaDeAjustarImputacion.cliente.tsx",
    "apps/web/ui/plantillas/compras/gastos/PantallaDeFichaDeGasto.tsx",
    "apps/web/ui/plantillas/compras/gastos/PantallaDeListaDeGastos.tsx",
    "apps/web/ui/plantillas/compras/gastos/PantallaDeNuevoGasto.cliente.tsx",
    "apps/web/ui/plantillas/compras/gastos/SalidasDelGasto.cliente.tsx",
    "apps/web/ui/plantillas/compras/gastos/modelo-de-ajuste.ts",
    "apps/web/ui/plantillas/compras/gastos/modelo-de-gastos.ts",
    "apps/web/ui/plantillas/compras/gastos/modelo-de-nuevo-gasto.ts",
    "apps/web/ui/plantillas/compras/gastos/textos-de-gastos.ts",
    "src/composicion/entradas-de-gastos.ts",
    "src/composicion/entradas-de-salidas-de-un-gasto.ts",
    "src/composicion/gastos-web.ts",
    "src/composicion/salidas-de-un-gasto-web.ts",
  ],
  rutas: [
    "/compras/gastos",
    "/compras/gastos/nuevo",
    "/compras/gastos/[id]",
    "/compras/gastos/[id]/ajustar",
  ],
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
    {
      id: "ajustar-imputacion",
      texto: "compras.gasto.ajustar_imputacion",
      hace: { navega: "/compras/gastos/[id]/ajustar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "guardar-ajuste",
      texto: "catalogo.accion.guardar",
      hace: { envia: "gastos.ajustar_imputacion" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-gasto",
      texto: "ventas.ticket.anular",
      hace: { envia: "gastos.anular" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "marcar-salida-con-factura",
      texto: "compras.salida.marcar_con_factura",
      hace: { envia: "gastos.registrar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "anular-marca-de-salida",
      texto: "ventas.ticket.anular",
      hace: { envia: "gastos.anular" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "compras.factura.motivo_de_la_diferencia": {
      usos: [
        "el campo del motivo, debajo del total que dice el papel de la factura del gasto, solo cuando el servidor dice que la diferencia pasa de $ 1 por alícuota o rechazó al guardar",
      ],
      fuente: DE_LA_DIFERENCIA,
    },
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
    "compras.gasto.repartir_por": {
      usos: [`${USO}textos-de-gastos.ts`, "selector de cómo se reparte el gasto entre rubros"],
      fuente: DEL_REPARTO_EN_RUBROS,
    },
    "ventas.cobro.importe": {
      usos: [`${USO}textos-de-gastos.ts`, "opción «por importe» del selector del reparto"],
      fuente: DEL_REPARTO_EN_RUBROS,
    },
    "compras.gasto.neto_a_repartir": {
      usos: [`${USO}textos-de-gastos.ts`, "el neto del gasto que se reparte por porcentaje"],
      fuente: DEL_REPARTO_EN_RUBROS,
    },
    "compras.gasto.rubro_sin_importe": {
      usos: ["el reparto por porcentaje cuando a un rubro le quedaría $ 0,00 (junto a los rubros)"],
      fuente: DEL_REPARTO_EN_RUBROS,
    },
    "compras.gasto.sin_sucursal": {
      usos: [`${USO}textos-de-gastos.ts`, "fila del reparto y de la imputación sin sucursal"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.gasto.periodo": {
      usos: [`${USO}textos-de-gastos.ts`, "campo opcional del alta y dato de la ficha"],
      fuente: DEL_DUENO_Y_DEL_ORQUESTADOR,
    },
    "compras.factura.aviso_periodo_tardio": {
      usos: [
        "aviso debajo del período del alta cuando la fecha de la factura es de un mes anterior; no bloquea (texto de la factura de «Nueva compra»)",
      ],
      fuente: DEL_PERIODO,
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
    "compras.gasto.ajustar_imputacion": {
      usos: [`${USO}textos-de-gastos.ts`, "enlace de la ficha y título de la pantalla del ajuste"],
      fuente: DEL_AJUSTE,
    },
    "compras.gasto.motivo_del_ajuste": {
      usos: [`${USO}textos-de-gastos.ts`, "campo obligatorio del ajuste"],
      fuente: DEL_AJUSTE,
    },
    "compras.gasto.ajuste_no_cambia_deuda": {
      usos: [`${USO}textos-de-gastos.ts`, "aviso de la pantalla del ajuste"],
      fuente: DEL_AJUSTE,
    },
    "compras.gasto.historial_de_imputacion": {
      usos: [
        `${USO}textos-de-gastos.ts`,
        "sección de la ficha con la imputación original y cada ajuste",
      ],
      fuente: DEL_AJUSTE,
    },
    "compras.gasto.aviso_salida_de_caja": {
      usos: [
        `${USO}textos-de-gastos.ts`,
        "aviso de la ficha del gasto con las salidas de Caja del mismo importe en la misma sucursal (no bloquea; solo con gastos.registrar)",
      ],
      fuente: DE_LA_MARCA,
    },
    "compras.salida.marcar_con_factura": {
      usos: [
        `${USO}textos-de-gastos.ts`,
        "botón y título de la hoja que marca una salida con su gasto, y rótulo de la lista de salidas marcadas",
      ],
      fuente: DE_LA_MARCA,
    },
    "compras.gasto.imputacion_cambio": {
      usos: ["el ajuste cuya imputación cambió mientras se la miraba (`IMPUTACION_CAMBIO`)"],
      fuente: DEL_AJUSTE,
    },
    "ventas.ticket.anular": {
      usos: [`${USO}textos-de-gastos.ts`, "botón y confirmación de anular un gasto"],
      fuente: YA_EXISTENTE,
    },
    "ventas.ticket.motivo": {
      usos: [
        `${USO}textos-de-gastos.ts`,
        "campo del motivo de anular y rótulo del motivo de un gasto anulado",
      ],
      fuente: YA_EXISTENTE,
    },
    "catalogo.accion.cancelar": {
      usos: [`${USO}textos-de-gastos.ts`, "«Cancelar» de la hoja de anular"],
      fuente: YA_EXISTENTE,
    },
    "vidriera.producto.cerrar": {
      usos: [`${USO}textos-de-gastos.ts`, "«Cerrar» de la hoja de anular"],
      fuente: YA_EXISTENTE,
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
