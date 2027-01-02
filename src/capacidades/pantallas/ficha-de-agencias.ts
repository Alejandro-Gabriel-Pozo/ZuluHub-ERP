import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LAS FICHAS DE «AGENCIAS» Y «LIQUIDACIONES DE AGENCIAS» (DDD:174; DEC-RES-221) y el bloque «Agencia» de la reserva. Textos: DEC-PAN-240 (SUPUESTO, corregidos por Diseño 2 y aceptados por el orquestador).
 * `/agencias`: la lista con la comisión, si está de baja y cuántas habitaciones faltan liquidar; con `agencias.gestionar`, el alta, cambiar la comisión y dar de baja o reactivar.
 * `/agencias/liquidaciones`: elegir la agencia; con `agencias.liquidar`, tildar habitaciones que salieron y anotar lo acordado (no registra ningún pago); historial, y con `agencias.anular_liquidacion`, anular.
 * Bloque en `/reservas/reserva` (solo con el módulo y `agencias.asignar`): poner y quitar la agencia; porcentaje y comisión estimada solo con `agencias.ver`.
 * Previene: una ruta o un botón que nadie aprobó. La comprueba `test/web/ficha-de-agencias.test.ts` contra el catálogo de permisos y el menú. No crea acciones ni permisos.
 */
const UI = "apps/web/ui/plantillas/agencias/";
const PAGINAS = "apps/web/app/s/app/(operacion)/agencias/";

export type FichaDeAgencias = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  acceso: ClaveAccion;
  botones: readonly Readonly<{ id: string; texto: ClaveDeTexto; envia: ClaveAccion }>[];
}>;

export const FICHA_DE_AGENCIAS: FichaDeAgencias = {
  archivos: [
    `${PAGINAS}page.tsx`,
    `${UI}PantallaDeAgencias.tsx`,
    `${UI}FormularioDeAgencia.cliente.tsx`,
    `${UI}BloqueDeAgencia.cliente.tsx`,
    "apps/web/servidor/bloque-de-agencia.tsx",
    "apps/web/servidor/agencias.ts",
    "apps/web/app/s/app/acciones-de-agencias.ts",
    "src/composicion/agencias-web.ts",
  ],
  rutas: ["/agencias"],
  titulo: "agencias.titulo",
  acceso: "agencias.ver",
  botones: [
    { id: "guardar-agencia", texto: "agencias.guardar", envia: "agencias.gestionar" },
    { id: "dar-de-baja", texto: "agencias.dar_de_baja", envia: "agencias.gestionar" },
    { id: "reactivar", texto: "agencias.reactivar", envia: "agencias.gestionar" },
    { id: "poner-agencia", texto: "agencias.bloque.poner", envia: "agencias.asignar" },
    { id: "quitar-agencia", texto: "agencias.bloque.quitar", envia: "agencias.asignar" },
  ],
};

export const FICHA_DE_LIQUIDACIONES_DE_AGENCIAS: FichaDeAgencias = {
  archivos: [
    `${PAGINAS}liquidaciones/page.tsx`,
    `${UI}PantallaDeLiquidaciones.tsx`,
    `${UI}Liquidar.cliente.tsx`,
    `${UI}Historial.cliente.tsx`,
  ],
  rutas: ["/agencias/liquidaciones"],
  titulo: "agencias.liquidaciones.titulo",
  acceso: "agencias.ver",
  botones: [
    { id: "liquidar", texto: "agencias.liquidar", envia: "agencias.liquidar" },
    { id: "anular", texto: "agencias.anular", envia: "agencias.anular_liquidacion" },
  ],
};
