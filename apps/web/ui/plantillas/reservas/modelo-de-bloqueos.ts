import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  diaSiguiente,
  fechaDeReservas,
  puede,
  textosDeLasVentanas,
  type OfertasDeLaPantalla,
  type TextosDeLasVentanas,
} from "./modelo-de-reservas";
import { cuandoBloquea } from "./cuando-bloquea";
import { momento } from "./horario-de-bloqueo";
import { rutaDeLaReserva } from "./rutas-de-reservas";

/**
 * El modelo de vista de «Bloqueos» (maqueta v6/v7 del dueño, 12/12/2026; DEC-RES-032 y 034): lo que se ve en cada tarjeta y en cada ventana de la lista de bloqueos de la sucursal. Puro: sin
 * React ni servidor; comparte con «Habitaciones» y «Tipos de habitación» los formateadores de `modelo-de-reservas.ts`. Las pruebas están en `test/web/modelo-de-bloqueos.test.ts`.
 *
 * Reglas:
 *  - **Cada botón sale solo con su oferta** (`bloqueos.crear`, `bloqueos.levantar`; solo una ayuda, decide el guard). Un operador sin «Levantar» ve la lista sin ese botón.
 *  - **Sin habitaciones no se bloquea**: «Bloquear habitación» no sale si no hay una habitación que ofrecer.
 *  - **Un levantado se ve como tal** («Levantado desde el 15/12/2026») y no se vuelve a levantar; uno en curso avisa que se levanta desde hoy.
 *  - **Las fechas se muestran dd/mm/aaaa** con el formateador único; una fecha que no lo es falla cerrada. «Hasta» es el día de salida: la ventana lo dice con la línea de las noches.
 */

type Opciones = readonly Readonly<{ valor: string; etiqueta: string }>[];

/** Los textos de las ventanas de bloqueos: los de las demás ventanas de Reservas más los propios. `noche` y `noches` traen sus marcadores (`{n}`, `{fecha}`) para llenarlos al elegir las fechas. */
export type TextosDeBloqueos = TextosDeLasVentanas &
  Readonly<{
    habitacion: string;
    desde: string;
    hasta: string;
    motivo: string;
    levantar: string;
    noche: string;
    noches: string;
    afectada: string;
    afectadas: string;
    bloquearIgual: string;
    hora: string;
    sinFin: string;
    faltanHoras: string;
    finAntes: string;
    afectadaEnHoras: string;
    afectadasEnHoras: string;
  }>;

/** Una reserva abierta, para avisar antes de bloquear sobre ella. `linea` ya viene armada. */
export type ReservaAbierta = Readonly<{
  id: string;
  habitacionId: string;
  desde: string;
  hasta: string;
  linea: string;
  /** Cuándo está en la habitación, con sus horas; `desde` `null` si ya entró. */
  presente: Readonly<{ desde: string | null; hasta: string }>;
}>;

/** Las reservas de esa habitación con alguna noche en `[desde, hasta)` (la noche del día `hasta` no se toca). Sin las dos fechas, ninguna. */
export function reservasEnLasNoches(
  reservas: readonly ReservaAbierta[],
  habitacionId: string,
  desde: string,
  hasta: string,
): readonly ReservaAbierta[] {
  if (desde === "" || hasta === "" || hasta <= desde) return [];
  return reservas.filter(
    (r) => r.habitacionId === habitacionId && r.desde < hasta && desde < r.hasta,
  );
}

/** Lo cargado en la ventana. Las horas, `""` sin cargar. */
export type PedidoEnLaVentana = Readonly<{
  desde: string;
  hasta: string;
  horaDesde: string;
  horaHasta: string;
  sinFin: boolean;
}>;

/**
 * Qué falta para poder enviar: `incompleto` (sin texto: faltan datos), `FALTAN_HORAS` (una sola), `FIN_ANTES` (con horas, el fin no es posterior al inicio) o `listo`. El horario ya pasado lo
 * decide el servidor.
 */
export function estadoDelPedido(
  p: PedidoEnLaVentana,
): "listo" | "incompleto" | "FALTAN_HORAS" | "FIN_ANTES" {
  if (p.sinFin) return p.desde === "" ? "incompleto" : "listo";
  if ((p.horaDesde === "") !== (p.horaHasta === "")) return "FALTAN_HORAS";
  if (p.desde === "" || p.hasta === "") return "incompleto";
  if (p.horaDesde === "") return p.hasta > p.desde ? "listo" : "incompleto";
  return momento(p.hasta, p.horaHasta) > momento(p.desde, p.horaDesde) ? "listo" : "FIN_ANTES";
}

/**
 * Las reservas que hay que aceptar, en dos grupos: las que tienen noches adentro (quedan en «Para resolver») y, con hora o sin fin, las que además están o llegan en esas horas sin ninguna noche
 * adentro.
 */
export function reservasDelPedido(
  reservas: readonly ReservaAbierta[],
  habitacionId: string,
  p: PedidoEnLaVentana,
): Readonly<{
  conNoches: readonly ReservaAbierta[];
  soloEnHoras: readonly ReservaAbierta[];
}> {
  if (estadoDelPedido(p) !== "listo") return { conNoches: [], soloEnHoras: [] };
  // Sin fin, todas las noches desde `desde`.
  const conNoches = reservasEnLasNoches(
    reservas,
    habitacionId,
    p.desde,
    p.sinFin ? "9999-12-31" : p.hasta,
  );
  if (!p.sinFin && p.horaDesde === "") return { conNoches, soloEnHoras: [] };
  const inicio = momento(p.desde, p.horaDesde);
  const fin = p.sinFin ? null : momento(p.hasta, p.horaHasta);
  const soloEnHoras = reservas.filter(
    (r) =>
      r.habitacionId === habitacionId &&
      !conNoches.includes(r) &&
      inicio < r.presente.hasta &&
      (fin === null || (r.presente.desde ?? "") < fin),
  );
  return { conNoches, soloEnHoras };
}

type FilaDeBloqueo = Readonly<{
  id: string;
  /** El nombre de la habitación. */
  habitacion: string;
  /** «Del 15/12/2026 al 18/12/2026 · 3 noches». */
  detalle: string;
  motivo: string;
  /** «Levantado desde el 15/12/2026»; `null` si está vigente. */
  marca: string | null;
  estado: "VIGENTE" | "LEVANTADO" | "TERMINADO";
  /** «El bloqueo terminó el 31/12/2026 a las 16:00.»; solo en uno terminado. */
  terminado: string | null;
  /** «Levantar» con su ventana; `null` sin la oferta o si ya no está vigente. */
  levantar: Readonly<{
    texto: string;
    titulo: string;
    /** «Doble 3 · Del 15/12/2026 al 18/12/2026 · Pintura». */
    detalle: string;
    /** El aviso de uno en curso; `null` si todavía no empezó. */
    enCurso: string | null;
  }> | null;
}>;

export type ListaDeBloqueosArmada = Readonly<{
  /** «Bloquear habitación» con las habitaciones que se ofrecen y la primera fecha elegible (hoy); `null` sin la oferta o sin habitaciones. */
  bloquear: Readonly<{
    texto: string;
    habitaciones: Opciones;
    hoy: string;
    ayer: string;
    manana: string;
    reservas: readonly ReservaAbierta[];
  }> | null;
  /** «Para resolver»: las reservas con noches bajo un bloqueo; `null` sin ninguna. */
  paraResolver: Readonly<{
    titulo: string;
    filas: readonly Readonly<{
      id: string;
      texto: string;
      /** «Ver reserva»; `null` en una estadía suelta. */
      enlace: Readonly<{ href: string; texto: string }> | null;
      /** «Cambiar habitación», con las libres del mismo tipo (sin ninguna, lo dice); `null` sin la oferta. */
      cambiar: Readonly<{
        texto: string;
        titulo: string;
        versionEsperada: number;
        libres: Opciones;
        sinLibres: string;
      }> | null;
    }>[];
  }> | null;
  verLevantados: string;
  /** «No hay bloqueos vigentes.»; `null` si hay alguno vigente. */
  vacio: string | null;
  filas: readonly FilaDeBloqueo[];
  textos: TextosDeBloqueos;
}>;

export type DatosDeLaListaDeBloqueos = Readonly<{
  hoy: string;
  ayer: string;
  ahora: string;
  bloqueos: readonly Readonly<{
    id: string;
    habitacion: string;
    desde: string;
    hasta: string;
    horaDesde: string | null;
    horaHasta: string | null;
    sinFin: boolean;
    noches: number;
    motivo: string;
    estado: "VIGENTE" | "LEVANTADO" | "TERMINADO";
    levantadoDesde: string | null;
  }>[];
  habitaciones: readonly Readonly<{ id: string; nombre: string }>[];
  reservas: readonly Readonly<{
    id: string;
    habitacionId: string;
    titular: string;
    desde: string;
    hasta: string;
    presente: Readonly<{ desde: string | null; hasta: string }>;
  }>[];
  paraResolver: readonly Readonly<{
    estadiaId: string;
    reservaId: string | null;
    titular: string;
    habitacion: string;
    desde: string;
    hasta: string;
    cambio: Readonly<{
      versionEsperada: number;
      libres: readonly Readonly<{ id: string; nombre: string }>[];
    }> | null;
  }>[];
}>;

function textosDeBloqueos(d: DiccionarioResuelto): TextosDeBloqueos {
  return {
    ...textosDeLasVentanas(d),
    habitacion: texto(d, "reservas.bloqueos.habitacion"),
    desde: texto(d, "fiscal.pantalla.listado_rotulo_desde"),
    hasta: texto(d, "fiscal.pantalla.listado_rotulo_hasta"),
    motivo: texto(d, "stock.accion.motivo"),
    levantar: texto(d, "reservas.bloqueos.levantar"),
    noche: texto(d, "reservas.bloqueos.noche"),
    noches: texto(d, "reservas.bloqueos.noches"),
    afectada: texto(d, "reservas.bloqueos.afectada"),
    afectadas: texto(d, "reservas.bloqueos.afectadas"),
    bloquearIgual: texto(d, "reservas.bloqueos.bloquear_igual"),
    hora: texto(d, "reservas.bloqueos.hora"),
    sinFin: texto(d, "reservas.calendario.sin_fin"),
    faltanHoras: texto(d, "reservas.bloqueos.faltan_horas"),
    finAntes: texto(d, "reservas.bloqueos.fin_antes"),
    afectadaEnHoras: texto(d, "reservas.bloqueos.afectada_en_horas"),
    afectadasEnHoras: texto(d, "reservas.bloqueos.afectadas_en_horas"),
  };
}

/** Cuántas noches hay entre dos fechas civiles (aritmética en UTC: sin zona ni horario de verano). */
const nochesEntre = (desde: string, hasta: string): number =>
  Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);

/** Las fechas de un bloqueo, con el singular de «1 noche». */
function rango(desde: string, hasta: string, noches: number, d: DiccionarioResuelto): string {
  return noches === 1
    ? texto(d, "reservas.bloqueos.fechas_una", {
        desde: fechaDeReservas(desde),
        hasta: fechaDeReservas(hasta),
      })
    : texto(d, "reservas.bloqueos.fechas", {
        desde: fechaDeReservas(desde),
        hasta: fechaDeReservas(hasta),
        n: String(noches),
      });
}

/**
 * La línea viva de la ventana al elegir las fechas: «3 noches. La habitación vuelve a estar libre el 18/12/2026.». Vacía si las fechas no cierran (falta una o «Hasta» no es posterior).
 * Pura y sin reloj: la usa la ventana (en el navegador) y la prueba.
 */
export function lineaDeLasNoches(
  textos: Readonly<{ noche: string; noches: string }>,
  desde: string,
  hasta: string,
): string {
  if (desde === "" || hasta === "" || hasta <= desde) return "";
  const dias = nochesEntre(desde, hasta);
  if (!Number.isInteger(dias) || dias < 1) return "";
  const fecha = fechaDeReservas(hasta);
  return (dias === 1 ? textos.noche : textos.noches)
    .replace("{n}", String(dias))
    .replace("{fecha}", fecha);
}

export function armarLosBloqueos(
  datos: DatosDeLaListaDeBloqueos,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto = {},
): ListaDeBloqueosArmada {
  const textos = textosDeBloqueos(d);
  const habitaciones = datos.habitaciones.map((h) => ({ valor: h.id, etiqueta: h.nombre }));
  const textoLevantar = textos.levantar;
  return {
    bloquear:
      puede(ofertas.crearBloqueo) && habitaciones.length > 0
        ? {
            texto: texto(d, "reservas.bloqueos.bloquear"),
            habitaciones,
            hoy: datos.hoy,
            ayer: datos.ayer,
            manana: diaSiguiente(datos.hoy),
            reservas: datos.reservas.map((r) => ({
              id: r.id,
              habitacionId: r.habitacionId,
              desde: r.desde,
              hasta: r.hasta,
              presente: r.presente,
              linea: `${r.titular} · ${rango(r.desde, r.hasta, nochesEntre(r.desde, r.hasta), d)}`,
            })),
          }
        : null,
    paraResolver:
      datos.paraResolver.length === 0
        ? null
        : {
            titulo: texto(d, "reservas.bloqueos.para_resolver"),
            filas: datos.paraResolver.map((r) => ({
              id: r.estadiaId,
              texto: [
                r.titular,
                r.habitacion,
                rango(r.desde, r.hasta, nochesEntre(r.desde, r.hasta), d),
              ].join(" · "),
              enlace:
                r.reservaId === null
                  ? null
                  : {
                      href: rutaDeLaReserva(r.reservaId),
                      texto: texto(d, "reservas.reserva.ver_reserva"),
                    },
              cambiar:
                r.cambio === null || !puede(ofertas.reprogramarEstadia)
                  ? null
                  : {
                      texto: texto(d, "reservas.bloqueos.cambiar_habitacion"),
                      titulo: `${texto(d, "reservas.bloqueos.cambiar_habitacion")} · ${r.titular}`,
                      versionEsperada: r.cambio.versionEsperada,
                      libres: r.cambio.libres.map((h) => ({ valor: h.id, etiqueta: h.nombre })),
                      sinLibres: texto(d, "reservas.bloqueos.sin_libres"),
                    },
            })),
          },
    verLevantados: texto(d, "reservas.bloqueos.ver_levantados"),
    vacio: datos.bloqueos.some((b) => b.estado === "VIGENTE")
      ? null
      : texto(d, "reservas.bloqueos.vacio"),
    textos,
    // Los terminados al final: arriba queda lo que se puede atender.
    filas: [
      ...datos.bloqueos.filter((b) => b.estado !== "TERMINADO"),
      ...datos.bloqueos.filter((b) => b.estado === "TERMINADO"),
    ].map((b) => {
      const horario = cuandoBloquea(b, d);
      const porHora = horario !== null;
      const fechas = horario ?? rango(b.desde, b.hasta, b.noches, d);
      const enCurso =
        b.estado === "VIGENTE" &&
        (porHora ? momento(b.desde, b.horaDesde) <= datos.ahora : b.desde <= datos.hoy);
      return {
        id: b.id,
        habitacion: b.habitacion,
        detalle: fechas,
        motivo: b.motivo,
        marca:
          b.levantadoDesde === null
            ? null
            : texto(d, "reservas.bloqueos.levantado_desde", {
                fecha: fechaDeReservas(b.levantadoDesde),
              }),
        estado: b.estado,
        terminado:
          b.estado === "TERMINADO"
            ? texto(d, "reservas.reserva.bloqueo_terminado_sin_motivo", {
                fecha: fechaDeReservas(b.hasta),
                hora: b.horaHasta ?? "",
              })
            : null,
        levantar:
          b.estado === "VIGENTE" && puede(ofertas.levantarBloqueo)
            ? {
                texto: textoLevantar,
                titulo: `${textoLevantar} · ${b.habitacion}`,
                detalle: [b.habitacion, fechas, b.motivo].join(" · "),
                enCurso: enCurso ? texto(d, "reservas.bloqueos.en_curso") : null,
              }
            : null,
      };
    }),
  };
}
