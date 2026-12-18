import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  direccionDeEmitir,
  direccionDePendientes,
  direccionDelDetalle,
  direccionDelListado,
  type FiltrosDelListado,
} from "./filtros-del-listado";
import {
  formatearFecha,
  formatearImporte,
  formatearPuntoDeVenta,
} from "../../patrones/formato-fiscal";
import {
  anulacionDe,
  documentoDe,
  estadoDe,
  nombreDe,
  type EstadoArmado,
  type EstadoVisible,
  type TipoDeDocumentoVisible,
  type TipoVisible,
} from "./modelo-del-detalle";

/**
 * El modelo de vista del listado de comprobantes (contrato de la pantalla 1): de lo que entrega la consulta, TODO lo que se ve y
 * NADA más. Puro: sin React ni servidor. Es una lista blanca a propósito: el origen (D-33), el ambiente, la cantidad y el total
 * del resultado (D-32) no están en el modelo, así que no pueden aparecer.
 * Previene: mostrar un dato que el dueño no aprobó. El formato (estados, nombre del comprobante, documento, importes y fechas) es
 * el del detalle: está en un solo lugar. Chequeo: `test/web/listado-modelo.test.ts` y `test/web/listado-contrato.test.ts`.
 */

/** Lo que el listado necesita de `ResumenDeComprobante`: un subconjunto estructural (la UI no importa los módulos). */
export type ResumenParaMostrar = Readonly<{
  id: string;
  tipo: TipoVisible;
  numero: string | null;
  /** El número del punto de venta como dato; los 5 dígitos los pone la pantalla. */
  puntoDeVentaNumero: number;
  fecha: string;
  receptorNombre: string | null;
  receptorDocumento:
    | Readonly<{ tipo: TipoDeDocumentoVisible; numero: string }>
    | Readonly<{ tipo: "SIN_IDENTIFICAR" }>;
  total: string;
  estado: EstadoVisible;
  acreditacion: "NINGUNA" | "PARCIAL" | "TOTAL" | null;
}>;

export type PaginaParaMostrar = Readonly<{
  items: readonly ResumenParaMostrar[];
  /** La clave de la página que sigue (`despues` en la dirección); `null` en la última. */
  siguiente: string | null;
}>;

export type FilaArmada = Readonly<{
  id: string;
  /** El enlace al detalle: tocar la fila lo abre. */
  href: string;
  /** «Factura B 00001-00001234»; sin número («Factura A») mientras no está autorizada. */
  comprobante: string;
  fecha: string;
  cliente: string;
  /** «CUIT 30-71234567-8»; «—» si el cliente no está identificado. */
  documento: string;
  /** «00001»: el punto de venta en cinco dígitos (columna de la tabla de escritorio; la tarjeta del celular no lo lleva: D-53). */
  puntoDeVenta: string;
  total: string;
  estado: EstadoArmado;
  /** «Anulación parcial» o «Anulación total»; `null` si no hay. */
  anulacion: string | null;
  /** El nombre de la sucursal en la que se emitió: solo el listado de un cliente, que junta varias, la lleva (el de una sucursal ya la tiene en su encabezado). */
  sucursal?: string;
}>;

export type ListadoArmado = Readonly<{
  filas: readonly FilaArmada[];
  /** El texto de «no hay comprobantes»; `null` si hay filas. */
  vacio: string | null;
  siguiente: Readonly<{ href: string; texto: string }> | null;
  columnas: Readonly<{
    fecha: string;
    comprobante: string;
    cliente: string;
    documento: string;
    puntoDeVenta: string;
    total: string;
    estado: string;
    /** Solo con filas que llevan `sucursal`. */
    sucursal?: string;
  }>;
}>;

function filaDe(d: DiccionarioResuelto, r: ResumenParaMostrar): FilaArmada {
  return {
    id: r.id,
    href: direccionDelDetalle(r.id),
    comprobante: nombreDe(d, r.tipo, r.numero),
    fecha: formatearFecha(r.fecha),
    // Sin nombre, «Consumidor final» (contrato, D-24: el cliente se carga a mano o es «Consumidor final»).
    cliente: r.receptorNombre ?? texto(d, "fiscal.pantalla.consumidor_final"),
    documento:
      documentoDe(d, r.receptorDocumento) ?? texto(d, "fiscal.pantalla.listado_sin_documento"),
    puntoDeVenta: formatearPuntoDeVenta(r.puntoDeVentaNumero),
    total: formatearImporte(r.total),
    estado: estadoDe(d, r.estado),
    anulacion: anulacionDe(d, r.estado, r.acreditacion),
  };
}

export function armarElListado(
  pagina: PaginaParaMostrar,
  filtros: FiltrosDelListado,
  d: DiccionarioResuelto = {},
): ListadoArmado {
  return {
    filas: pagina.items.map((r) => filaDe(d, r)),
    vacio: pagina.items.length === 0 ? texto(d, "fiscal.pantalla.listado_vacio") : null,
    siguiente:
      pagina.siguiente === null
        ? null
        : {
            href: direccionDelListado(filtros, pagina.siguiente),
            texto: texto(d, "fiscal.pantalla.listado_pagina_siguiente"),
          },
    columnas: {
      fecha: texto(d, "fiscal.pantalla.rotulo_fecha"),
      comprobante: texto(d, "fiscal.pantalla.listado_rotulo_comprobante"),
      cliente: texto(d, "fiscal.pantalla.rotulo_cliente"),
      documento: texto(d, "fiscal.pantalla.listado_rotulo_documento"),
      puntoDeVenta: texto(d, "fiscal.pantalla.rotulo_punto_de_venta"),
      total: texto(d, "fiscal.pantalla.rotulo_total"),
      estado: texto(d, "fiscal.pantalla.listado_rotulo_estado"),
    },
  };
}

export type SucursalParaMostrar = Readonly<{ id: string; nombre: string; activa: boolean }>;

/** La elección de sucursal con sus textos resueltos (un componente de cliente no arma textos). */
export type EleccionDeSucursalArmada = Readonly<{
  rotulo: string;
  aplicar: string;
  /** Lo que dice el botón mientras envía. */
  enviando: string;
  /** La opción en blanco mientras no hay una elegida (el texto que ya tiene el selector de sucursal del catálogo base). */
  elegir: string;
  /** La invitación a elegir; solo cuando todavía no hay una elegida (D-36). */
  invitacion: string | null;
  elegida: string;
  opciones: readonly Readonly<{ valor: string; etiqueta: string }>[];
}>;

/**
 * El selector de sucursal. Con una sola ABIERTA, que el servidor ya tomó, no hay nada que elegir (D-36: «si hay una sola, se elige
 * sola»): `null`. Una sola CERRADA no se toma sola (solo cuentan las abiertas): ahí sí se muestra, para elegirla, y se sigue
 * mostrando una vez elegida para que la marca «Cerrada» no se pierda (D-37: «aparece marcada como cerrada», dueño, 2026-10-28). `elegida` es la sucursal con la que está trabajando el listado (`""` si ninguna): la
 * invitación a elegir va solo en ese caso.
 */
export function armarLaEleccionDeSucursal(
  sucursales: readonly SucursalParaMostrar[],
  elegida: string,
  d: DiccionarioResuelto = {},
  /** Al ingresar (pantalla «Elegir sucursal»): el botón dice «Continuar» y no hay invitación. Por defecto, el del listado. */
  alIngresar = false,
): EleccionDeSucursalArmada | null {
  // Una sola ABIERTA y ya en uso: nada que elegir. Una sola CERRADA sigue mostrándose: el selector es lo que lleva la marca «Cerrada» (D-37).
  if (sucursales.length === 0) return null;
  const [unica] = sucursales;
  if (sucursales.length === 1 && unica?.activa === true && elegida !== "") return null;
  return {
    rotulo: texto(d, "fiscal.pantalla.listado_rotulo_sucursal"),
    aplicar: texto(
      d,
      alIngresar ? "sucursal.continuar" : "fiscal.pantalla.listado_ver_comprobantes",
    ),
    enviando: texto(d, "conexion.enviando"),
    elegir: texto(d, "sucursal.elegir"),
    invitacion:
      elegida === "" && !alIngresar ? texto(d, "fiscal.pantalla.listado_elegir_sucursal") : null,
    elegida,
    opciones: sucursales.map((s) => ({
      valor: s.id,
      etiqueta: s.activa
        ? s.nombre
        : texto(d, "fiscal.pantalla.listado_sucursal_cerrada", { nombre: s.nombre }),
    })),
  };
}

/**
 * El error de la lista como lo ve la persona. Lo inesperado dice «No pudimos cargar la lista. Probá de nuevo.» (CONTRATO), con su
 * referencia `PD-…`; el resto (sin permiso, módulo no activo, sesión vencida, filtros inválidos, sucursal fuera de alcance)
 * conserva su texto del catálogo. `NO_DISPONIBLE` también es inesperado pero tiene su texto propio («probá en unos minutos»).
 */
export function errorParaElListado(error: ErrorPublico): ErrorPublico {
  if (error.codigo === "ERROR_INTERNO") return { ...error, clave: "fiscal.pantalla.listado_error" };
  if (error.codigo === "FISCAL_FILTRO_INVALIDO") {
    // El campo lo pone `CAMPO_DE_CRITERIO` de `src/composicion/errores-fiscales.ts`: `hasta` es solo `FECHAS_INVERTIDAS`, `texto` es solo
    // `TEXTO_DEMASIADO_LARGO`. Cualquier otro filtro inválido conserva el texto general.
    if (error.campo === "hasta") {
      return { ...error, clave: "fiscal.pantalla.listado_error_fechas_invertidas" };
    }
    if (error.campo === "texto") {
      return { ...error, clave: "fiscal.pantalla.listado_error_texto_demasiado_largo" };
    }
  }
  // Una fecha con forma de fecha pero que no existe (31 de febrero) la rechaza la frontera de la acción (`aFecha` de
  // `src/composicion/entradas-de-facturacion.ts`) como datos inválidos con el campo `desde` o `hasta`.
  if (error.codigo === "FISCAL_DATOS_INVALIDOS") {
    if (error.campo === "desde") {
      return { ...error, clave: "fiscal.pantalla.listado_error_fecha_desde_no_existe" };
    }
    if (error.campo === "hasta") {
      return { ...error, clave: "fiscal.pantalla.listado_error_fecha_hasta_no_existe" };
    }
  }
  return error;
}

/**
 * El enlace «+ Emitir» del listado (contrato, pantalla 1, «Acciones»: «+ Emitir» abre Emitir): la página lo arma solo para quien puede
 * emitir (`puedeEmitirFacturas`); el servidor vuelve a validar al abrir y al emitir. Dueño, 2026-11-03, cuestionario “Emitir”, «+ Emitir»:
 * no se muestra cuando la persona no puede emitir.
 */
export const enlaceDeEmitir = (
  d: DiccionarioResuelto,
): Readonly<{ href: string; texto: string }> => ({
  href: direccionDeEmitir(),
  texto: texto(d, "fiscal.pantalla.listado_emitir"),
});

/** «Pendientes de facturar»: el enlace a la lista de ventas cobradas sin comprobante. Lo ve quien puede emitir, como «+ Emitir». */
export const enlaceDePendientes = (
  d: DiccionarioResuelto,
): Readonly<{ href: string; texto: string }> => ({
  href: direccionDePendientes(),
  texto: texto(d, "fiscal.pantalla.pendientes_titulo"),
});
