import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { plazasDe, type OpcionDeGrupo } from "./modelo-de-armados";
import {
  diaSiguiente,
  fechaDeReservas,
  puede,
  textosDeLasVentanas,
  type HabitacionDeLaLista,
  type OfertasDeLaPantalla,
  type TextosDeLasVentanas,
} from "./modelo-de-reservas";

/**
 * El modelo de vista de «Habitaciones» (PR-RES-1, DEC-RES-030): lo que se ve en cada tarjeta y en cada ventana de la lista de habitaciones. Comparte con «Tipos de habitación» las reglas y
 * los formateadores de `modelo-de-reservas.ts` (ofertas, fechas y textos de las ventanas); las pruebas están en `test/web/reservas-modelo.test.ts`.
 */

type FilaDeHabitacion = Readonly<{
  id: string;
  version: number;
  nombre: string;
  /** «Dada de baja»; `null` si se ofrece. */
  marca: string | null;
  /** «Doble · entrada 14:00 · salida 10:00». */
  detalle: string;
  /** «Pasa a Suite el 01/03/2027»; `null` sin cambio cargado. */
  proximoTipo: string | null;
  /** «Se da de baja el 31/03/2027»; `null` sin baja cargada. */
  bajaProgramada: string | null;
  editar: Readonly<{
    texto: string;
    titulo: string;
    nombre: string;
    horaEntrada: string;
    horaSalida: string;
  }> | null;
  /** Con los tipos activos que puede tomar (todos menos el de hoy). */
  cambiarTipo: Readonly<{
    texto: string;
    titulo: string;
    opciones: readonly Readonly<{ valor: string; etiqueta: string }>[];
  }> | null;
  darDeBaja: Readonly<{ texto: string; titulo: string }> | null;
  /** Los armados que admite, por nombre («Matrimonial, Single») o «Sin armados»; `null` si no se pudieron leer los armados. */
  armadosAdmitidos: string | null;
  /** «Armados» con su ventana y lo que admite hoy; `null` sin la oferta, sin poder leer los armados o si está dada de baja. */
  armados: Readonly<{
    texto: string;
    titulo: string;
    grupo: string;
    opciones: readonly OpcionDeGrupo[];
    elegidos: readonly string[];
  }> | null;
  /** «Reactivar · Doble 6» y lo que se reactiva («Doble 6 · Doble»); `null` sin la oferta o si no está dada de baja. */
  reactivar: Readonly<{ texto: string; titulo: string; detalle: string }> | null;
}>;

export type ListaDeHabitacionesArmada = Readonly<{
  /** «Agregar habitación» con los tipos activos y las horas de siempre; `null` sin la oferta o sin tipos activos. */
  agregar: Readonly<{
    texto: string;
    horaEntrada: string;
    horaSalida: string;
  }> | null;
  /** Sin tipos activos y con la oferta de agregar: el enlace a «Tipos de habitación» en lugar de «Agregar habitación». */
  irATipos: Readonly<{ texto: string }> | null;
  /** Los tipos activos de la sucursal, para elegir al agregar o al cambiar de tipo. */
  tiposActivos: readonly Readonly<{ valor: string; etiqueta: string }>[];
  hoy: string;
  /** La primera fecha que se ofrece para una baja (mañana). */
  minimoDeBaja: string;
  filas: readonly FilaDeHabitacion[];
  textos: TextosDeLasVentanas;
}>;

/** Las horas que trae una habitación nueva (las del dominio de reservas, `HORA_DE_ENTRADA_POR_DEFECTO` y `HORA_DE_SALIDA_POR_DEFECTO`): las repite la prueba contra el dominio. */
export const HORAS_POR_DEFECTO = { entrada: "14:00", salida: "10:00" } as const;

/** Los armados del catálogo y cuáles admite cada habitación (lo que entrega la composición); sin ellos (`null`) no hay botón «Armados». */
export type DatosDeLosArmadosDeLasHabitaciones = Readonly<{
  armados: readonly Readonly<{ id: string; nombre: string; plazas: number; activo: boolean }>[];
  admitidos: readonly Readonly<{ habitacionId: string; armadoId: string }>[];
}>;

/** Los armados del catálogo que admite la habitación, en el orden del catálogo. */
const admitidosDe = (
  habitacionId: string,
  datos: DatosDeLosArmadosDeLasHabitaciones,
): DatosDeLosArmadosDeLasHabitaciones["armados"] =>
  datos.armados.filter((a) =>
    datos.admitidos.some((x) => x.habitacionId === habitacionId && x.armadoId === a.id),
  );

export function armarLasHabitaciones(
  datos: Readonly<{
    hoy: string;
    habitaciones: readonly HabitacionDeLaLista[];
    tipos: readonly Readonly<{ id: string; nombre: string; activo: boolean }>[];
    /** Los armados que se leyeron; `null` o ausente si no se pudieron leer (sin permiso, por ejemplo). */
    armados?: DatosDeLosArmadosDeLasHabitaciones | null | undefined;
  }>,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto = {},
): ListaDeHabitacionesArmada {
  const tiposActivos = datos.tipos
    .filter((t) => t.activo)
    .map((t) => ({ valor: t.id, etiqueta: t.nombre }));
  const agrega = puede(ofertas.crearHabitacion);
  const textoEditar = texto(d, "reservas.habitaciones.editar");
  const textoCambiar = texto(d, "reservas.habitaciones.cambiar_tipo");
  const textoBaja = texto(d, "reservas.habitaciones.dar_de_baja");
  const textoReactivar = texto(d, "salon.texto.admin_reactivar");
  const textoArmados = texto(d, "reservas.habitaciones.armados");
  const armadosLeidos = datos.armados ?? null;
  return {
    agregar:
      agrega && tiposActivos.length > 0
        ? {
            texto: texto(d, "reservas.habitaciones.agregar"),
            horaEntrada: HORAS_POR_DEFECTO.entrada,
            horaSalida: HORAS_POR_DEFECTO.salida,
          }
        : null,
    irATipos:
      agrega && tiposActivos.length === 0 ? { texto: texto(d, "reservas.tipos.titulo") } : null,
    tiposActivos,
    hoy: datos.hoy,
    minimoDeBaja: diaSiguiente(datos.hoy),
    textos: textosDeLasVentanas(d),
    filas: datos.habitaciones.map((h) => {
      const tipo = h.tipo?.nombre ?? "";
      const admitidos = armadosLeidos === null ? [] : admitidosDe(h.id, armadosLeidos);
      return {
        id: h.id,
        version: h.version,
        nombre: h.nombre,
        marca: h.dadaDeBaja ? texto(d, "reservas.habitaciones.dada_de_baja") : null,
        detalle: [
          ...(tipo === "" ? [] : [tipo]),
          texto(d, "reservas.habitaciones.horas", { entrada: h.horaEntrada, salida: h.horaSalida }),
        ].join(" · "),
        proximoTipo:
          h.proximoTipo === null
            ? null
            : texto(d, "reservas.habitaciones.proximo_tipo", {
                tipo: h.proximoTipo.nombre,
                fecha: fechaDeReservas(h.proximoTipo.vigenteDesde),
              }),
        bajaProgramada:
          h.bajaProgramada === null || h.dadaDeBaja
            ? null
            : texto(d, "reservas.habitaciones.baja_programada", {
                fecha: fechaDeReservas(h.bajaProgramada),
              }),
        editar:
          !h.dadaDeBaja && puede(ofertas.editarHabitacion)
            ? {
                texto: textoEditar,
                titulo: `${textoEditar} · ${h.nombre}`,
                nombre: h.nombre,
                horaEntrada: h.horaEntrada,
                horaSalida: h.horaSalida,
              }
            : null,
        cambiarTipo:
          !h.dadaDeBaja && puede(ofertas.editarHabitacion)
            ? {
                texto: textoCambiar,
                titulo: `${textoCambiar} · ${h.nombre}`,
                opciones: tiposActivos.filter((t) => t.valor !== h.tipo?.id),
              }
            : null,
        darDeBaja:
          !h.dadaDeBaja && puede(ofertas.darDeBajaHabitacion)
            ? { texto: textoBaja, titulo: `${textoBaja} · ${h.nombre}` }
            : null,
        armadosAdmitidos:
          armadosLeidos === null
            ? null
            : admitidos.length === 0
              ? texto(d, "reservas.habitaciones.sin_armados")
              : admitidos.map((a) => a.nombre).join(", "),
        armados:
          armadosLeidos !== null && !h.dadaDeBaja && puede(ofertas.editarHabitacion)
            ? {
                texto: textoArmados,
                titulo: `${texto(d, "reservas.habitaciones.armados.titulo")} · ${h.nombre}`,
                grupo: texto(d, "reservas.habitaciones.armados.admite"),
                opciones: armadosLeidos.armados
                  .filter((a) => a.activo || admitidos.some((x) => x.id === a.id))
                  .map((a) => ({ id: a.id, etiqueta: `${a.nombre} · ${plazasDe(a.plazas, d)}` })),
                elegidos: admitidos.map((a) => a.id),
              }
            : null,
        reactivar:
          h.dadaDeBaja && puede(ofertas.reactivarHabitacion)
            ? {
                texto: textoReactivar,
                titulo: `${textoReactivar} · ${h.nombre}`,
                detalle: [h.nombre, ...(tipo === "" ? [] : [tipo])].join(" · "),
              }
            : null,
      };
    }),
  };
}
