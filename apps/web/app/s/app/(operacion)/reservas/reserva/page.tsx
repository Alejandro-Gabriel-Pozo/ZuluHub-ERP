import { conTitulo, pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { ofertasDeReservas } from "../../../../../../servidor/ofertas-de-reservas";
import {
  cargarLaFichaDelTitular,
  cargarLaReserva,
  cargarLosClientesDeLaReserva,
  cargarLosFolios,
} from "../../../../../../servidor/reserva-de-reservas";
import {
  cargarLoACuentaAlSalir,
  cargarLosSaldosAlSalir,
} from "../../../../../../servidor/salida-de-la-reserva";
import { cargarLaCargaDeReserva, nuevaClaveDeReservas } from "../../../../../../servidor/reservas";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import type { AccionDeFormulario } from "../../../../../../ui/patrones/FormularioDeAccion.cliente";
import type {
  AccionDeLaHabitacion,
  EstadoDeLaTarjeta,
  NocheDeLaTarjeta,
} from "../../../../../../ui/plantillas/reservas/vista-de-la-reserva";
import type { AccionesDeLaNoche } from "../../../../../../ui/plantillas/reservas/VentanasDelPrecio.cliente";
import type { VerElReparto } from "../../../../../../ui/plantillas/reservas/vista-de-la-reserva";
import type { AccionesLigadas } from "../../../../../../ui/plantillas/reservas/AccionesDeLaHabitacion.cliente";
import { cobroDeSenasEncendido } from "../../../../../../servidor/cobro-de-la-estadia";
import { ofertaConNombreDelPermiso } from "../../../../../../servidor/permisos-de-la-persona";
import { armarLaReserva } from "../../../../../../ui/plantillas/reservas/modelo-de-la-reserva";
import { PantallaDeLaReserva } from "../../../../../../ui/plantillas/reservas/PantallaDeLaReserva";
import type { AccionesDeModificar } from "../../../../../../ui/plantillas/reservas/VentanasDeModificarLaHabitacion.cliente";
import {
  cambiarProductoDeLaHabitacionAccion,
  cancelarEstadiaAccion,
  editarHabitacionDeLaReservaAccion,
  marcarNoShowAccion,
  noPermitirConsumosAccion,
  volverAPermitirConsumosAccion,
  registrarEntradaAccion,
  registrarSalidaAccion,
  reprogramarHabitacionDeLaReservaAccion,
  vincularFichaDelTitularAccion,
  vincularHabitacionConClienteAccion,
} from "../../../acciones-de-reservas";
import { deshacerCambioAccion } from "../../../acciones-de-deshacer-de-reservas";
import {
  ajustarPrecioDeLaNocheAccion,
  copiarPrecioDeLaNocheAccion,
  darCortesiaDeLaNocheAccion,
  ponerPrecioAccion,
  verRepartoAccion,
  quitarPrecioDeLaNocheAccion,
} from "../../../acciones-del-precio";

/** La acción de servidor de cada botón, ya ligada a su estadía. */
const ligar = (
  accion: AccionDeLaHabitacion,
  estadiaId: string,
  version: number,
  estado: EstadoDeLaTarjeta,
  saldoVisto: string,
): AccionDeFormulario => {
  switch (accion) {
    case "entrada":
      return registrarEntradaAccion.bind(null, estadiaId);
    case "salida":
      return registrarSalidaAccion.bind(null, estadiaId, saldoVisto);
    case "no_show":
      return marcarNoShowAccion.bind(null, estadiaId);
    case "cancelar":
      return cancelarEstadiaAccion.bind(null, estadiaId);
    case "deshacer":
      return deshacerCambioAccion.bind(null, estadiaId, version, nuevaClaveDeReservas(), estado);
  }
};

/** Las acciones del precio de una noche, ya ligadas; solo las que la tarjeta ofrece. */
const accionesDeLaNoche = (estadiaId: string, n: NocheDeLaTarjeta): AccionesDeLaNoche => ({
  ...(n.editar
    ? {
        editar: ajustarPrecioDeLaNocheAccion.bind(
          null,
          estadiaId,
          nuevaClaveDeReservas(),
          n.conceptos.map(({ id, importe }) => ({ id, importe })),
        ),
      }
    : {}),
  ...(n.quitar
    ? {
        quitar: quitarPrecioDeLaNocheAccion.bind(
          null,
          estadiaId,
          nuevaClaveDeReservas(),
          n.conceptos.map((c) => c.id),
        ),
      }
    : {}),
  ...(n.cortesia
    ? {
        cortesia: darCortesiaDeLaNocheAccion.bind(
          null,
          estadiaId,
          nuevaClaveDeReservas(),
          n.noche,
          n.conceptos.map((c) => c.id),
        ),
      }
    : {}),
  ...(n.copiar
    ? { copiar: copiarPrecioDeLaNocheAccion.bind(null, estadiaId, nuevaClaveDeReservas(), n.noche) }
    : {}),
});

// `/reservas/reserva?id=<reserva>` (maqueta v1 del dueño, DEC-RES-046): la reserva con el huésped y una tarjeta por habitación; cada una ofrece la entrada, la salida, «No se presentó» y «Cancelar» (con su motivo)
// según su estado y el permiso de ESA acción (una ayuda: el servidor decide al ejecutar). De la dirección solo viene el id de la reserva: uno mal escrito, inexistente o de otra sucursal u otra empresa sale como el
// genérico, sin datos. La empresa, la persona y la sucursal las pone el servidor. Del dinero, solo el precio (DEC-RES-082). Cada habitación abierta suma «Editar», «Reprogramar», «Cambiar producto» y «Vincular cliente» (DEC-RES-049), con la estadía y la versión ligadas. La estadía de cada acción se liga con `.bind`: repetir una acción es inocuo (el caso de uso devuelve lo ya hecho).
export default async function PaginaDeLaReserva({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await searchParams;
  return pantallaDeOperacion({ titulo: "reservas.menu.area" }, async ({ contexto }) => {
    const respuesta = await cargarLaReserva(contexto, typeof id === "string" ? id : "");
    if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
    const ofertas = await ofertasDeReservas(contexto);
    // Lo que se ofrece para cambiar (DEC-RES-049) se lee solo con el permiso de editar; sin él o ante un fallo, no se ofrece (la ficha se ve igual).
    const [productos, clientes] = ofertas.editarEstadia
      ? [await cargarLaCargaDeReserva(contexto), await cargarLosClientesDeLaReserva(contexto)]
      : [null, null];
    // La ficha del documento se busca solo si se puede vincular y a alguna habitación le falta cliente.
    const faltaVincular =
      ofertas.editarEstadia && respuesta.dato.habitaciones.some((h) => !h.conCliente);
    // Lo que queda sin cobrar en las habitaciones en la casa: se avisa al registrar la salida.
    const enLaCasa = ofertas.registrarSalida
      ? respuesta.dato.habitaciones.filter((h) => h.estado === "EN_CASA").map((h) => h.id)
      : [];
    const saldosAlSalir = await cargarLosSaldosAlSalir(contexto, enLaCasa);
    // Lo que debe quien recibió una factura a cuenta: solo se dice, no cambia lo que se confirma.
    const aCuentaAlSalir = await cargarLoACuentaAlSalir(contexto, enLaCasa);
    // Por qué sigue abierta la cuenta de las habitaciones que ya no están.
    const folios = ofertas.verCuenta
      ? await cargarLosFolios(
          contexto,
          respuesta.dato.habitaciones
            .filter((h) => ["FINALIZADA", "CANCELADA", "NO_SHOW"].includes(h.estado))
            .map((h) => h.id),
        )
      : {};
    const haySaldoAlSalir = Object.keys(saldosAlSalir).length > 0;
    // Solo si alguna habitación tiene algo por cobrar: la oferta nombra el primer permiso que falte (DEC-PAN-138).
    let cobro = null;
    const enElPlan =
      (respuesta.dato.habitaciones.some((h) => h.porCobrar) || haySaldoAlSalir) &&
      (await cobroDeSenasEncendido(contexto));
    if (enElPlan) {
      cobro = await ofertaConNombreDelPermiso(contexto, "reservas.registrar_cobro");
      if (cobro.permitida) {
        cobro = await ofertaConNombreDelPermiso(contexto, "ingresos_de_dinero.registrar");
      }
    }
    // Solo si alguna habitación es de una fecha que todavía no llegó y no se la puede cambiar (DEC-PAN-138).
    const faltaReprogramar =
      !ofertas.reprogramarEstadia &&
      respuesta.dato.habitaciones.some(
        (h) => h.estado === "CONFIRMADA" && h.entrada > respuesta.dato.hoy,
      );
    const motivoDeReprogramar = faltaReprogramar
      ? (await ofertaConNombreDelPermiso(contexto, "estadias.reprogramar")).motivo
      : null;
    // Cargar el recargo se ofrece solo a quien entró antes o sale tarde; nombra el primer permiso que falte (DEC-PAN-138).
    let cargoALaHabitacion = null;
    if (
      respuesta.dato.habitaciones.some(
        (h) => h.horario?.tipo === "ENTRO_ANTES" || h.horario?.tipo === "SALIDA_TARDE",
      )
    ) {
      for (const accion of [
        "estadias.cargar_consumo",
        "cuentas.abrir",
        "cuentas.agregar_linea",
        "cuentas.cerrar",
        // Sin estos dos la venta no abre.
        "ventas.ver",
        "productos.ver",
      ] as const) {
        cargoALaHabitacion = await ofertaConNombreDelPermiso(contexto, accion);
        if (!cargoALaHabitacion.permitida) break;
      }
    }
    const reserva = armarLaReserva(respuesta.dato, ofertas, {
      motivoDeReprogramar,
      cargoALaHabitacion,
      cobro,
      saldosAlSalir,
      aCuentaAlSalir,
      folios,
      cobroEnElPlan: enElPlan,
      productos: productos?.ok === true ? productos.dato.habitaciones : null,
      clientes,
      fichaDelTitular: faltaVincular
        ? await cargarLaFichaDelTitular(contexto, respuesta.dato.huesped)
        : null,
    });
    const acciones: Record<string, AccionesLigadas> = {};
    const modificar: Record<string, AccionesDeModificar> = {};
    for (const t of reserva.habitaciones.tarjetas) {
      const ligadas: Record<string, AccionDeFormulario> = {};
      for (const b of t.botones) {
        ligadas[b.accion] = ligar(b.accion, t.id, t.version, t.estado, b.saldo?.visto ?? "");
      }
      acciones[t.id] = ligadas;
      // La estadía y la versión que se ve viajan ligadas (no en un campo): con otra versión en la base, el servidor rechaza sin pisar.
      const m = t.modificar;
      modificar[t.id] = {
        ...(m.editar === null
          ? {}
          : { editar: editarHabitacionDeLaReservaAccion.bind(null, t.id, t.version) }),
        ...(m.reprogramar === null
          ? {}
          : { reprogramar: reprogramarHabitacionDeLaReservaAccion.bind(null, t.id, t.version) }),
        ...(m.producto === null
          ? {}
          : { producto: cambiarProductoDeLaHabitacionAccion.bind(null, t.id, t.version) }),
        ...(m.cliente === null
          ? {}
          : { cliente: vincularHabitacionConClienteAccion.bind(null, t.id) }),
      };
    }
    const consumos: Record<string, AccionDeFormulario> = {};
    for (const t of reserva.habitaciones.tarjetas) {
      const cambio = t.consumos?.cambio;
      if (cambio === "no_permitir") consumos[t.id] = noPermitirConsumosAccion.bind(null, t.id);
      if (cambio === "permitir") consumos[t.id] = volverAPermitirConsumosAccion.bind(null, t.id);
    }
    // El precio de cada noche: la clave del envío nace acá y viaja ligada con lo que se vio.
    const precios: Record<string, Record<string, AccionesDeLaNoche>> = {};
    for (const t of reserva.habitaciones.tarjetas) {
      precios[t.id] = Object.fromEntries(
        (t.precio?.noches ?? []).map((n) => [n.noche, accionesDeLaNoche(t.id, n)]),
      );
    }
    const poner: Record<string, AccionDeFormulario> = {};
    const repartos: Record<string, VerElReparto> = {};
    for (const t of reserva.habitaciones.tarjetas) {
      const p = t.precio?.poner;
      if (p?.tipo !== "VENTANA") continue;
      repartos[t.id] = verRepartoAccion.bind(null, t.id);
      poner[t.id] = ponerPrecioAccion.bind(
        null,
        t.id,
        nuevaClaveDeReservas(),
        p.tarifas.map(({ tarifaId, visto }) => ({ tarifaId, visto })),
      );
    }
    // DEC-PAN-138: quien lo apaga sin poder volver a prenderlo tiene que saber a quién pedírselo.
    const motivoDeConsumos = ofertas.habilitarConsumos
      ? null
      : (await ofertaConNombreDelPermiso(contexto, "estadias.habilitar_consumos")).motivo;
    const motivoDeCompletar = ofertas.editarCliente
      ? null
      : (await ofertaConNombreDelPermiso(contexto, "partes.editar")).motivo;
    return conTitulo(
      reserva.titulo,
      <PantallaDeLaReserva
        reserva={reserva}
        acciones={acciones}
        consumos={consumos}
        motivoDeConsumos={motivoDeConsumos}
        motivoDeCompletar={motivoDeCompletar}
        modificar={modificar}
        precios={precios}
        poner={poner}
        repartos={repartos}
        vincularFicha={
          reserva.ficha?.tipo === "VINCULAR"
            ? vincularFichaDelTitularAccion.bind(null, respuesta.dato.id, reserva.ficha.parteId)
            : undefined
        }
      />,
    );
  });
}
