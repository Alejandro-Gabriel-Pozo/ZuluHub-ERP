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
  }>;

/** Una reserva abierta, para avisar antes de bloquear sobre ella. `linea` ya viene armada. */
export type ReservaAbierta = Readonly<{
  id: string;
  habitacionId: string;
  desde: string;
  hasta: string;
  linea: string;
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

type FilaDeBloqueo = Readonly<{
  id: string;
  /** El nombre de la habitación. */
  habitacion: string;
  /** «Del 15/12/2026 al 18/12/2026 · 3 noches». */
  detalle: string;
  motivo: string;
  /** «Levantado desde el 15/12/2026»; `null` si está vigente. */
  marca: string | null;
  estado: "VIGENTE" | "LEVANTADO";
  /** «Levantar» con su ventana; `null` sin la oferta o si ya está levantado. */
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
  bloqueos: readonly Readonly<{
    id: string;
    habitacion: string;
    desde: string;
    hasta: string;
    noches: number;
    motivo: string;
    estado: "VIGENTE" | "LEVANTADO";
    levantadoDesde: string | null;
  }>[];
  habitaciones: readonly Readonly<{ id: string; nombre: string }>[];
  reservas: readonly Readonly<{
    id: string;
    habitacionId: string;
    titular: string;
    desde: string;
    hasta: string;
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
            manana: diaSiguiente(datos.hoy),
            reservas: datos.reservas.map((r) => ({
              id: r.id,
              habitacionId: r.habitacionId,
              desde: r.desde,
              hasta: r.hasta,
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
    filas: datos.bloqueos.map((b) => {
      const fechas = rango(b.desde, b.hasta, b.noches, d);
      const enCurso = b.estado === "VIGENTE" && b.desde <= datos.hoy;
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
