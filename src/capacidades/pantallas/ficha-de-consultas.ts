import type { ClaveAccion } from "../modulos/catalogo";
import type { ClaveDeTexto } from "../vocabulario/catalogo";

/**
 * LAS FICHAS DE «CONSULTAS» de alojamiento (DEC-RES-228 y 230; textos SUPUESTO, ajustados por Diseño 2).
 * `/reservas/consultas`: abiertas o descartadas, con cuándo llegó y de qué sucursal es. `/nueva`: cargar una.
 * `/consulta`: el contacto para tocar; atender, retomar, descartar y crear el cliente avisando fichas parecidas.
 * El módulo está en desarrollo: nadie las ve. Previene: una ruta o un botón que nadie aprobó.
 */
const UI = "apps/web/ui/plantillas/consultas/";
const PAGINAS = "apps/web/app/s/app/(operacion)/reservas/consultas/";

export type FichaDeConsultas = Readonly<{
  archivos: readonly string[];
  rutas: readonly string[];
  titulo: ClaveDeTexto;
  acceso: ClaveAccion;
  botones: readonly Readonly<{ id: string; texto: ClaveDeTexto; envia: ClaveAccion }>[];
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
