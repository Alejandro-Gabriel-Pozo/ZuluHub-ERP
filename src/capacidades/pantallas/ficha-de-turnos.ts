import type { FichaDePantalla } from "./tipos-de-ficha-de-reservas";

/** Las fichas de las pantallas de Turnos (DDD:174: toda pantalla nueva nace con ficha). No crean acciones ni permisos. */

const ACEPTADOS = {
  decidio: "el orquestador, SUPUESTO (DEC-RES-234)",
  donde: "arquitectura/decisiones/registro/DEC-RES-234.json",
} as const;

export const FICHA_DE_PROFESIONALES = {
  archivos: [
    "apps/web/app/s/app/(operacion)/turnos/profesionales/page.tsx",
    "apps/web/ui/plantillas/turnos/PantallaDeProfesionales.tsx",
    "apps/web/ui/plantillas/turnos/VentanasDeProfesionales.cliente.tsx",
    "apps/web/ui/plantillas/turnos/modelo-de-profesionales.ts",
    "apps/web/ui/plantillas/turnos/rutas-de-turnos.ts",
  ],
  rutas: ["/turnos/profesionales"],
  titulo: "turnos.profesionales.titulo",
  acceso: "turnos.configurar",
  botones: [
    {
      id: "agregar",
      texto: "turnos.profesionales.agregar",
      hace: { envia: "turnos.configurar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "editar",
      texto: "turnos.profesionales.editar",
      hace: { envia: "turnos.configurar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "turnos.menu.area": { usos: ["grupo del menú"], fuente: ACEPTADOS },
    "turnos.profesionales.titulo": { usos: ["título y fila del menú"], fuente: ACEPTADOS },
    "turnos.profesionales.agregar": { usos: ["botón del alta"], fuente: ACEPTADOS },
    "turnos.profesionales.editar": { usos: ["botón de cada fila"], fuente: ACEPTADOS },
    "turnos.profesionales.ventana": { usos: ["título de las ventanas"], fuente: ACEPTADOS },
    "turnos.profesionales.nombre": { usos: ["ventana"], fuente: ACEPTADOS },
    "turnos.profesionales.usuario": { usos: ["ventana"], fuente: ACEPTADOS },
    "turnos.profesionales.sin_usuario": { usos: ["ventana y fila"], fuente: ACEPTADOS },
    "turnos.profesionales.usuario_ocupado": { usos: ["lista de usuarios"], fuente: ACEPTADOS },
    "turnos.profesionales.usuario_numero": { usos: ["lista de usuarios"], fuente: ACEPTADOS },
    "turnos.profesionales.baja_desde": { usos: ["ventana de edición"], fuente: ACEPTADOS },
    "turnos.profesionales.baja_ayuda": { usos: ["ventana de edición"], fuente: ACEPTADOS },
    "turnos.profesionales.de_baja": { usos: ["fila"], fuente: ACEPTADOS },
    "turnos.profesionales.quedan": { usos: ["ventana de edición"], fuente: ACEPTADOS },
    "turnos.profesionales.vacio": { usos: ["lista vacía"], fuente: ACEPTADOS },
    "catalogo.accion.guardar": { usos: ["ventanas"], fuente: ACEPTADOS },
    "catalogo.accion.cancelar": { usos: ["ventanas"], fuente: ACEPTADOS },
    "salon.texto.escritorio_cerrar": { usos: ["ventanas"], fuente: ACEPTADOS },
    "turnos.error.profesional_ya_existe": { usos: ["rechazo de la ventana"], fuente: ACEPTADOS },
    "turnos.error.usuario_ya_es": { usos: ["rechazo de la ventana"], fuente: ACEPTADOS },
    "turnos.error.baja_invalida": { usos: ["rechazo de la ventana"], fuente: ACEPTADOS },
    "turnos.error.profesional_cambio": { usos: ["rechazo de la ventana"], fuente: ACEPTADOS },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
