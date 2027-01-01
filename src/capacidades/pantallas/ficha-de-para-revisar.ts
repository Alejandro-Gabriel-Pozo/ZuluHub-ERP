import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LA FICHA DE LA PANTALLA «PARA REVISAR» (DDD:174). Una ruta (`/para-revisar`): el filtro de sucursal, la tabla (fecha y hora, tipo, detalle y
 * persona), las más nuevas primero, con «Marcar como revisado» / «Desmarcar» en cada una, y «Ver más». Nunca hay «todas» las sucursales. La comprueba
 * `test/web/ficha-de-para-revisar.test.ts`.
 */
type FuenteDeTexto = Readonly<{ decidio: string; donde: string }>;
type TextoDeFicha = Readonly<{ usos: readonly string[]; fuente: FuenteDeTexto }>;
type BotonDeFicha = Readonly<{
  id: string;
  texto: ClaveDeTexto;
  hace: Readonly<{ navega: string }> | Readonly<{ envia: ClaveAccion }>;
  sinPermiso: "APAGADO" | "AUSENTE";
}>;

export type FichaDeParaRevisar = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  acceso: ClaveAccion;
  botones: readonly BotonDeFicha[];
  estados: Readonly<Record<"VACIO" | "ERROR" | "SIN_SUCURSAL", ClaveDeTexto>>;
  textos: Readonly<Partial<Record<ClaveDeTexto, TextoDeFicha>>>;
  estadoDeLaFicha: "EN_CONSTRUCCION" | "TERMINADA";
}>;

const DEL_DUENO: FuenteDeTexto = {
  decidio: "el dueño (29/12/2026): la lista «Para revisar»",
  donde: "acta A-94, punto 15 (DEC-AUD-008)",
};
const DEL_PADRE: FuenteDeTexto = {
  decidio: "el orquestador, por delegación del dueño (29/12/2026)",
  donde: "DEC-AUD-016 (acta A-97)",
};
const DESCRIPTIVO: FuenteDeTexto = {
  decidio: "la sesión: rótulo descriptivo, pendiente de OK",
  donde: "DEC-AUD-019",
};
const YA_EXISTENTE: FuenteDeTexto = {
  decidio: "el dueño: texto ya aprobado y en uso en otras pantallas (se reutiliza, no se duplica)",
  donde: "las claves de cada fila, en src/capacidades/vocabulario/",
};
const USO = "apps/web/ui/plantillas/para-revisar/textos-de-para-revisar.ts";
const de = (fuente: FuenteDeTexto, donde: string): TextoDeFicha => ({
  usos: [USO, donde],
  fuente,
});

export const FICHA_DE_PARA_REVISAR = {
  archivos: [
    "apps/web/app/s/app/(operacion)/para-revisar/page.tsx",
    "apps/web/app/s/app/acciones-de-revision.ts",
    "apps/web/ui/plantillas/para-revisar/BotonDeRevision.cliente.tsx",
    "apps/web/servidor/para-revisar.ts",
    "apps/web/ui/plantillas/para-revisar/FiltroDeParaRevisar.cliente.tsx",
    "apps/web/ui/plantillas/para-revisar/PantallaDeParaRevisar.tsx",
    "apps/web/ui/plantillas/para-revisar/ruta-de-para-revisar.ts",
    USO,
    "src/composicion/para-revisar-web.ts",
    "src/composicion/entradas-de-para-revisar.ts",
  ],
  rutas: ["/para-revisar"],
  titulo: "para_revisar.titulo",
  acceso: "para_revisar.ver",
  botones: [
    {
      id: "aplicar-filtros",
      texto: "fiscal.pantalla.listado_aplicar",
      hace: { navega: "/para-revisar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "marcar",
      texto: "para_revisar.marcar",
      hace: { envia: "para_revisar.marcar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "desmarcar",
      texto: "para_revisar.desmarcar",
      hace: { envia: "para_revisar.marcar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "ver-mas",
      texto: "presupuestos.lista.siguientes",
      hace: { navega: "/para-revisar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: {
    VACIO: "para_revisar.vacio",
    ERROR: "ventas.error.accion_no_permitida",
    SIN_SUCURSAL: "sucursal.elegir",
  },
  textos: {
    "para_revisar.titulo": de(DEL_DUENO, "título de la pantalla y fila del menú"),
    "sucursal.etiqueta": de(YA_EXISTENTE, "rótulo del filtro"),
    "sucursal.elegir": de(YA_EXISTENTE, "opción vacía del filtro"),
    "fiscal.pantalla.listado_aplicar": de(YA_EXISTENTE, "botón del filtro"),
    "ventas.anulaciones.sin_sucursal": de(YA_EXISTENTE, "aviso sin sucursales asignadas"),
    "ventas.anulaciones.fecha_y_hora": de(YA_EXISTENTE, "columna"),
    "clientes.lista.persona": de(YA_EXISTENTE, "columna"),
    "caja.campo.tipo": de(YA_EXISTENTE, "columna"),
    "stock.accion.detalle": de(YA_EXISTENTE, "columna"),
    "ventas.anulaciones.ticket": de(YA_EXISTENTE, "detalle de una excepción de un ticket"),
    "presupuestos.lista.siguientes": de(YA_EXISTENTE, "enlace a las filas anteriores"),
    "ventas.anulaciones.a_cuenta_corriente": de(YA_EXISTENTE, "tipo"),
    "ventas.anulaciones.cuenta_mostrada": de(YA_EXISTENTE, "tipo"),
    "para_revisar.tipo.stock_negativo": de(DESCRIPTIVO, "tipo"),
    "para_revisar.tipo.lote_vencido": de(DESCRIPTIVO, "tipo"),
    "para_revisar.tipo.efectivo_negativo": de(DESCRIPTIVO, "tipo"),
    "para_revisar.tipo.sin_identificar": de(DESCRIPTIVO, "tipo"),
    "para_revisar.tipo.limite_superado": de(DESCRIPTIVO, "tipo"),
    "para_revisar.tipo.medio_corregido": de(DEL_PADRE, "tipo"),
    "para_revisar.tipo.factura_sin_cargar": de(DEL_PADRE, "tipo"),
    "para_revisar.motivo.sin_cuenta": de(DEL_PADRE, "detalle de una factura sin cargar"),
    "para_revisar.motivo.suspendida": de(DEL_PADRE, "detalle de una factura sin cargar"),
    "para_revisar.motivo.sin_permiso": de(DEL_PADRE, "detalle de una factura sin cargar"),
    "para_revisar.motivo.sin_acceso": de(DEL_PADRE, "detalle de una factura sin cargar"),
    "para_revisar.motivo.sin_sucursal": de(DEL_PADRE, "detalle de una factura sin cargar"),
    "para_revisar.motivo.datos_invalidos": de(DEL_PADRE, "detalle de una factura sin cargar"),
    "para_revisar.marcar": de(DESCRIPTIVO, "botón de la fila"),
    "para_revisar.desmarcar": de(DESCRIPTIVO, "botón de la fila ya revisada"),
    "para_revisar.revisado_por": de(DESCRIPTIVO, "columna"),
    "para_revisar.la_revisa_otra_persona": de(DESCRIPTIVO, "estado de una fila propia"),
    "para_revisar.sin_revisar": de(DESCRIPTIVO, "conteo de las que faltan"),
    "para_revisar.sin_revisar_propias": de(DESCRIPTIVO, "conteo aparte de las propias"),
    "para_revisar.sin_mas_cambios": de(DESCRIPTIVO, "rechazo al llegar al tope de cambios"),
    "para_revisar.vacio": de(DESCRIPTIVO, "estado vacío"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeParaRevisar;
