import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE «DIFERENCIAS DE COMPRA» (DDD:174). La lista (`/compras/diferencias`) con su filtro por estado y las hojas «Resolver» y «Cambiar lo pedido», y la pantalla de una (`/compras/diferencias/[id]`) con «Vincular documento». La comprueba `test/web/ficha-de-diferencias.test.ts`. No crea acciones ni permisos.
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

export type FichaDeDiferencias = Readonly<{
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
    "el dueño (06/12/2026, las resoluciones de una diferencia; DEC-COM-172, los vínculos) y el orquestador por la delegación de la fila 173 (textos nuevos y reutilización de aprobados), 23/12/2026",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md filas 173 y 174; DEC-COM-224 y DEC-COM-225",
};
const USO = "apps/web/ui/plantillas/compras/diferencias/textos-de-diferencias.ts";
const texto = (para: string): TextoDeFicha => ({ usos: [USO, para], fuente: APROBADO });

export const FICHA_DE_DIFERENCIAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/compras/diferencias/page.tsx",
    "apps/web/app/s/app/(operacion)/compras/diferencias/[id]/page.tsx",
    "apps/web/ui/plantillas/compras/diferencias/HojaDeCambiarLoPedido.cliente.tsx",
    "apps/web/ui/plantillas/compras/diferencias/FormularioDeVincularDocumento.cliente.tsx",
    "apps/web/app/s/app/acciones-de-diferencias.ts",
    "apps/web/servidor/diferencias.ts",
    "apps/web/ui/plantillas/compras/diferencias/PantallaDeListaDeDiferencias.tsx",
    "apps/web/ui/plantillas/compras/diferencias/HojaDeResolverDiferencia.cliente.tsx",
    "apps/web/ui/plantillas/compras/diferencias/modelo-de-diferencias.ts",
    USO,
    "src/composicion/diferencias-web.ts",
  ],
  rutas: ["/compras/diferencias", "/compras/diferencias/[id]"],
  titulo: "roles.accion.diferencias_de_compra.ver",
  acceso: "diferencias_de_compra.ver",
  botones: [
    {
      id: "resolver",
      texto: "roles.accion.diferencias_de_compra.resolver",
      hace: { envia: "diferencias_de_compra.resolver" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "vincular",
      texto: "compras.diferencia.vincular_documento",
      hace: { envia: "diferencias_de_compra.resolver" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cambiar",
      texto: "compras.diferencia.cambiar_lo_pedido",
      hace: { envia: "diferencias_de_compra.resolver" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "roles.accion.diferencias_de_compra.ver": texto("título y fila del menú"),
    "roles.accion.diferencias_de_compra.resolver": texto(
      "botón, título de la hoja y rótulo de qué se hace",
    ),
    "ventas.ticket.motivo": texto("rótulo del motivo"),
    "catalogo.dato.sin_elegir": texto("opción vacía"),
    "catalogo.accion.cancelar": texto("salir sin resolver"),
    "vidriera.producto.cerrar": texto("nombre accesible del cierre de la hoja"),
    "catalogo.lista.sin_resultados": texto("lista vacía"),
    "fiscal.pantalla.listado_pagina_siguiente": texto("paginado"),
    "compras.conciliacion.facturado": texto("precio facturado"),
    "compras.conciliacion.recibido": texto("precio de referencia de la recepción"),
    "compras.orden.pedido": texto("precio de referencia de la orden"),
    "caja.estado.abierta": texto("estado"),
    "compras.orden.anulada": texto("estado"),
    "compras.diferencia.esperando_documento": texto("estado"),
    "compras.diferencia.resuelta": texto("estado"),
    "compras.diferencia.cantidad_distinta": texto("tipo"),
    "compras.diferencia.precio_distinto": texto("tipo"),
    "compras.diferencia.se_acepta": texto("qué se hace"),
    "compras.diferencia.nota_de_credito": texto("qué se hace"),
    "compras.diferencia.nota_de_debito": texto("qué se hace"),
    "compras.diferencia.devolucion": texto("qué se hace"),
    "compras.diferencia.factura_complementaria": texto("qué se hace"),
    "compras.diferencia.la_corrige_el_proveedor": texto("qué se hace"),
    "compras.diferencia.vincular_documento": texto("enlace, rótulo del selector y botón"),
    "compras.diferencia.cambiar_lo_pedido": texto("botón, título y rótulo"),
    "compras.diferencia.cubierto": texto("lo ya cubierto"),
    "compras.diferencia.falta": texto("lo que falta cubrir"),
    "compras.compra.cantidad": texto("cantidad que le queda a una devolución"),
    "compras.error.sin_permiso": texto("cualquier rechazo del servidor (el genérico)"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeDiferencias;
