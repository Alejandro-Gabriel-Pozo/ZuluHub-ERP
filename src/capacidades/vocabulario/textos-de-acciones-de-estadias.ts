import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

const FUENTE = { decision: "DEC-RES-037" } as const;
const FUENTE_DE_PRECIO = { decision: "DEC-RES-061" } as const;
const FUENTE_DE_LA_CUENTA = { decision: "DEC-RES-063" } as const;
const nombre = (porDefecto: string) => nombreDeAccionDeRol(porDefecto, undefined, FUENTE);

/** Los nombres de los ocho permisos de estadías (Reservas, R2 y R3): DEC-RES-037, por aceptar por el orquestador (delegación fila 173); las reglas de quién los tiene, supuestos del orquestador del 12/12/2026. */
export const TEXTOS_DE_ACCIONES_DE_ESTADIAS = {
  "roles.accion.estadias.ver": nombre("Ver las estadías"),
  "roles.accion.estadias.crear": nombre("Crear estadías"),
  "roles.accion.estadias.editar": nombre("Editar estadías"),
  "roles.accion.estadias.reprogramar": nombre("Reprogramar estadías"),
  "roles.accion.estadias.registrar_entrada": nombre("Registrar entradas"),
  "roles.accion.estadias.cancelar": nombre("Cancelar estadías"),
  "roles.accion.estadias.registrar_salida": nombre("Registrar salidas"),
  "roles.accion.estadias.marcar_no_show": nombre("Marcar que no se presentaron"),
  // Texto nuevo, para la hoja del dueño: el permiso de «antes, solo gerencia».
  "roles.accion.estadias.configurar_cancelacion": nombreDeAccionDeRol(
    "Cargar la política de cancelación",
    undefined,
    { decision: "DEC-RES-130" },
  ),
  "roles.accion.estadias.cambiar_destino_de_sena": nombreDeAccionDeRol(
    "Cambiar lo propuesto sobre la seña al cancelar",
    undefined,
    { decision: "DEC-RES-135" },
  ),
  "roles.accion.estadias.marcar_no_show_anticipado": nombreDeAccionDeRol(
    "Marcar que no se presentaron el mismo día de la entrada",
    undefined,
    { decision: "DEC-RES-140" },
  ),
  // SUPUESTO hasta que el dueño apruebe el nombre del permiso (DEC-RES-163).
  "roles.accion.estadias.deshacer": nombreDeAccionDeRol(
    "Deshacer lo de otra persona o con movimientos",
    undefined,
    { decision: "DEC-RES-163" },
  ),
  // Precio pactado de Reservas (T3): SUPUESTO hasta que el orquestador apruebe el inventario de textos (DEC-RES-061).
  "roles.accion.estadias.pactar_precio": nombreDeAccionDeRol(
    "Pactar el precio con la tarifa",
    undefined,
    FUENTE_DE_PRECIO,
  ),
  "roles.accion.estadias.ajustar_precio": nombreDeAccionDeRol(
    "Ajustar el precio pactado",
    undefined,
    FUENTE_DE_PRECIO,
  ),
  "roles.accion.estadias.dar_cortesia": nombreDeAccionDeRol(
    "Dar una noche de cortesía",
    undefined,
    FUENTE_DE_PRECIO,
  ),
  // Cuenta de la estadía (T4): SUPUESTO hasta que el orquestador apruebe el inventario de textos (DEC-RES-063).
  "roles.accion.folios.ver": nombreDeAccionDeRol(
    "Ver las cuentas de las estadías",
    undefined,
    FUENTE_DE_LA_CUENTA,
  ),
  "roles.accion.folios.abrir": nombreDeAccionDeRol(
    "Abrir la cuenta de una estadía",
    undefined,
    FUENTE_DE_LA_CUENTA,
  ),
  "roles.accion.estadias.liquidar": nombreDeAccionDeRol(
    "Pasar las noches a la cuenta",
    undefined,
    FUENTE_DE_LA_CUENTA,
  ),
  // Consumos a la habitación: el nombre del permiso es del dueño (acta A-69).
  "roles.accion.estadias.cargar_consumo": nombreDeAccionDeRol(
    "Cargar consumos a la habitación",
    undefined,
    { decision: "DEC-RES-104" },
  ),
  "roles.accion.consumos.anular": nombreDeAccionDeRol(
    "Anular un consumo cargado a una habitación",
    undefined,
    { decision: "DEC-CAJ-153" },
  ),
  "roles.accion.estadias.habilitar_consumos": nombreDeAccionDeRol(
    "Volver a permitir consumos a la habitación",
    undefined,
    { decision: "DEC-RES-110" },
  ),
  // La seña de una estadía: el nombre del permiso está en los textos del 28/12 (DEC-RES-129).
  "roles.accion.reservas.registrar_cobro": nombreDeAccionDeRol(
    "Registrar cobros de reservas",
    undefined,
    { decision: "DEC-RES-129" },
  ),
  "roles.accion.reservas.configurar_cobro_de_senas": nombreDeAccionDeRol(
    "Encender o apagar el cobro de señas",
    undefined,
    { decision: "DEC-RES-155" },
  ),
  "roles.accion.habitaciones.marcar_limpieza": nombreDeAccionDeRol(
    "Marcar la limpieza",
    undefined,
    { decision: "DEC-RES-220" },
  ),
  "roles.accion.reservas.configurar_limpieza": nombreDeAccionDeRol(
    "Encender la limpieza de habitaciones",
    undefined,
    { decision: "DEC-RES-220" },
  ),
} as const;
