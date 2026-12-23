import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/**
 * La ficha de «Tarifas» (lista y ficha de una tarifa; maqueta aprobada por el dueño, DEC-RES-077). La comprueba `test/web/ficha-de-reservas.test.ts`. No crea acciones ni permisos.
 */
const MAQUETA = {
  decidio: "el dueño, 23/12/2026: la maqueta de «Tarifas» y sus textos (DEC-RES-077)",
  donde:
    "Pedernal-docs: maqueta «Maqueta de Tarifas» (23/12/2026) y arquitectura/decisiones/registro/DEC-RES-077.json del repositorio de código",
} as const;
const USO_DEL_MODELO = "modelo de la pantalla (modelo-de-tarifas.ts)";
const USO_DE_LAS_VENTANAS = "ventanas de la pantalla";

const de = (...usos: string[]) => ({ usos, fuente: MAQUETA }) as const;

export const FICHA_DE_TARIFAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/reservas/tarifas/page.tsx",
    "apps/web/app/s/app/(operacion)/reservas/tarifas/tarifa/page.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeTarifas.tsx",
    "apps/web/ui/plantillas/reservas/PantallaDeLaTarifa.tsx",
    "apps/web/ui/plantillas/reservas/VentanasDeTarifas.cliente.tsx",
    "apps/web/ui/plantillas/reservas/modelo-de-tarifas.ts",
    "apps/web/ui/plantillas/reservas/modelo-de-reservas.ts",
    "apps/web/ui/plantillas/reservas/PestanasDeReservas.tsx",
    "apps/web/ui/plantillas/reservas/VentanaDeReservas.cliente.tsx",
    "apps/web/ui/plantillas/reservas/rutas-de-reservas.ts",
  ],
  rutas: ["/reservas/tarifas", "/reservas/tarifas/tarifa"],
  titulo: "reservas.tarifas.titulo",
  acceso: "tarifas.ver",
  botones: [
    {
      id: "agregar",
      texto: "reservas.tarifas.agregar",
      hace: { envia: "tarifas.crear" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "editar",
      texto: "catalogo.accion.editar",
      hace: { envia: "tarifas.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "pausar",
      texto: "reservas.tarifas.pausar",
      hace: { envia: "tarifas.pausar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "reactivar",
      texto: "salon.texto.admin_reactivar",
      hace: { envia: "tarifas.reactivar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "agregar-concepto",
      texto: "reservas.tarifas.agregar_concepto",
      hace: { envia: "tarifas.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "quitar-concepto",
      texto: "catalogo.accion.quitar",
      hace: { envia: "tarifas.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "agregar-temporada",
      texto: "reservas.tarifas.agregar_temporada",
      hace: { envia: "tarifas.editar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "baja-de-temporada",
      texto: "reservas.habitaciones.dar_de_baja",
      hace: { envia: "tarifas.editar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "reservas.tarifas.titulo": de("título, fila del menú, pestaña y volver"),
    "reservas.tarifas.agregar": de(USO_DEL_MODELO, "botón y título del alta"),
    "reservas.tarifas.editar": de(USO_DE_LAS_VENTANAS),
    "reservas.tarifas.vacio": de(USO_DEL_MODELO),
    "reservas.tarifas.redondeo": de(USO_DE_LAS_VENTANAS),
    "reservas.tarifas.redondeo_de": de(USO_DEL_MODELO),
    "reservas.tarifas.pausar": de(USO_DEL_MODELO),
    "reservas.tarifas.pausada": de(USO_DEL_MODELO),
    "reservas.tarifas.concepto_base": de(USO_DE_LAS_VENTANAS),
    "reservas.tarifas.se_cobra": de(USO_DE_LAS_VENTANAS),
    "reservas.tarifas.cobro.por_armado": de(USO_DE_LAS_VENTANAS),
    "reservas.tarifas.cobro.por_adultos": de(USO_DE_LAS_VENTANAS),
    "reservas.tarifas.cobro.por_persona": de(USO_DE_LAS_VENTANAS),
    "reservas.error.tarifa_ya_existe": de("respuesta del servidor"),
    "reservas.error.tarifa_cambio": de("respuesta del servidor"),
    "catalogo.accion.editar": de(USO_DEL_MODELO),
    "catalogo.accion.quitar": de(USO_DEL_MODELO),
    "reservas.tarifas.temporadas": de(USO_DEL_MODELO),
    "reservas.tarifas.agregar_temporada": de(USO_DEL_MODELO),
    "reservas.tarifas.desde": de(USO_DE_LAS_VENTANAS),
    "reservas.tarifas.hasta": de(USO_DE_LAS_VENTANAS),
    "reservas.tarifas.ultima_noche": de(USO_DE_LAS_VENTANAS),
    "reservas.tarifas.sin_temporadas": de(USO_DEL_MODELO),
    "reservas.error.temporada_superpuesta": de("respuesta del servidor"),
    "reservas.habitaciones.dar_de_baja": de(USO_DEL_MODELO),
    "reservas.bloqueos.fechas": de(USO_DEL_MODELO),
    "reservas.bloqueos.fechas_una": de(USO_DEL_MODELO),
    "reservas.tarifas.conceptos": de(USO_DEL_MODELO),
    "reservas.tarifas.agregar_concepto": de(USO_DEL_MODELO),
    "reservas.tarifas.concepto": de(USO_DE_LAS_VENTANAS),
    "reservas.tarifas.rol": de(USO_DE_LAS_VENTANAS),
    "reservas.tarifas.rol.base": de(USO_DEL_MODELO),
    "reservas.tarifas.rol.adicional": de(USO_DEL_MODELO),
    "reservas.tarifas.incluido": de(USO_DEL_MODELO, "casilla del alta"),
    "reservas.tarifas.cobro.por_menor": de(USO_DEL_MODELO),
    "reservas.tarifas.quitar_concepto": de(USO_DE_LAS_VENTANAS),
    "reservas.error.concepto_ya_esta": de("respuesta del servidor"),
    "reservas.error.concepto_base": de("respuesta del servidor"),
    "catalogo.accion.guardar": de(USO_DE_LAS_VENTANAS),
    "catalogo.accion.cancelar": de(USO_DE_LAS_VENTANAS),
    "catalogo.dato.nombre": de(USO_DE_LAS_VENTANAS),
    "salon.texto.admin_reactivar": de(USO_DEL_MODELO),
    "salon.texto.escritorio_cerrar": de(USO_DE_LAS_VENTANAS),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
