import type { CATALOGO_DE_MODULOS } from "../modulos/catalogo";
import type { RolDeEmpresa } from "./roles";

/**
 * Quién tiene cada permiso de la configuración de Reservas (PR-RES-1). Decisión del dueño (DEC-RES-014, confirmada 11/12/2026): son PERMISOS; ante la duda, más cerrado.
 * Recepción (el operador) mira los tipos y las habitaciones; darlos de alta, editarlos (incluido el encuadre fiscal del tipo, que el brief fiscal §3.10 deja en administración o gerencia),
 * desactivarlos y reactivarlos es del gerente y del administrador. Bloqueos (decisión del dueño, 12/12/2026: «mientras se le pueda delegar todo al operador»): bloquear una habitación es de los tres roles, levantar un bloqueo del gerente y del administrador; ninguna de las dos acciones tiene piso SOLO_GERENTE, así que el gerente se las puede dar al operador o a un rol propio desde Permisos. El módulo nace `en_desarrollo`: mientras no se abra, el guard rechaza todo y estos permisos no dan nada a nadie.
 */
export const PERMISOS_DE_RESERVAS = {
  "tipos_de_habitacion.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "tipos_de_habitacion.crear": ["GERENTE", "ADMINISTRADOR"],
  "tipos_de_habitacion.editar": ["GERENTE", "ADMINISTRADOR"],
  "tipos_de_habitacion.desactivar": ["GERENTE", "ADMINISTRADOR"],
  "tipos_de_habitacion.reactivar": ["GERENTE", "ADMINISTRADOR"],
  // La lista de tipos de la EMPRESA (B1; DEC-RES-086, SUPUESTO pendiente del dueño): gerente y administrador, delegable; no exige alcance sobre todas las sucursales (solo son nombres).
  "tipos_de_empresa.editar": ["GERENTE", "ADMINISTRADOR"],
  "habitaciones.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "habitaciones.crear": ["GERENTE", "ADMINISTRADOR"],
  "habitaciones.editar": ["GERENTE", "ADMINISTRADOR"],
  "habitaciones.dar_de_baja": ["GERENTE", "ADMINISTRADOR"],
  "habitaciones.reactivar": ["GERENTE", "ADMINISTRADOR"],
  "bloqueos.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "bloqueos.crear": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "bloqueos.levantar": ["GERENTE", "ADMINISTRADOR"],
  // Consultas de alojamiento (SUPUESTO (DEC-RES-223)): los tres roles las ven y las atienden; retener y reservar piden además `estadias.crear`.
  "consultas.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "consultas.atender": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "estadias.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "estadias.crear": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "estadias.editar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "estadias.reprogramar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "estadias.registrar_entrada": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "estadias.cancelar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "estadias.registrar_salida": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "estadias.marcar_no_show": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // Marcarlo en la misma jornada de la entrada (DEC-RES-140; dueño: «antes, solo gerencia»): solo el gerente, cerrado por defecto y delegable en un rol propio (sin piso `SOLO_GERENTE`).
  "estadias.marcar_no_show_anticipado": ["GERENTE"],
  // Deshacer lo de otra persona, de otra jornada o con movimientos después (acta A-112 punto 5: «gerencia o administración»), delegable. Deshacer lo propio va con el permiso de la acción.
  "estadias.deshacer": ["GERENTE", "ADMINISTRADOR"],
  // Apartarse de lo que propone la política con la seña de una cancelada (DEC-RES-135): de fábrica gerencia y administración.
  "estadias.cambiar_destino_de_sena": ["GERENTE", "ADMINISTRADOR"],
  // La política de cancelación de una sucursal (0313): nace cerrada en gerente y administrador, delegable.
  "estadias.configurar_cancelacion": ["GERENTE", "ADMINISTRADOR"],
  "armados.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "camas.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "armados.crear": ["GERENTE", "ADMINISTRADOR"],
  "armados.editar": ["GERENTE", "ADMINISTRADOR"],
  "armados.desactivar": ["GERENTE", "ADMINISTRADOR"],
  "armados.reactivar": ["GERENTE", "ADMINISTRADOR"],
  "camas.crear": ["GERENTE", "ADMINISTRADOR"],
  "camas.editar": ["GERENTE", "ADMINISTRADOR"],
  "camas.desactivar": ["GERENTE", "ADMINISTRADOR"],
  "camas.reactivar": ["GERENTE", "ADMINISTRADOR"],
  // Tarifas (T2; DEC-RES-055, SUPUESTO pendiente del dueño): mirar y cotizar, los tres roles (recepción cotiza al reservar); cargar y cambiar, gerente y administrador (D-34), delegables.
  "tarifas.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "tarifas.crear": ["GERENTE", "ADMINISTRADOR"],
  "tarifas.editar": ["GERENTE", "ADMINISTRADOR"],
  "tarifas.pausar": ["GERENTE", "ADMINISTRADOR"],
  "tarifas.reactivar": ["GERENTE", "ADMINISTRADOR"],
  // Precio pactado (T3; SUPUESTO (DEC-RES-058), pendiente del dueño): recepción pacta solo al precio de la tarifa; escribir, ajustar, quitar o regalar es de gerente y administrador, delegable.
  "estadias.pactar_precio": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "estadias.ajustar_precio": ["GERENTE", "ADMINISTRADOR"],
  // La noche sin cargo es una cortesía con permiso propio (dueño, 22/12/2026, DEC-RES-058); quién lo tiene de fábrica: SUPUESTO (DEC-RES-065), delegable.
  "estadias.dar_cortesia": ["GERENTE", "ADMINISTRADOR"],
  // Cuenta de la estadía (T4; DEC-RES-062): verla, abrirla y pasar las noches, los tres roles.
  "folios.ver": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "folios.abrir": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "estadias.liquidar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // Cargar consumos a la habitación (DEC-RES-104; dueño): recepción u operador, gerente y administrador, delegable.
  "estadias.cargar_consumo": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  "estadias.cambiar_importe_al_cargar": ["GERENTE", "ADMINISTRADOR", "OPERADOR"], // DEC-VEN-196
  // Anular un consumo cargado a una habitación (dueño, 29/12/2026, DEC-AUD-014): permiso propio y delegable; de fábrica los tres roles, porque quien hoy puede sigue pudiendo (DEC-AUD-018).
  "consumos.anular": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // Volver a «sí» en «Permite cargar consumos a la habitación» (dueño, 25/12/2026); pasarlo a «no» va con `estadias.editar`. Delegable.
  "estadias.habilitar_consumos": ["GERENTE", "ADMINISTRADOR"],
  // Cobrar la seña de una estadía (acta A-94, punto 10): recepción u operador, gerente y administrador, delegable. Además exige el permiso de Caja.
  "reservas.registrar_cobro": ["GERENTE", "ADMINISTRADOR", "OPERADOR"],
  // Encender el cobro de señas de la empresa: el gerente (DEC-RES-137), delegable.
  "reservas.configurar_cobro_de_senas": ["GERENTE"],
} as const satisfies Record<
  keyof (typeof CATALOGO_DE_MODULOS)["reservas"]["acciones"],
  readonly RolDeEmpresa[]
>;
