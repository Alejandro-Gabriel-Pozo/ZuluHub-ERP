import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

const FUENTE = { decision: "DEC-VEN-117" } as const;
const nombre = (porDefecto: string) => nombreDeAccionDeRol(porDefecto, undefined, FUENTE);

/** Los nombres de los permisos de Presupuestos en la pantalla de roles (DEC-VEN-117, aceptados por el orquestador por delegación, fila 173). */
export const TEXTOS_DE_ACCIONES_DE_PRESUPUESTOS = {
  "roles.accion.presupuestos.ver": nombre("Ver presupuestos"),
  "roles.accion.presupuestos.preparar": nombre("Preparar presupuestos"),
  "roles.accion.presupuestos.ajustar_precio": nombreDeAccionDeRol(
    "Ajustar precios de presupuestos",
    undefined,
    { decision: "DEC-VEN-124" },
  ),
  "roles.accion.presupuestos.registrar_respuesta": nombre("Registrar respuestas de presupuestos"),
  "roles.accion.presupuestos.anular": nombre("Anular presupuestos"),
  "roles.accion.presupuestos.emitir": nombreDeAccionDeRol("Firmar presupuestos", undefined, {
    decision: "DEC-VEN-127",
  }),
  "roles.accion.presupuestos.configurar_documento": nombreDeAccionDeRol(
    "Configurar la plantilla de presupuestos",
    undefined,
    { decision: "DEC-VEN-126" },
  ),
  "roles.accion.presupuestos.cambiar_datos_de_cobro": nombreDeAccionDeRol(
    "Cambiar los datos de cobro y de firma de presupuestos",
    undefined,
    { decision: "DEC-VEN-137" },
  ),
} as const;
