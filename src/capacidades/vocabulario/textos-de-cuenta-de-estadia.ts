import { TEXTOS_DE_ACCIONES_DE_ESTADIAS } from "./textos-de-acciones-de-estadias";
import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la pantalla «Cuenta de la estadía». Son del dueño (26/12/2026, DEC-RES-115); «Pasar las noches a la cuenta» es el nombre ya aprobado del permiso (DEC-RES-063). Quién los consume lo
 * declara `ficha-de-cuenta-de-estadia.ts`.
 */
const DE_LA_CUENTA: FuenteDeTexto = { decision: "DEC-RES-115" };
const DE_LAS_PARECIDAS: FuenteDeTexto = { decision: "DEC-RES-157" };
const texto = (porDefecto: string, fuente: FuenteDeTexto = DE_LA_CUENTA) =>
  ({ porDefecto, usos: ["DE_FICHA"], fuente }) as const;

const PERMISO_DE_SENAS =
  TEXTOS_DE_ACCIONES_DE_ESTADIAS["roles.accion.reservas.configurar_cobro_de_senas"].porDefecto;

const DE_LA_SALIDA: FuenteDeTexto = { decision: "DEC-RES-171" };

export const TEXTOS_DE_CUENTA_DE_ESTADIA = {
  // Salida con saldo sin cobrar: avisa y deja seguir (SUPUESTO, DEC-RES-171).
  "reservas.salida.queda_saldo": {
    ...texto("Queda un saldo de {saldo}.", DE_LA_SALIDA),
    marcadores: ["saldo"],
  },
  "reservas.salida.queda_saldo_sin_importe": texto("Queda un saldo sin cobrar.", DE_LA_SALIDA),
  "reservas.salida.cobrar_ahora": texto("Cobrar ahora", DE_LA_SALIDA),
  "reservas.salida.registrar_igual": texto("Registrar la salida igual", DE_LA_SALIDA),
  "reservas.salida.cobro_fuera_del_plan": {
    ...texto(
      "Desde acá no se puede cobrar: el plan de la empresa no lo incluye. Pedíselo al dueño de la cuenta.",
      DE_LA_SALIDA,
    ),
    largoMaximo: 140,
  },
  "reservas.error.salida_saldo_cambio": {
    ...texto("El saldo cambió: ahora es $ {saldo}. Elegí de nuevo.", DE_LA_SALIDA),
    marcadores: ["saldo"],
    largoMaximo: 120,
  },
  // El tope del cobro con algo ya facturado a la empresa (SUPUESTO, DEC-RES-173).
  "reservas.error.cobro_facturado_a_cuenta": {
    ...texto(
      "Al huésped se le puede cobrar hasta $ {saldo}: el resto está facturado a la cuenta de la empresa.",
      {
        decision: "DEC-RES-173",
      },
    ),
    marcadores: ["saldo"],
    largoMaximo: 140,
  },
  "reservas.error.salida_con_saldo": {
    ...texto("Queda un saldo sin cobrar. Elegí de nuevo.", DE_LA_SALIDA),
    largoMaximo: 120,
  },
  "reservas.cuenta.titulo": texto("Cuenta de la estadía"),
  "reservas.cuenta.noches_sin_pasar": texto("Noches sin pasar a la cuenta"),
  "reservas.cuenta.sin_cargos": texto("Todavía no hay cargos en esta cuenta."),
  "reservas.cuenta.se_puede_desde": {
    ...texto("Se puede pasar desde el {fecha}."),
    marcadores: ["fecha"],
  },
  "reservas.cuenta.falta_documento": {
    ...texto("Falta el documento del cliente. Puede hacer falta para facturar."),
    largoMaximo: 120,
  },
  "reservas.cuenta.primero_cliente": {
    ...texto("Para pasar las noches, primero vinculá un cliente.", { decision: "DEC-RES-116" }),
    largoMaximo: 120,
  },
  "reservas.cuenta.primero_entrada": {
    ...texto("Para pasar las noches, primero registrá la entrada del huésped.", {
      decision: "DEC-RES-117",
    }),
    largoMaximo: 120,
  },
  "reservas.cuenta.saldo_sin_noches": {
    ...texto("El saldo no incluye {noches} sin precio.", { decision: "DEC-RES-122" }),
    marcadores: ["noches"],
    largoMaximo: 120,
  },
  "reservas.cuenta.pasar": texto("Pasar las noches a la cuenta", { decision: "DEC-RES-063" }),
  "reservas.cuenta.devuelto": texto("Devuelto", { decision: "DEC-RES-134" }),
  // Los dos de «Registrar cobro» sin cliente (SUPUESTO (DEC-RES-153)); van acá porque el catálogo de Reservas está en su tope de largo.
  "reservas.error.ficha_con_ese_documento": {
    ...texto("Ya hay una ficha con ese documento. Usá «Vincular cliente».", {
      decision: "DEC-RES-153",
    }),
    largoMaximo: 120,
  },
  "reservas.error.clientes_distintos": {
    ...texto(
      "Las habitaciones de esta reserva tienen clientes distintos. Vinculá el de esta antes de cobrar.",
      { decision: "DEC-RES-153" },
    ),
    largoMaximo: 120,
  },
  "reservas.sena.titulo": texto("Seña de la reserva cancelada", { decision: "DEC-RES-134" }),
  "reservas.sena.retener": texto("Retener", { decision: "DEC-RES-134" }),
  "reservas.sena.dejar_a_favor": texto("Dejar a favor del cliente", { decision: "DEC-RES-134" }),
  "reservas.sena.propuesto": texto("Propuesto según la política del hotel", {
    decision: "DEC-RES-134",
  }),
  // Lo ya resuelto y los dos rechazos: los propuso el orquestador, SUPUESTO (DEC-RES-154).
  "reservas.sena.retenido": texto("Retenido", { decision: "DEC-RES-154" }),
  "reservas.sena.dejado_a_favor": texto("Dejado a favor del cliente", { decision: "DEC-RES-154" }),
  "reservas.error.sena_supera": {
    ...texto("El importe supera lo que queda de la seña.", { decision: "DEC-RES-154" }),
    largoMaximo: 120,
  },
  "reservas.error.sena_cambio": {
    ...texto("La seña cambió mientras la mirabas. Revisala y volvé a intentar.", {
      decision: "DEC-RES-154",
    }),
    largoMaximo: 120,
  },
  "reservas.error.penalidad_facturada": {
    porDefecto:
      "La penalidad ya está facturada: antes va la nota de crédito de esa factura, o pedísela a quien pueda emitir comprobantes.",
    largoMaximo: 160,
    fuente: { decision: "DEC-RES-158" },
  },
  // DEC-PAN-138: qué pasa, qué se puede hacer y quién lo resuelve (DEC-RES-155).
  "reservas.error.senas_apagadas": {
    // El permiso se puede dar a cualquier rol: se lo nombra como figura en «Roles», sin repetir el nombre.
    porDefecto: `El cobro de señas está apagado: se puede cobrar al salir, o pedile a quien tenga el permiso «${PERMISO_DE_SENAS}» que lo encienda en Cuenta → Configuración.`,
    largoMaximo: 200,
    fuente: { decision: "DEC-RES-162" },
  },
  // «Avisá fichas parecidas, sin vincular sola» (DEC-RES-152), en la hoja de «Registrar cobro».
  "reservas.cobro.fichas_parecidas": texto("Hay fichas parecidas", DE_LAS_PARECIDAS),
  "reservas.cobro.ficha_nueva": texto("Crear una ficha nueva", DE_LAS_PARECIDAS),
  "reservas.cobro.mismo_telefono": texto("mismo teléfono", DE_LAS_PARECIDAS),
  "reservas.cobro.mismo_email": texto("mismo email", DE_LAS_PARECIDAS),
  "reservas.cobro.mismo_nombre": texto("mismo nombre", DE_LAS_PARECIDAS),
  // Para distinguir dos que se leerían igual.
  "reservas.cobro.telefono_termina": {
    ...texto("teléfono termina en {digitos}", DE_LAS_PARECIDAS),
    marcadores: ["digitos"],
  },
  "reservas.cobro.documento_termina": {
    ...texto("documento termina en {digitos}", DE_LAS_PARECIDAS),
    marcadores: ["digitos"],
  },
} as const;
