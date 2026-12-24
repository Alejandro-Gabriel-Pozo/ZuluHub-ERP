import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import { aRespuestaDeExcepcion, type DependenciasDeRespuesta } from "./a-respuesta";
import {
  leerElPedidoDeCambiarElProducto,
  leerElPedidoDeEditarLaEstadia,
  leerElPedidoDeReprogramarLaEstadia,
  leerElPedidoDeVincularLaEstadia,
} from "./entradas-de-la-reserva";
import { accionDeReservas, traducirErrorAlModificarLaEstadia } from "./errores-de-reservas";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";
import { esEstadiaDeLaSucursal, siEsDeLaSucursal } from "./reservas-web-pertenencia";
import type { Web } from "./web";

/**
 * Modificar una habitación desde la ficha de la reserva (DEC-RES-049): editar los datos del huésped de ESA habitación, reprogramar sus fechas, cambiar su producto (armado y cama) y vincularla con
 * un cliente. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next. No agrega reglas ni casos de uso: llama a `editarEstadia`, `reprogramarEstadia`,
 * `cambiarArmadoDeLaEstadia` y `vincularEstadiaConCliente`, que deciden el permiso, el estado, la versión y la repetición dentro de SU transacción (una por acción: nunca queda nada a medias).
 *
 *  - **La sucursal la pone el servidor**; una estadía de otra sucursal o de otra empresa, o que no existe, es el genérico (`verEstadia`, que exige `estadias.ver` y el alcance).
 *  - **Lo que no viaja se conserva**: el importe pactado y la nota (editar) y la habitación (reprogramar) salen de la estadía leída. Leer antes no abre una carrera: el pedido lleva la versión que se vio
 *    al abrir la ficha, y si la estadía cambió entre ese momento y la escritura, el caso de uso rechaza (`VERSION_DESACTUALIZADA`) y no pisa nada. Sin dinero: nada de esto toca un importe.
 *  - **Versión vieja con su texto** (DEC-RES-049, punto 4): «Los datos cambiaron mientras los mirabas…» (`FISCAL_VERSION_DESACTUALIZADA`, el aviso ya aprobado), no el genérico.
 *  - **Repetir no duplica**: cada caso de uso devuelve `yaEstaba` sin escribir ni auditar si se pide lo que la estadía ya tiene.
 * Chequeo: `test/integracion/reserva-modificar-web.test.ts` (con la base real: aislamiento, permisos, doble envío y dos pestañas a la vez).
 */

export type ResultadoDeModificarLaEstadia = Readonly<{ estadiaId: string; yaEstaba: boolean }>;

type EstadiaLeida = Readonly<{
  habitacionId: string;
  entrada: string;
  importePactado: string | null;
  nota: string | null;
}>;

/** La estadía, solo si es de la sucursal de trabajo; una de otra sucursal o de otra empresa es `null` (el genérico). */
async function laEstadiaDeLaSucursal(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  estadiaId: string,
): Promise<Resultado<EstadiaLeida | null, unknown>> {
  const ficha = await d.consultas().verEstadia(contexto, { estadiaId });
  if (!ficha.ok) return ficha;
  const e = ficha.valor.estadia;
  return ok(
    e.sucursalId === sucursalId
      ? {
          habitacionId: e.habitacionId,
          entrada: e.entrada,
          importePactado: e.importePactado,
          nota: e.nota,
        }
      : null,
  );
}

/** Corre `hacer` con la estadía leída; si no es de la sucursal, `null` (el genérico). */
async function conLaEstadia<S>(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  estadiaId: string,
  hacer: (e: EstadiaLeida) => Promise<Resultado<S, unknown>>,
): Promise<Resultado<S, unknown> | null> {
  const leida = await laEstadiaDeLaSucursal(d, contexto, sucursalId, estadiaId);
  if (!leida.ok) return leida;
  return leida.valor === null ? null : hacer(leida.valor);
}

const presentar = (
  s: Readonly<{ estadia: Readonly<{ id: string }>; yaEstaba: boolean }>,
): ResultadoDeModificarLaEstadia => ({ estadiaId: s.estadia.id, yaEstaba: s.yaEstaba });

/** Corrige los datos del huésped de una habitación (sin tocar el importe pactado ni la nota, que se conservan). */
export function editarLaHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeModificarLaEstadia>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeEditarLaEstadia,
    (p) =>
      conLaEstadia(d, contexto, sucursalId, p.estadiaId, (e) =>
        d.casosDeUso().editarEstadia(contexto, {
          estadiaId: p.estadiaId,
          versionEsperada: p.versionEsperada,
          titular: p.titular,
          telefono: p.telefono,
          email: p.email,
          documentoTipo: p.documentoTipo,
          documentoNumero: p.documentoNumero,
          adultos: p.adultos,
          menores: p.menores,
          importePactado: e.importePactado,
          nota: e.nota,
        }),
      ),
    presentar,
    traducirErrorAlModificarLaEstadia,
  );
}

/**
 * Otras fechas para una habitación, en la MISMA habitación (cambiar de habitación no se ofrece en esta pantalla: DEC-RES-049, punto 1). Sin entrada, la que ya tiene: con el huésped en la casa la
 * pantalla no la manda (no se mueve); si en el medio cambió, la versión lo frena.
 */
export function reprogramarLaHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeModificarLaEstadia>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeReprogramarLaEstadia,
    (p) =>
      conLaEstadia(d, contexto, sucursalId, p.estadiaId, (e) =>
        d.casosDeUso().reprogramarEstadia(contexto, {
          estadiaId: p.estadiaId,
          versionEsperada: p.versionEsperada,
          habitacionId: e.habitacionId,
          entrada: p.entrada ?? e.entrada,
          salida: p.salida,
        }),
      ),
    presentar,
    traducirErrorAlModificarLaEstadia,
  );
}

/** Otro producto (armado) y cama para una habitación; la cama puede faltar (si el armado ofrece una sola, el servidor la completa). */
export function cambiarElProductoDeLaHabitacion(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeModificarLaEstadia>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCambiarElProducto,
    (p) =>
      siEsDeLaSucursal([() => esEstadiaDeLaSucursal(d, contexto, sucursalId, p.estadiaId)], () =>
        d.casosDeUso().cambiarArmadoDeLaEstadia(contexto, {
          estadiaId: p.estadiaId,
          versionEsperada: p.versionEsperada,
          armadoId: p.armadoId,
          camaId: p.camaId,
        }),
      ),
    presentar,
    traducirErrorAlModificarLaEstadia,
  );
}

/** Vincula UNA habitación con un cliente que ya existe (una sola vez: después no se cambia ni se quita). */
export function vincularLaHabitacionConCliente(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeModificarLaEstadia>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeVincularLaEstadia,
    (p) =>
      siEsDeLaSucursal([() => esEstadiaDeLaSucursal(d, contexto, sucursalId, p.estadiaId)], () =>
        d.casosDeUso().vincularEstadiaConCliente(contexto, {
          estadiaId: p.estadiaId,
          parteId: p.parteId,
        }),
      ),
    (s) => ({ estadiaId: s.estadiaId, yaEstaba: s.yaEstaba }),
    traducirErrorAlModificarLaEstadia,
  );
}

export type DependenciasDeClientesDeLaReserva = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeClientes"]>, "buscarPartes">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Un cliente para elegir o para nombrar en la tarjeta. */
export type ClienteDeLaReserva = Readonly<{ id: string; nombre: string; activo: boolean }>;

/** Cuántos clientes se ofrecen como máximo (una página de la búsqueda de Clientes). */
const CLIENTES_A_OFRECER = 100;

/**
 * Los clientes para «Vincular cliente» y para nombrar el cliente de cada habitación: los que tienen el rol cliente (también los desactivados, para nombrar uno ya vinculado; la pantalla ofrece solo los
 * activos). Es una LECTURA con el permiso de Clientes (`partes.ver`): sin él, o ante cualquier fallo, `null` y la pantalla no ofrece vincular ni nombra (nunca bloquea la ficha). Límite: una página.
 */
export async function clientesParaLaReserva(
  d: DependenciasDeClientesDeLaReserva,
  contexto: ContextoOperativo,
): Promise<readonly ClienteDeLaReserva[] | null> {
  try {
    const pagina = await d.consultas().buscarPartes(contexto, {
      rol: "CUSTOMER",
      incluirDesactivadas: true,
      limite: CLIENTES_A_OFRECER,
    });
    if (!pagina.ok) return null;
    return pagina.valor.partes.map((p) => ({ id: p.id, nombre: p.nombre, activo: p.activa }));
  } catch (excepcion) {
    // Una ayuda: nunca bloquea la ficha. El fallo queda registrado (con su referencia) y no se muestra.
    void aRespuestaDeExcepcion(excepcion, d.respuesta);
    return null;
  }
}

/**
 * La ficha que ya tiene el documento del titular, para proponer vincularla en vez de crear otra. Solo lee, con `partes.ver`: sin él, sin documento completo, con pasaporte (la estadía no guarda el país) o ante
 * cualquier fallo, `null` y la pantalla queda como siempre.
 */
export async function fichaDelTitularDeLaReserva(
  d: Readonly<{
    consultas: () => Pick<ReturnType<Web["consultasDeClientes"]>, "parteConDocumento">;
    respuesta: DependenciasDeRespuesta;
  }>,
  contexto: ContextoOperativo,
  titular: Readonly<{ documentoTipo: string | null; documentoNumero: string | null }>,
): Promise<ClienteDeLaReserva | null> {
  const { documentoTipo: tipo, documentoNumero: numero } = titular;
  if (tipo === null || numero === null || tipo === "PASAPORTE") return null;
  try {
    const hallada = await d.consultas().parteConDocumento(contexto, { tipo, numero });
    if (!hallada.ok || hallada.valor === null) return null;
    const { id, nombre, activa } = hallada.valor;
    return { id, nombre, activo: activa };
  } catch (excepcion) {
    void aRespuestaDeExcepcion(excepcion, d.respuesta);
    return null;
  }
}
