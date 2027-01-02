import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LAS FICHAS DE «CONSULTAS» de alojamiento (DEC-RES-228 y 237; textos SUPUESTO, ajustados por Diseño 2).
 * `/reservas/consultas`: abiertas o descartadas, con cuándo llegó y de qué sucursal es. `/nueva`: cargar una.
 * `/consulta`: el contacto para tocar; atender, retomar, descartar y crear el cliente avisando fichas parecidas.
 * El módulo está en desarrollo: nadie las ve. Previene: una ruta o un botón que nadie aprobó.
 */
const UI = "apps/web/ui/plantillas/consultas/";
const PAGINAS = "apps/web/app/s/app/(operacion)/reservas/consultas/";

const FUENTE = {
  decidio: "por delegación del dueño (fila 173), 02/01/2027: SUPUESTO (DEC-RES-228)",
  donde:
    "Pedernal-docs: decisiones del dueño, fila 173; arquitectura/decisiones/registro/DEC-RES-228.json",
} as const;
const textoDeFicha = (uso: string) => ({ usos: [uso], fuente: FUENTE }) as const;

export type FichaDeConsultas = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  acceso: ClaveAccion;
  botones: readonly Readonly<{ id: string; texto: ClaveDeTexto; envia: ClaveAccion }>[];
  textos?: Readonly<Partial<Record<ClaveDeTexto, ReturnType<typeof textoDeFicha>>>>;
}>;

export const FICHA_DE_CONSULTAS: FichaDeConsultas = {
  archivos: [
    `${PAGINAS}page.tsx`,
    `${UI}PantallaDeConsultas.tsx`,
    "apps/web/servidor/consultas-de-alojamiento.ts",
    "apps/web/app/s/app/acciones-de-consultas.ts",
    "src/composicion/consultas-web.ts",
  ],
  rutas: ["/reservas/consultas"],
  titulo: "reservas.consultas.titulo",
  acceso: "consultas.ver",
  botones: [],
  textos: {
    "reservas.consultas.titulo": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.cargar": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.abiertas": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.descartadas": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.vacio_abiertas": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.vacio_descartadas": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.hay_mas": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.estado_nueva": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.estado_en_seguimiento": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.estado_reservada": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.estado_descartada": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.recibida": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.entrada_pasada": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.nombre": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.telefono": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.email": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.entrada": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.salida": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.adultos": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.menores": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.mensaje": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.guardar": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.atender": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.retomar": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.descartar": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.motivo_visto": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.motivo": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.cancelar": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.cerrar": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.crear_cliente": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.ficha_alta": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.ver_cliente": textoDeFicha("pantallas de Consultas"),
    "reservas.consultas.elegir_sucursal": textoDeFicha("pantallas de Consultas"),
    "reservas.error.consulta_cambio": textoDeFicha("respuesta del servidor"),
    "reservas.error.consulta_contacto": textoDeFicha("respuesta del servidor"),
    "reservas.error.consulta_fechas": textoDeFicha("respuesta del servidor"),
    "reservas.error.consulta_personas": textoDeFicha("respuesta del servidor"),
    "reservas.error.consulta_mensaje": textoDeFicha("respuesta del servidor"),
    "reservas.error.consulta_motivo": textoDeFicha("respuesta del servidor"),
    "reservas.error.consulta_nombre": textoDeFicha("respuesta del servidor"),
  },
};

export const FICHA_DE_NUEVA_CONSULTA: FichaDeConsultas = {
  archivos: [`${PAGINAS}nueva/page.tsx`, `${UI}FormularioDeConsulta.cliente.tsx`],
  rutas: ["/reservas/consultas/nueva"],
  titulo: "reservas.consultas.cargar",
  acceso: "consultas.atender",
  botones: [
    { id: "guardar-consulta", texto: "reservas.consultas.guardar", envia: "consultas.atender" },
  ],
};

export const FICHA_DE_LA_CONSULTA: FichaDeConsultas = {
  archivos: [
    `${PAGINAS}consulta/page.tsx`,
    `${UI}PantallaDeLaConsulta.tsx`,
    `${UI}AccionesDeLaConsulta.cliente.tsx`,
  ],
  rutas: ["/reservas/consultas/consulta"],
  titulo: "reservas.consultas.titulo",
  acceso: "consultas.ver",
  botones: [
    { id: "atender", texto: "reservas.consultas.atender", envia: "consultas.atender" },
    { id: "retomar", texto: "reservas.consultas.retomar", envia: "consultas.atender" },
    { id: "descartar", texto: "reservas.consultas.descartar", envia: "consultas.atender" },
    { id: "crear-cliente", texto: "reservas.consultas.crear_cliente", envia: "consultas.atender" },
  ],
};
