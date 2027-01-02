import type { CobroSuperaLoDirecto, SalidaConSaldo } from "../modulos/reservas/publico";
import {
  CODIGOS_PUBLICOS,
  errorDeCodigo,
  type Respuesta,
} from "../capacidades/experiencia/respuesta";
import type { CodigoDeReservas } from "../capacidades/experiencia/respuesta-de-reservas";
import type { Resultado } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";

/**
 * De un error de Reservas al código público que sale a las pantallas «Habitaciones» y «Tipos de habitación» (ADR-016; PR-RES-1). Lista de permitidos: solo cinco situaciones tienen texto
 * propio: las cuatro que redacta la maqueta aprobada (DEC-RES-030: el nombre repetido de un tipo, el de una habitación, la capacidad que no cierra y el día que ya tiene un cambio cargado, de
 * capacidad o de tipo) y la habitación ya ocupada esas noches al bloquear (DEC-RES-034). Cualquier OTRO error de negocio del módulo (versión vieja, tipo inactivo, fecha pasada, nombre u hora inválidos, sucursal fuera de alcance, lo que no es de la
 * sucursal) sale como el genérico «Esta acción no está permitida» (dueño, 30/10/2026, interfaz sobria). Pasan SIN CAMBIOS: los motivos del guard, la empresa que no opera y los demás
 * códigos públicos, y los errores de la base (`tipo`), que son un defecto y salen como inesperados, con referencia.
 * Previene: que un error de Reservas salga como un fallo inesperado, o que un defecto de la base se disfrace de «no permitido». Chequeo: `errores-de-reservas.test.ts`.
 */

const CON_TEXTO_PROPIO: Readonly<Record<string, CodigoDeReservas>> = {
  TIPO_YA_EXISTE: "RESERVAS_TIPO_YA_EXISTE",
  TIPO_DE_EMPRESA_YA_EXISTE: "RESERVAS_TIPO_DE_EMPRESA_YA_EXISTE",
  TIPO_DE_EMPRESA_YA_USADO_EN_LA_SUCURSAL: "RESERVAS_TIPO_DE_EMPRESA_EN_LA_SUCURSAL",
  TIPO_DE_EMPRESA_EN_USO: "RESERVAS_TIPO_DE_EMPRESA_EN_USO",
  TIPO_CON_PRECIOS_COMPARTIDOS: "RESERVAS_TIPO_CON_PRECIOS_COMPARTIDOS",
  HABITACION_YA_EXISTE: "RESERVAS_HABITACION_YA_EXISTE",
  CAPACIDAD_INVALIDA: "RESERVAS_CAPACIDAD_INVALIDA",
  CAPACIDAD_YA_CARGADA: "RESERVAS_YA_CARGADO",
  TIPO_YA_ASIGNADO: "RESERVAS_YA_CARGADO",
  RECURSO_OCUPADO: "RESERVAS_HABITACION_OCUPADA",
  RESERVAS_CAMBIARON: "RESERVAS_BLOQUEO_RESERVAS_CAMBIARON",
  // Uno por horas llega a su fin con la pantalla abierta: se dice, y al cerrar la ventana se pide la lista de nuevo.
  BLOQUEO_TERMINADO: "RESERVAS_BLOQUEO_TERMINADO",
  // Llega antes: se dice por dónde se cambia la fecha.
  ENTRADA_ANTES_DE_FECHA: "RESERVAS_ENTRADA_ANTES_DE_FECHA",
  // Al registrar la entrada o mudar a un huésped (al deshacer tiene su propio texto, abajo).
  HABITACION_BLOQUEADA: "RESERVAS_HABITACION_BLOQUEADA",
  DOCUMENTO_DE_OTRA_FICHA: "RESERVAS_FICHA_CON_ESE_DOCUMENTO",
  CLIENTES_DISTINTOS_EN_LA_RESERVA: "RESERVAS_CLIENTES_DISTINTOS",
  IMPORTE_SUPERA_LA_SENA: "RESERVAS_SENA_SUPERA",
  COBRO_DE_SENAS_APAGADO: "RESERVAS_SENAS_APAGADAS",
  PENALIDAD_FACTURADA: "RESERVAS_PENALIDAD_FACTURADA",
  SENA_CAMBIO: "RESERVAS_SENA_CAMBIO",
  SENA_YA_RESUELTA: "RESERVAS_SENA_CAMBIO",
  RESOLUCION_YA_ANULADA: "RESERVAS_SENA_CAMBIO",
  TARIFA_YA_EXISTE: "RESERVAS_TARIFA_YA_EXISTE",
  CONCEPTO_YA_ESTA: "RESERVAS_CONCEPTO_YA_ESTA",
  PERIODO_SUPERPUESTO: "RESERVAS_TEMPORADA_SUPERPUESTA",
  ULTIMO_CONCEPTO_BASE: "RESERVAS_CONCEPTO_BASE",
  FERIADO_YA_EXISTE: "RESERVAS_FERIADO_YA_EXISTE",
  DEMASIADAS_SUCURSALES: "RESERVAS_DEMASIADAS_SUCURSALES",
  DEMASIADOS_PRECIOS: "RESERVAS_DEMASIADOS_PRECIOS",
};

const GENERICO = { codigo: "CATALOGO_ACCION_NO_PERMITIDA" } as const;

export function traducirErrorDeReservas(error: unknown): unknown {
  if (typeof error === "string") {
    if (Object.hasOwn(CON_TEXTO_PROPIO, error)) return { codigo: CON_TEXTO_PROPIO[error] };
    if (Object.hasOwn(CODIGOS_PUBLICOS, error)) return error;
    return GENERICO;
  }
  const cobro = error as Partial<CobroSuperaLoDirecto> | null;
  if (cobro?.codigo === "COBRO_SUPERA_LO_DIRECTO") {
    return { codigo: "RESERVAS_COBRO_FACTURADO_A_CUENTA", parametros: { saldo: cobro.directo } };
  }
  const salida = error as Partial<SalidaConSaldo> | null;
  if (salida?.codigo === "SALIDA_CON_SALDO") {
    return typeof salida.saldo === "string"
      ? { codigo: "RESERVAS_SALIDA_SALDO_CAMBIO", parametros: { saldo: salida.saldo } }
      : { codigo: "RESERVAS_SALIDA_CON_SALDO" };
  }
  return error;
}

/**
 * Modificar una habitación desde la ficha de la reserva (DEC-RES-049, punto 4): la versión vieja sale con el aviso ya aprobado «Los datos cambiaron mientras los mirabas…» (`FISCAL_VERSION_DESACTUALIZADA`,
 * sin duplicar la clave) en vez del genérico, que haría pensar que falta un permiso; lo demás, como `traducirErrorDeReservas`. Solo lo usan esas cuatro acciones: las demás pantallas de Reservas no cambian.
 */
export function traducirErrorAlModificarLaEstadia(error: unknown): unknown {
  return error === "VERSION_DESACTUALIZADA"
    ? { codigo: "FISCAL_VERSION_DESACTUALIZADA" }
    : traducirErrorDeReservas(error);
}

/** Al bloquear (por horas o por noches): lo que quedó en el pasado se dice (lo decide el servidor, no el reloj del aparato); lo demás, como `traducirErrorDeReservas`. */
export function traducirErrorAlBloquear(error: unknown): unknown {
  return error === "FECHA_EN_EL_PASADO"
    ? { codigo: "RESERVAS_BLOQUEO_HORARIO_TERMINADO" }
    : traducirErrorDeReservas(error);
}

/** Las tarifas (DEC-RES-066): la versión vieja tiene su aviso propio; lo demás, como `traducirErrorDeReservas`. */
export function traducirErrorDeTarifas(error: unknown): unknown {
  if (error === "VERSION_DESACTUALIZADA") return { codigo: "RESERVAS_TARIFA_CAMBIO" };
  if (error === "TARIFA_EN_GUARDADO") return { codigo: "RESERVAS_TARIFA_EN_GUARDADO" };
  return traducirErrorDeReservas(error);
}

/** Profesionales de Turnos: cada rechazo dice qué pasó; lo demás, como `traducirErrorDeReservas`. */
const DE_PROFESIONALES: Readonly<Record<string, CodigoDeReservas>> = {
  PROFESIONAL_YA_EXISTE: "TURNOS_PROFESIONAL_YA_EXISTE",
  PERSONA_YA_ES_PROFESIONAL: "TURNOS_USUARIO_YA_ES",
  FECHA_EN_EL_PASADO: "TURNOS_BAJA_INVALIDA",
  VERSION_DESACTUALIZADA: "TURNOS_PROFESIONAL_CAMBIO",
};

export function traducirErrorDeProfesionales(error: unknown): unknown {
  return typeof error === "string" && Object.hasOwn(DE_PROFESIONALES, error)
    ? { codigo: DE_PROFESIONALES[error] }
    : traducirErrorDeReservas(error);
}

/** Renombrar o dar de baja un tipo de la empresa: ahí «fuera del alcance» es que lo usa una sucursal ajena, y se dice a quién pedírselo (DEC-RES-086). */
export function traducirErrorDeTipoDeEmpresa(error: unknown): unknown {
  return error === "SUCURSAL_FUERA_DE_ALCANCE"
    ? { codigo: "RESERVAS_TIPO_DE_EMPRESA_AJENO" }
    : traducirErrorDeReservas(error);
}

/** El genérico ya como respuesta: un pedido sin la forma pedida, sin sucursal con la que trabajar, o de un tipo o una habitación que no es de esa sucursal. */
export const respuestaGenericaDeReservas = (): Respuesta<never> => ({
  ok: false,
  error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA"),
});

/**
 * Lo común a las acciones web de Reservas: un pedido sin la forma pedida sale con lo que diga `rechazoDelPedido` (el genérico, o el código de la capacidad), `hacer` corre el caso de uso (o
 * devuelve `null` si lo pedido no es de la sucursal: el genérico, igual que si no existiera) y el resultado se traduce con `traducirErrorDeReservas`. Una excepción sale sin detalle y con referencia.
 */
async function correrLaAccion<E, S, D>(
  respuesta: DependenciasDeRespuesta,
  crudo: unknown,
  leerElPedido: (crudo: unknown) => Resultado<E, unknown>,
  hacer: (pedido: E) => Promise<Resultado<S, unknown> | null>,
  presentar: (salida: S) => D,
  traducir: (error: unknown) => unknown,
): Promise<Respuesta<D>> {
  const pedido = leerElPedido(crudo);
  if (!pedido.ok) {
    return pedido.error === "CAPACIDAD_INVALIDA"
      ? { ok: false, error: errorDeCodigo("RESERVAS_CAPACIDAD_INVALIDA") }
      : respuestaGenericaDeReservas();
  }
  try {
    const hecho = await hacer(pedido.valor);
    if (hecho === null) return respuestaGenericaDeReservas();
    return aRespuesta(
      hecho.ok ? hecho : errDelRechazo(respuesta, "reservas", hecho.error, traducir),
      respuesta,
      presentar,
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, respuesta);
  }
}

/** Una acción de una pantalla de la sucursal: sin sucursal de trabajo (`""`) cierra (nunca «todas»); lo demás, como `correrLaAccion`. */
export function accionDeReservas<E, S, D>(
  respuesta: DependenciasDeRespuesta,
  sucursalId: string,
  crudo: unknown,
  leerElPedido: (crudo: unknown) => Resultado<E, unknown>,
  hacer: (pedido: E) => Promise<Resultado<S, unknown> | null>,
  presentar: (salida: S) => D,
  traducir: (error: unknown) => unknown = traducirErrorDeReservas,
): Promise<Respuesta<D>> {
  if (sucursalId === "") return Promise.resolve(respuestaGenericaDeReservas());
  return correrLaAccion(respuesta, crudo, leerElPedido, hacer, presentar, traducir);
}

/** Una acción del catálogo de la EMPRESA (armados y camas: no son de una sucursal), sin sucursal que exigir; lo demás, como `correrLaAccion`. */
export function accionDeReservasDeLaEmpresa<E, S, D>(
  respuesta: DependenciasDeRespuesta,
  crudo: unknown,
  leerElPedido: (crudo: unknown) => Resultado<E, unknown>,
  hacer: (pedido: E) => Promise<Resultado<S, unknown>>,
  presentar: (salida: S) => D,
  traducir: (error: unknown) => unknown = traducirErrorDeReservas,
): Promise<Respuesta<D>> {
  return correrLaAccion(respuesta, crudo, leerElPedido, hacer, presentar, traducir);
}

/**
 * «Deshacer» (0315): cada rechazo dice qué pasó y quién lo resuelve. La habitación tomada por otro y la cuenta cerrada tienen acá su propio texto; lo demás, como al modificar la estadía.
 */
const AL_DESHACER: Readonly<Record<string, CodigoDeReservas>> = {
  DESHACER_CON_PERMISO: "RESERVAS_DESHACER_CON_PERMISO",
  RECURSO_OCUPADO: "RESERVAS_DESHACER_OCUPADA",
  SENA_RESUELTA: "RESERVAS_DESHACER_SENA",
  CUENTA_CERRADA: "RESERVAS_DESHACER_CUENTA_CERRADA",
  FACTURA_VIGENTE: "RESERVAS_DESHACER_CON_FACTURA",
  COBRO_AL_SALIR: "RESERVAS_DESHACER_CON_COBRO",
  ENTRADA_CON_CONSUMOS: "RESERVAS_DESHACER_CON_CONSUMOS",
  ENTRADA_CON_COBROS: "RESERVAS_DESHACER_CON_PAGOS",
  HABITACION_BLOQUEADA: "RESERVAS_DESHACER_BLOQUEADA",
  MOTIVO_INVALIDO: "RESERVAS_DESHACER_SIN_MOTIVO",
};

export function traducirErrorAlDeshacer(error: unknown): unknown {
  if (typeof error === "string" && Object.hasOwn(AL_DESHACER, error)) {
    return { codigo: AL_DESHACER[error] };
  }
  return traducirErrorAlModificarLaEstadia(error);
}
