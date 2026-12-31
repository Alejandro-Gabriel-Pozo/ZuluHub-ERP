import { ok } from "../primitivas/resultado/resultado";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  salidaAcortada,
  type EstadoDeEstadia,
  type MotivoSinConsumos,
} from "../modulos/reservas/publico";
import type { FechaCivil } from "../primitivas/tiempo/fecha-civil";
import { aRespuestaDeExcepcion } from "./a-respuesta";
import { parte } from "./calendario-web";
import {
  leerElPedidoDeCancelarUnaEstadia,
  leerElPedidoDeUnaEstadia,
} from "./entradas-de-la-reserva";
import { accionDeReservas, respuestaGenericaDeReservas } from "./errores-de-reservas";
import {
  conError,
  habitacionesDeLaSucursal,
  hoyDe,
  tiposDeLaSucursal,
  type DependenciasDeReservasWeb,
} from "./reservas-web-listas";
import { esEstadiaDeLaSucursal, siEsDeLaSucursal } from "./reservas-web-pertenencia";

/**
 * La pantalla «Reserva» de Reservas (maqueta v1, DEC-RES-046): la reserva con el huésped y UNA tarjeta por habitación, y las cuatro acciones de recepción por habitación (registrar la entrada, la
 * salida, que no se presentó y cancelar con su motivo). Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next (igual que `bloqueos-web.ts`). No agrega casos de uso ni
 * consultas: lee con `verReserva` y la ayuda de nombres de siempre (tipos, habitaciones, armados y camas, cada una con SU permiso) y escribe con los casos de uso que ya existen.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/reserva-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta** (`estadias.ver`, `estadias.registrar_entrada`, `estadias.registrar_salida`, `estadias.cancelar`, `estadias.marcar_no_show`). Acá no se decide
 *    ninguno: con el módulo en desarrollo, sin el permiso o sin el módulo sale el motivo del guard, sin dato alguno.
 *  - **La sucursal la pone el servidor** (`sucursalId` llega ya resuelta, nunca del pedido): vacía cierra con el genérico, nunca se asume «todas». Una reserva o una estadía de otra sucursal o de otra
 *    empresa, un id mal formado o uno que no existe son indistinguibles: el genérico.
 *  - **Repetir no duplica.** Cada caso de uso ya es idempotente por estado (`yaEstaba`, sin escribir ni auditar) y toma la estadía `FOR UPDATE`: dos acciones a la vez sobre la misma estadía se serializan y
 *    la segunda ve lo hecho por la primera. La clave es la estadía misma: la que liga la página con `.bind`.
 *  - **El aviso «Este huésped ya se alojó antes»** (DEC-RES-045) se calcula acá, en el servidor, con los datos de la primera habitación y SIN contar las de la misma reserva; es una ayuda: sin el permiso
 *    de la consulta (`estadias.crear`) o ante cualquier fallo, no sale (nunca bloquea ni muestra error).
 *  - **El precio por noche y el total** (DEC-RES-082) salen de `precioDeLaEstadia` (`estadias.ver`), solo de una estadía no cancelada y que se presentó; si no se pudo leer, no sale nada. Con él salen los nombres de lo cobrado en ESA estadía, sin `productos.ver` (DEC-RES-081).
 *  - **Nada de más sale.** Lista blanca campo por campo; del dinero, solo ese precio. El documento es solo del titular (DEC-RES-042). Lo que no se pudo leer (tipo, armado o cama sin permiso
 *    para verlos) no se inventa: no sale.
 */

export type HabitacionDeLaReserva = Readonly<{
  /** El id de la estadía (una por habitación). */
  id: string;
  /** El nombre de la habitación de hoy. */
  habitacion: string;
  estado: EstadoDeEstadia;
  /** El tipo de habitación, el armado y la cama elegidos; `null` si no se eligió o no se pudo leer. */
  tipo: string | null;
  armado: string | null;
  cama: string | null;
  /** La primera noche y el primer día libre otra vez (`aaaa-mm-dd`). */
  entrada: string;
  salida: string;
  /** En la casa: la salida que queda si se registra hoy (`salidaAcortada`, la misma regla del servidor); `null` en las demás. */
  salidaSiSaleHoy: string | null;
  noches: number;
  adultos: number;
  menores: number;
  /** El motivo guardado de una cancelada; `null` en las demás. */
  motivoDeCancelacion: string | null;
  /** ¿Ya tiene un cliente vinculado (0178)? */
  conCliente: boolean;
  /** «Permite cargar consumos a la habitación» (DEC-RES-103). */
  permiteConsumos: boolean;
  /** Por qué no se le puede cargar (`null`: se puede), con la misma regla que la carga. */
  motivoSinConsumos: MotivoSinConsumos | null;
  /** Huésped en la casa sin documento y con saldo: avisa, no frena (DEC-RES-118). Sin permiso de ver cuentas, `false`. */
  avisarDocumento: boolean;
  /** Tiene cliente y le queda saldo: se le puede registrar un cobro. Sin permiso de ver cuentas, `false`. */
  porCobrar: boolean;
  /** Cancelada o no presentada con seña «Pendiente de resolver». */
  senaPendiente: boolean;
  /** Cancelada o no presentada con seña retenida o dejada a favor: se entra a la cuenta para anularlo. */
  senaResuelta: boolean;
  /** Lo bloqueado de su habitación entre hoy y la salida: se avisa al registrar la entrada (DEC-RES-170). */
  bloqueosAlEntrar: readonly Readonly<{ desde: string; hasta: string; motivo: string }>[];
  /** Modificar la habitación (DEC-RES-049): la versión que se ve (viaja ligada con cada cambio), el titular y su contacto de ESTA habitación, el armado y la cama elegidos y el cliente vinculado. */
  version: number;
  habitacionId: string;
  titular: string;
  telefono: string | null;
  email: string | null;
  documentoTipo: string | null;
  documentoNumero: string | null;
  armadoId: string | null;
  camaId: string | null;
  parteId: string | null;
  /** El precio en pesos (texto decimal): por noche y total. `null`: cancelada, no se presentó o no se pudo leer. */
  precio: Readonly<{
    noches: readonly Readonly<{
      noche: string;
      total: string | null;
      /** La noche no tiene precio o cobra algo: se puede regalar. */
      regalable: boolean;
      /** Los conceptos de la noche; `producto` es `null` si no se pudo nombrar. El id hace de versión al cambiarlo. */
      conceptos: readonly Readonly<{ id: string; producto: string | null; importe: string }>[];
    }>[];
    total: string | null;
    /** Con qué se puede poner precio a las noches sin él; `null` si no falta ninguna, la estadía está cerrada o no se pudo leer. */
    opciones: Readonly<{
      faltaParaLasTarifas: "estadias.pactar_precio" | "tarifas.ver" | null;
      tarifas: readonly Readonly<{
        tarifaId: string;
        nombre: string;
        noches: readonly Readonly<{ noche: string; total: string }>[];
        total: string;
      }>[];
      hayConcepto: boolean;
      /** Finalizada que nunca tuvo precio: no se ofrece cargarlo. */
      sinProductoPropio?: boolean | undefined;
    }> | null;
  }> | null;
}>;

export type ReservaParaLaPantalla = Readonly<{
  id: string;
  /** El día de negocio de Argentina (`aaaa-mm-dd`): desde cuándo se ofrecen las fechas al reprogramar. */
  hoy: string;
  /** El día de negocio (con el corte de la sucursal). */
  jornada: string;
  numero: number;
  huesped: Readonly<{
    titular: string;
    documentoTipo: string | null;
    documentoNumero: string | null;
    telefono: string | null;
    email: string | null;
    nota: string | null;
    /** ¿Ya se alojó antes (documento, teléfono o correo del titular en otra estadía de la empresa que ya se alojó)? Las otras habitaciones de la MISMA reserva no cuentan. Cualquier fallo, sin permiso incluido: `false`. */
    yaSeAlojo: boolean;
  }>;
  habitaciones: readonly HabitacionDeLaReserva[];
}>;

/** El aviso «ya se alojó antes» con los datos del titular de la primera habitación: una ayuda, nunca bloquea ni muestra error (sin permiso o ante cualquier fallo, `false`). */
async function yaSeAlojoElTitular(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  reservaId: string,
  titular: Readonly<{
    documentoTipo: string | null;
    documentoNumero: string | null;
    telefono: string | null;
    email: string | null;
  }>,
): Promise<boolean> {
  try {
    const hecho = await d.consultas().huespedYaSeAlojo(contexto, {
      ...(titular.documentoTipo === null ? {} : { documentoTipo: titular.documentoTipo }),
      ...(titular.documentoNumero === null ? {} : { documentoNumero: titular.documentoNumero }),
      ...(titular.telefono === null ? {} : { telefono: titular.telefono }),
      ...(titular.email === null ? {} : { email: titular.email }),
      sucursalId,
      excluirReservaId: reservaId,
    });
    return hecho.ok && hecho.valor.yaSeAlojo;
  } catch {
    return false;
  }
}

const porNombre = (a: HabitacionDeLaReserva, b: HabitacionDeLaReserva): number =>
  a.habitacion.localeCompare(b.habitacion, "es", { numeric: true });

/** La reserva con todas sus habitaciones. Es una LECTURA: no escribe ni audita. Sin sucursal, un id mal formado, uno inexistente o de otra sucursal: el genérico. */
export async function verLaReserva(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  reservaId: string,
): Promise<Respuesta<ReservaParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  const hoy = hoyDe(contexto);
  if (!hoy.ok) return conError(hoy.error, d);
  try {
    const ficha = await d.consultas().verReserva(contexto, { reservaId });
    if (!ficha.ok) return conError(ficha.error, d);
    const { reserva, habitaciones, jornada } = ficha.valor;
    const primera = habitaciones[0];
    if (reserva.sucursalId !== sucursalId || primera === undefined) {
      return respuestaGenericaDeReservas();
    }
    const [armados, camas, tipos, deLaSucursal] = [
      await parte(d, () => d.consultas().listarArmados(contexto, { incluirInactivos: true })),
      await parte(d, () => d.consultas().listarCamas(contexto, { incluirInactivos: true })),
      await parte(d, () => tiposDeLaSucursal(d, contexto, sucursalId)),
      await parte(d, () => habitacionesDeLaSucursal(d, contexto, sucursalId)),
    ];
    const nombreDelArmado = new Map((armados ?? []).map((a) => [a.armado.id, a.armado.nombre]));
    const nombreDeLaCama = new Map((camas ?? []).map((c) => [c.id, c.nombre]));
    const nombreDelTipo = new Map((tipos ?? []).map((t) => [t.tipo.id, t.tipo.nombre]));
    const tipoDeLaHabitacion = new Map(
      (deLaSucursal ?? []).map((h) => [h.habitacion.id, h.tipo?.tipoId ?? null]),
    );
    const precios = new Map<string, HabitacionDeLaReserva["precio"]>();
    const sinDocumentoConPendiente = new Set<string>();
    const conSaldoPorCobrar = new Set<string>();
    // De a una: cada lectura abre su transacción.
    for (const e of habitaciones) {
      if (e.estado === "CANCELADA" || e.estado === "NO_SHOW") continue;
      {
        const cuenta = await parte(d, () =>
          d.consultas().cuentaDeLaEstadia(contexto, { estadiaId: e.id }),
        );
        if (
          e.estado === "EN_CASA" &&
          cuenta?.delCliente === "SIN_DOCUMENTO" &&
          cuenta.saldo !== "0.00"
        ) {
          sinDocumentoConPendiente.add(e.id);
        }
        // Saldo a favor («-…») o cero: no hay nada que cobrar.
        if (cuenta !== null && cuenta.saldo !== "0.00" && !cuenta.saldo.startsWith("-")) {
          conSaldoPorCobrar.add(e.id);
        }
      }
      const precio = await parte(d, () =>
        d.consultas().precioDeLaEstadia(contexto, { estadiaId: e.id }),
      );
      if (precio === null) continue;
      // Acá no entran canceladas ni no presentadas: a todas las demás se les puede completar (DEC-RES-124).
      const faltan = precio.noches.some((n) => n.total === null);
      const opciones = faltan
        ? await parte(d, () => d.consultas().opcionesDePrecio(contexto, { estadiaId: e.id }))
        : null;
      const nombreDelProducto = new Map(precio.productos.map((p) => [p.id, p.nombre]));
      precios.set(e.id, {
        total: precio.total,
        opciones,
        noches: precio.noches.map((n) => ({
          ...n,
          conceptos: precio.renglones
            .filter((r) => r.noche === n.noche)
            .map((r) => ({
              id: r.id,
              producto: nombreDelProducto.get(r.productoId) ?? null,
              importe: r.importe,
            })),
        })),
      });
    }
    const tipoDe = (habitacionId: string): string | null => {
      const tipoId = tipoDeLaHabitacion.get(habitacionId) ?? null;
      return tipoId === null ? null : (nombreDelTipo.get(tipoId) ?? null);
    };
    return {
      ok: true,
      dato: {
        id: reserva.id,
        hoy: hoy.valor,
        jornada,
        numero: reserva.numero,
        huesped: {
          titular: primera.titular,
          documentoTipo: primera.documentoTipo,
          documentoNumero: primera.documentoNumero,
          telefono: primera.telefono,
          email: primera.email,
          nota: reserva.nota,
          yaSeAlojo: await yaSeAlojoElTitular(d, contexto, sucursalId, reserva.id, primera),
        },
        habitaciones: habitaciones
          .map((e): HabitacionDeLaReserva => ({
            id: e.id,
            habitacion: e.habitacion,
            estado: e.estado,
            tipo: tipoDe(e.habitacionId),
            armado: e.armadoId === null ? null : (nombreDelArmado.get(e.armadoId) ?? null),
            cama: e.camaId === null ? null : (nombreDeLaCama.get(e.camaId) ?? null),
            entrada: e.entrada,
            salida: e.salida,
            salidaSiSaleHoy:
              e.estado === "EN_CASA"
                ? (salidaAcortada(
                    hoy.valor as FechaCivil,
                    e.entrada as FechaCivil,
                    e.salida as FechaCivil,
                  ) ?? e.salida)
                : null,
            noches: e.noches,
            adultos: e.adultos,
            menores: e.menores,
            motivoDeCancelacion: e.estado === "CANCELADA" ? e.motivoDeCancelacion : null,
            conCliente: e.parteId !== null,
            permiteConsumos: e.permiteConsumos,
            motivoSinConsumos: e.motivoSinConsumos,
            version: e.version,
            habitacionId: e.habitacionId,
            titular: e.titular,
            telefono: e.telefono,
            email: e.email,
            documentoTipo: e.documentoTipo,
            documentoNumero: e.documentoNumero,
            armadoId: e.armadoId,
            camaId: e.camaId,
            parteId: e.parteId,
            avisarDocumento: sinDocumentoConPendiente.has(e.id),
            porCobrar: conSaldoPorCobrar.has(e.id),
            senaPendiente: e.senaPendiente,
            senaResuelta: e.senaResuelta,
            bloqueosAlEntrar: e.bloqueosAlEntrar,
            precio: precios.get(e.id) ?? null,
          }))
          .sort(porNombre),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Lo que dice cada acción de recepción: el id de la estadía y si ya estaba así (repetirla es éxito sin escribir). */
export type ResultadoDeUnaAccionDeLaReserva = Readonly<{ estadiaId: string; yaEstaba: boolean }>;

type CasoDeUnaEstadia = "registrarEntrada" | "registrarSalida" | "marcarNoShow";

function cambiarElEstado(caso: CasoDeUnaEstadia) {
  return (
    d: DependenciasDeReservasWeb,
    contexto: ContextoOperativo,
    sucursalId: string,
    crudo: unknown,
  ): Promise<Respuesta<ResultadoDeUnaAccionDeLaReserva>> =>
    accionDeReservas(
      d.respuesta,
      sucursalId,
      crudo,
      leerElPedidoDeUnaEstadia,
      (p) =>
        siEsDeLaSucursal([() => esEstadiaDeLaSucursal(d, contexto, sucursalId, p.estadiaId)], () =>
          d.casosDeUso()[caso](contexto, { estadiaId: p.estadiaId }),
        ),
      (s) => ({ estadiaId: s.estadia.id, yaEstaba: s.yaEstaba }),
    );
}

/** Registra la entrada de una habitación confirmada (desde el día de entrada); repetirla es éxito sin escribir. */
export const registrarLaEntrada = cambiarElEstado("registrarEntrada");
/** Registra la salida de una habitación en la casa (si es antes de lo previsto, el servidor acorta la estadía y libera las noches); repetirla es éxito sin escribir. */
export const registrarLaSalida = cambiarElEstado("registrarSalida");
/** Marca que el huésped no se presentó (desde el día de entrada); repetirla es éxito sin escribir. */
export const marcarQueNoSePresento = cambiarElEstado("marcarNoShow");

/** Cancela una habitación confirmada con su motivo (obligatorio): libera todas sus noches con su constancia; repetirla es éxito sin escribir y conserva el primer motivo. */
export function cancelarLaHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeUnaAccionDeLaReserva>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCancelarUnaEstadia,
    (p) =>
      siEsDeLaSucursal([() => esEstadiaDeLaSucursal(d, contexto, sucursalId, p.estadiaId)], () =>
        d.casosDeUso().cancelarEstadia(contexto, { estadiaId: p.estadiaId, motivo: p.motivo }),
      ),
    (s) => ({ estadiaId: s.estadia.id, yaEstaba: s.yaEstaba }),
  );
}

export type ResultadoDelPermisoDeConsumos = Readonly<{
  estadiaId: string;
  permiteConsumos: boolean;
  yaEstaba: boolean;
}>;

function cambiarElPermisoDeConsumos(caso: "noPermitirConsumos" | "volverAPermitirConsumos") {
  return (
    d: DependenciasDeReservasWeb,
    contexto: ContextoOperativo,
    sucursalId: string,
    crudo: unknown,
  ): Promise<Respuesta<ResultadoDelPermisoDeConsumos>> =>
    accionDeReservas(
      d.respuesta,
      sucursalId,
      crudo,
      leerElPedidoDeUnaEstadia,
      (p) =>
        siEsDeLaSucursal(
          [() => esEstadiaDeLaSucursal(d, contexto, sucursalId, p.estadiaId)],
          async () => {
            const r = await d.casosDeUso()[caso](contexto, { estadiaId: p.estadiaId });
            return r.ok ? ok({ ...r.valor, estadiaId: p.estadiaId }) : r;
          },
        ),
      (s) => s,
    );
}

/** Pasar a «no» (recepción) y volver a «sí» (permiso propio): repetirlas es éxito sin escribir. */
export const noPermitirLosConsumos = cambiarElPermisoDeConsumos("noPermitirConsumos");
export const volverAPermitirLosConsumos = cambiarElPermisoDeConsumos("volverAPermitirConsumos");
