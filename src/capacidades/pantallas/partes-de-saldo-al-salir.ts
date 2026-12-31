import type { FuenteDeTexto } from "./tipos-de-ficha-de-reservas";

/** Lo que la ficha «Reserva» suma para avisar el saldo sin cobrar al registrar la salida (DEC-RES-171). */

const AVISA_Y_DEJA_SEGUIR: FuenteDeTexto = {
  decidio:
    "el dueño: «el sistema avisa y el negocio decide. Un control no deja esperando al cliente»; el texto es SUPUESTO (DEC-RES-171)",
  donde:
    "Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md y arquitectura/decisiones/registro/DEC-RES-171.json del repositorio de código",
};

const del = (...usos: string[]) => ({ usos, fuente: AVISA_Y_DEJA_SEGUIR });

export const TEXTOS_DE_LA_FICHA_DEL_SALDO_AL_SALIR = {
  "reservas.salida.queda_saldo": del("aviso al registrar la salida con saldo sin cobrar"),
  "reservas.salida.queda_saldo_sin_importe": del("el mismo aviso, para quien no puede ver cuentas"),
  "reservas.salida.cobrar_ahora": del("enlace al cobro desde la ventana de la salida"),
  "reservas.salida.registrar_igual": del("botón que confirma la salida con saldo"),
  "reservas.salida.cobro_fuera_del_plan": del("por qué no se puede cobrar desde la ventana"),
  "reservas.error.salida_saldo_cambio": del(
    "rechazo: el saldo cambió entre el aviso y la confirmación",
  ),
  "reservas.error.salida_con_saldo": del("el mismo rechazo, para quien no puede ver cuentas"),
};
