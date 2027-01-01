import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { HABITACIONES_DE_UNA_RESERVA } from "../modulos/reservas/publico";
import { aRespuestaDeExcepcion } from "./a-respuesta";
import { leerElPedidoDeCrearReserva } from "./entradas-de-cargar-reserva";
import { accionDeReservas, respuestaGenericaDeReservas } from "./errores-de-reservas";
import {
  conError,
  habitacionesDeLaSucursal,
  hoyDe,
  tiposDeLaSucursal,
  type DependenciasDeReservasWeb,
} from "./reservas-web-listas";
import { siEsDeLaSucursal, sonHabitacionesDeLaSucursal } from "./reservas-web-pertenencia";

/**
 * La pantalla «Cargar reserva» de Reservas (maqueta v1, DEC-RES-043): lo que el formulario ofrece (las habitaciones de la sucursal de trabajo con los armados que admiten y las camas de cada armado)
 * y crear UNA reserva con varias habitaciones, todo o nada. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next (igual que `bloqueos-web.ts`). JUNTA lecturas que ya
 * existen (habitaciones, tipos, armados admitidos y armados con sus camas) sin ampliar ninguna.
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/cargar-reserva-web.test.ts`):
 *  - **El permiso es del caso de uso y de las consultas** (`estadias.crear`, `habitaciones.ver`, `tipos_de_habitacion.ver`, `armados.ver`; DEC-RES-039: sin permiso nuevo). Acá no se decide ninguno:
 *    con el módulo en desarrollo, sin el permiso o sin el módulo sale el motivo del guard, sin dato alguno.
 *  - **La sucursal la pone el servidor** (`sucursalId` llega ya resuelta, nunca del pedido): vacía cierra con el genérico, nunca se asume «todas». Una habitación de otra sucursal o de otra empresa es
 *    indistinguible de una que no existe: el genérico. La empresa y la persona, también las pone el servidor.
 *  - **Solo se ofrece lo que se puede armar**: una habitación entra a la lista si tiene tipo hoy y admite algún armado ACTIVO con al menos una cama activa (un armado sin camas no se ofrece,
 *    DEC-RES-075: «Guardar» quedaba apagado para siempre); de cada armado, solo sus camas activas.
 *  - **Falta asignar un armado** (DEC-RES-074): si hay habitaciones con tipo y NINGUNA admite un armado activo, se avisa; con armados asignados pero sin camas no, porque el aviso no sería cierto.
 *  - **Repetir no duplica.** El id de la reserva y el de cada estadía los fija la página: el mismo pedido otra vez devuelve lo ya cargado (`yaExistia`), con el mismo número y sin escribir de nuevo.
 *  - **Todo o nada.** Una habitación ocupada, un armado que la habitación no admite o un dato inválido: no se guarda nada (ni el número). Todo resultado sale por el camino común (`aRespuesta`, ADR-016).
 *  - **Nada de más sale.** Lista blanca campo por campo.
 */

export type ProductoParaLaReserva = Readonly<{
  /** El id del armado. */
  id: string;
  nombre: string;
  plazas: number;
  /** Las camas activas que ofrece. */
  camas: readonly Readonly<{ id: string; nombre: string; descripcion: string }>[];
}>;

export type HabitacionParaLaReserva = Readonly<{
  id: string;
  nombre: string;
  /** El nombre del tipo que rige hoy. */
  tipo: string;
  /** Los armados activos y con camas que admite (al menos uno). */
  productos: readonly ProductoParaLaReserva[];
}>;

/** `hoy`: el día de negocio de Argentina (`aaaa-mm-dd`); `maximoDeHabitaciones`: el tope de una reserva. */
export type CargaDeReservaParaLaPantalla = Readonly<{
  hoy: string;
  maximoDeHabitaciones: number;
  habitaciones: readonly HabitacionParaLaReserva[];
  /** Hay habitaciones y ninguna tiene un armado activo asignado. */
  faltaAsignarArmado: boolean;
  /** Habitaciones con armado asignado en las que ningún armado tiene camas: no se pueden elegir y se dice (DEC-RES-171). */
  sinCamas: readonly string[];
}>;

/** Lo que se ofrece para cargar una reserva en la sucursal de trabajo. Es una LECTURA: no escribe ni audita. Sin sucursal, el genérico. */
export async function verLaCargaDeReserva(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<CargaDeReservaParaLaPantalla>> {
  if (sucursalId === "") return respuestaGenericaDeReservas();
  const hoy = hoyDe(contexto);
  if (!hoy.ok) return conError(hoy.error, d);
  try {
    const habitaciones = await habitacionesDeLaSucursal(d, contexto, sucursalId);
    if (!habitaciones.ok) return conError(habitaciones.error, d);
    const tipos = await tiposDeLaSucursal(d, contexto, sucursalId);
    if (!tipos.ok) return conError(tipos.error, d);
    const admitidos = await d.consultas().armadosDeLasHabitaciones(contexto, { sucursalId });
    if (!admitidos.ok) return conError(admitidos.error, d);
    const armados = await d.consultas().listarArmados(contexto, { incluirInactivos: false });
    if (!armados.ok) return conError(armados.error, d);
    const nombresDeTipo = new Map(tipos.valor.map((t) => [t.tipo.id, t.tipo.nombre]));
    const productos = new Map<string, ProductoParaLaReserva>(
      armados.valor
        .filter((f) => f.armado.activo)
        .map((f) => [
          f.armado.id,
          {
            id: f.armado.id,
            nombre: f.armado.nombre,
            plazas: f.armado.plazas,
            camas: f.camas
              .filter((c) => c.activa)
              .map((c) => ({ id: c.id, nombre: c.nombre, descripcion: c.descripcion })),
          },
        ]),
    );
    const ofrecidas: HabitacionParaLaReserva[] = [];
    let conTipo = 0;
    let conArmado = 0;
    const sinCamas: string[] = [];
    for (const h of habitaciones.valor) {
      const tipo = h.tipo === null ? undefined : nombresDeTipo.get(h.tipo.tipoId);
      if (tipo === undefined) continue;
      conTipo += 1;
      const asignados = admitidos.valor
        .filter((a) => a.activa && a.habitacionId === h.habitacion.id)
        .map((a) => productos.get(a.armadoId))
        .filter((p): p is ProductoParaLaReserva => p !== undefined);
      if (asignados.length > 0) conArmado += 1;
      const admitidas = asignados.filter((p) => p.camas.length > 0);
      if (admitidas.length === 0) {
        if (asignados.length > 0) sinCamas.push(h.habitacion.nombre);
        continue;
      }
      ofrecidas.push({
        id: h.habitacion.id,
        nombre: h.habitacion.nombre,
        tipo,
        productos: admitidas,
      });
    }
    return {
      ok: true,
      dato: {
        hoy: hoy.valor,
        maximoDeHabitaciones: HABITACIONES_DE_UNA_RESERVA.maximo,
        habitaciones: ofrecidas,
        faltaAsignarArmado: conTipo > 0 && conArmado === 0,
        sinCamas: sinCamas.sort((a, b) => a.localeCompare(b, "es", { numeric: true })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/**
 * Crea la reserva con sus habitaciones; devuelve el id, el número legible, cuántas habitaciones lleva y si ya existía (el mismo id y el mismo contenido otra vez). El huésped se copia a cada
 * habitación; la nota es de la reserva.
 */
export function crearLaReserva(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<
  Respuesta<
    Readonly<{ reservaId: string; numero: number; habitaciones: number; yaExistia: boolean }>
  >
> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeCrearReserva,
    (p) =>
      siEsDeLaSucursal(
        [
          () =>
            sonHabitacionesDeLaSucursal(
              d,
              contexto,
              sucursalId,
              p.habitaciones.map((h) => h.habitacionId),
            ),
        ],
        () =>
          d.casosDeUso().crearReserva(contexto, {
            id: p.claveDeCreacion,
            nota: p.nota,
            habitaciones: p.habitaciones.map((h) => ({
              id: h.id,
              habitacionId: h.habitacionId,
              entrada: h.entrada,
              salida: h.salida,
              armadoId: h.armadoId,
              camaId: h.camaId,
              titular: p.titular,
              telefono: p.telefono,
              email: p.email,
              documentoTipo: p.documentoTipo,
              documentoNumero: p.documentoNumero,
              adultos: h.adultos,
              menores: h.menores,
            })),
          }),
      ),
    (s) => ({
      reservaId: s.reserva.id,
      numero: s.reserva.numero,
      habitaciones: s.estadias.length,
      yaExistia: s.yaExistia,
    }),
  );
}
