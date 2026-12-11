import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  fechaCivilDesdeTexto,
  sumarDiasCiviles,
} from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";

/**
 * El modelo de vista de «Tipos de habitación» y «Habitaciones» (PR-RES-1; maqueta aprobada el 11/12/2026, DEC-RES-030): de lo que entrega la composición, lo que se ve en cada tarjeta y en
 * cada ventana, y NADA más. Puro: sin React ni servidor. Los textos salen del catálogo (`reservas.*` y los ya aprobados que la maqueta reusa); no se arma ningún texto nuevo.
 *
 * Reglas (cada una con su prueba en `test/web/reservas-modelo.test.ts`):
 *  - **Cada botón sale solo con su oferta** (la del permiso de esa acción; solo una ayuda: el guard decide). Sin ofertas, las listas se ven sin ningún botón (el operador, maqueta).
 *    Todo lo que no sea exactamente `true` cierra.
 *  - **Sin tipos activos no se agrega una habitación**: en su lugar sale el enlace a «Tipos de habitación», sin texto de más (interfaz sobria, maqueta «Sin tipos cargados»).
 *  - **Las fechas se ofrecen desde el día que el servidor acepta**: la capacidad nueva y la baja, desde mañana; el cambio de tipo, desde hoy (DEC-RES-017). Es una ayuda del selector:
 *    la regla la vuelve a decidir el servidor.
 *  - **Las fechas se muestran dd/mm/aaaa** con el formateador único (`fechaParaMostrar`); una fecha que no lo es falla cerrada.
 */

export type CapacidadDeLaLista = Readonly<{
  maximoAdultos: number;
  maximoMenores: number;
  plazas: number;
  plazasEnCamaCompartida: number;
  maximoCamasExtra: number;
  maximoCunas: number;
}>;

/** Un tipo como lo entrega la composición (la UI no importa los módulos). */
export type TipoDeLaLista = Readonly<{
  id: string;
  nombre: string;
  encuadre: "HOSPEDAJE" | "LOCACION";
  activo: boolean;
  version: number;
  capacidad: CapacidadDeLaLista | null;
  proximaCapacidad: Readonly<{ vigenteDesde: string; capacidad: CapacidadDeLaLista }> | null;
  habitaciones: number;
}>;

/** Una habitación como la entrega la composición. */
export type HabitacionDeLaLista = Readonly<{
  id: string;
  nombre: string;
  horaEntrada: string;
  horaSalida: string;
  version: number;
  dadaDeBaja: boolean;
  bajaProgramada: string | null;
  tipo: Readonly<{ id: string; nombre: string }> | null;
  proximoTipo: Readonly<{ id: string; nombre: string; vigenteDesde: string }> | null;
}>;

/** Qué acciones se le ofrecen a la persona (las calcula el servidor con el permiso de cada una). */
export type OfertasDeLaPantalla = Readonly<{
  crearTipo: boolean;
  editarTipo: boolean;
  desactivarTipo: boolean;
  reactivarTipo: boolean;
  crearHabitacion: boolean;
  editarHabitacion: boolean;
  darDeBajaHabitacion: boolean;
  reactivarHabitacion: boolean;
}>;

/** Los campos de la capacidad, en el orden de la maqueta: el nombre con el que viajan en el formulario y su texto. */
export const CAMPOS_DE_LA_CAPACIDAD = [
  { nombre: "maximoAdultos", clave: "reservas.capacidad.adultos" },
  { nombre: "maximoMenores", clave: "reservas.capacidad.menores" },
  { nombre: "plazas", clave: "reservas.capacidad.plazas" },
  {
    nombre: "plazasEnCamaCompartida",
    clave: "reservas.capacidad.compartida",
  },
  { nombre: "maximoCamasExtra", clave: "reservas.capacidad.extra" },
  { nombre: "maximoCunas", clave: "reservas.capacidad.cunas" },
] as const;

export type NombreDeCampoDeCapacidad = (typeof CAMPOS_DE_LA_CAPACIDAD)[number]["nombre"];
export type ValoresDeCapacidad = Readonly<Record<NombreDeCampoDeCapacidad, string>>;

/** Los textos de las ventanas, ya resueltos una vez. */
export type TextosDeLasVentanas = Readonly<{
  nombre: string;
  tipo: string;
  encuadre: string;
  hospedaje: string;
  locacion: string;
  capacidad: string;
  camposDeCapacidad: Readonly<Record<NombreDeCampoDeCapacidad, string>>;
  vigenteDesde: string;
  horaEntrada: string;
  horaSalida: string;
  desdeElDia: string;
  guardar: string;
  cancelar: string;
  cerrar: string;
  desactivar: string;
  reactivar: string;
  darDeBaja: string;
}>;

const puede = (valor: boolean | undefined): boolean => valor === true;

/** «11/12/2026» desde `aaaa-mm-dd`. Una fecha que no lo es lanza: nunca se muestra cruda. */
export function fechaDeReservas(fecha: string): string {
  const civil = fechaCivilDesdeTexto(fecha);
  if (!civil.ok) throw new RangeError("reservas: no es una fecha civil");
  return fechaParaMostrar(civil.valor);
}

/** El día siguiente a `hoy` (`aaaa-mm-dd`): la primera fecha que se ofrece para una capacidad nueva o una baja. */
export function diaSiguiente(hoy: string): string {
  const civil = fechaCivilDesdeTexto(hoy);
  const siguiente = civil.ok ? sumarDiasCiviles(civil.valor, 1) : civil;
  if (!siguiente.ok) throw new RangeError("reservas: no es una fecha civil");
  return siguiente.valor;
}

export function textosDeLasVentanas(d: DiccionarioResuelto = {}): TextosDeLasVentanas {
  return {
    nombre: texto(d, "catalogo.dato.nombre"),
    tipo: texto(d, "caja.campo.tipo"),
    encuadre: texto(d, "reservas.tipos.encuadre"),
    hospedaje: texto(d, "reservas.tipos.encuadre.hospedaje"),
    locacion: texto(d, "reservas.tipos.encuadre.locacion"),
    capacidad: texto(d, "reservas.capacidad.titulo"),
    camposDeCapacidad: Object.fromEntries(
      CAMPOS_DE_LA_CAPACIDAD.map((c) => [c.nombre, texto(d, c.clave)]),
    ) as Record<NombreDeCampoDeCapacidad, string>,
    vigenteDesde: texto(d, "catalogo.precio.vigente_desde"),
    horaEntrada: texto(d, "reservas.habitaciones.hora_entrada"),
    horaSalida: texto(d, "reservas.habitaciones.hora_salida"),
    desdeElDia: texto(d, "reservas.habitaciones.desde_el_dia"),
    guardar: texto(d, "catalogo.accion.guardar"),
    cancelar: texto(d, "catalogo.accion.cancelar"),
    cerrar: texto(d, "salon.texto.escritorio_cerrar"),
    desactivar: texto(d, "catalogo.accion.desactivar"),
    reactivar: texto(d, "salon.texto.admin_reactivar"),
    darDeBaja: texto(d, "reservas.habitaciones.dar_de_baja"),
  };
}

const parte = (
  n: number,
  uno:
    | "reservas.capacidad.resumen.adulto"
    | "reservas.capacidad.resumen.menor"
    | "reservas.capacidad.resumen.plaza",
  varios:
    | "reservas.capacidad.resumen.adultos"
    | "reservas.capacidad.resumen.menores"
    | "reservas.capacidad.resumen.plazas",
  d: DiccionarioResuelto,
): string => (n === 1 ? texto(d, uno) : texto(d, varios, { n: String(n) }));

/** «2 adultos · 1 menor · 2 plazas». */
export function resumenDeCapacidad(c: CapacidadDeLaLista, d: DiccionarioResuelto = {}): string {
  return [
    parte(
      c.maximoAdultos,
      "reservas.capacidad.resumen.adulto",
      "reservas.capacidad.resumen.adultos",
      d,
    ),
    parte(
      c.maximoMenores,
      "reservas.capacidad.resumen.menor",
      "reservas.capacidad.resumen.menores",
      d,
    ),
    parte(c.plazas, "reservas.capacidad.resumen.plaza", "reservas.capacidad.resumen.plazas", d),
  ].join(" · ");
}

const valoresDe = (c: CapacidadDeLaLista | null): ValoresDeCapacidad =>
  Object.fromEntries(
    CAMPOS_DE_LA_CAPACIDAD.map((campo) => [
      campo.nombre,
      c === null ? "" : String(c[campo.nombre]),
    ]),
  ) as Record<NombreDeCampoDeCapacidad, string>;

export type FilaDeTipo = Readonly<{
  id: string;
  version: number;
  nombre: string;
  /** «Desactivado»; `null` si está activo. */
  marca: string | null;
  /** «Hospedaje · 2 adultos · 1 menor · 2 plazas · 3 habitaciones». */
  detalle: string;
  /** «Desde el 01/03/2027: 5 adultos · 3 menores · 5 plazas»; `null` sin cambio cargado. */
  proxima: string | null;
  /** «Editar tipo» con lo que tiene hoy; `null` sin la oferta. */
  editar: Readonly<{ texto: string; titulo: string; nombre: string; encuadre: string }> | null;
  /** «Cambiar la capacidad · Familiar», con la capacidad de hoy; `null` sin la oferta. */
  capacidad: Readonly<{ texto: string; titulo: string; valores: ValoresDeCapacidad }> | null;
  /** «Desactivar» o «Reactivar»; `null` sin la oferta de esa acción. */
  estado: Readonly<{ texto: string; reactivar: boolean }> | null;
}>;

export type ListaDeTiposArmada = Readonly<{
  /** «Agregar tipo de habitación»; `null` sin la oferta. */
  agregar: Readonly<{ texto: string; valores: ValoresDeCapacidad }> | null;
  /** La primera fecha que se ofrece para una capacidad nueva (mañana). */
  minimoDeCapacidad: string;
  filas: readonly FilaDeTipo[];
  textos: TextosDeLasVentanas;
}>;

const encuadreDe = (encuadre: string, d: DiccionarioResuelto): string =>
  encuadre === "LOCACION"
    ? texto(d, "reservas.tipos.encuadre.locacion")
    : texto(d, "reservas.tipos.encuadre.hospedaje");

const cuantasHabitaciones = (n: number, d: DiccionarioResuelto): string =>
  n === 1
    ? texto(d, "reservas.tipos.habitacion")
    : texto(d, "reservas.tipos.habitaciones", { n: String(n) });

export function armarLosTipos(
  datos: Readonly<{ hoy: string; tipos: readonly TipoDeLaLista[] }>,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto = {},
): ListaDeTiposArmada {
  const textoEditar = texto(d, "reservas.tipos.editar");
  const textoCapacidad = texto(d, "reservas.tipos.cambiar_capacidad");
  return {
    agregar: puede(ofertas.crearTipo)
      ? { texto: texto(d, "reservas.tipos.agregar"), valores: valoresDe(null) }
      : null,
    minimoDeCapacidad: diaSiguiente(datos.hoy),
    textos: textosDeLasVentanas(d),
    filas: datos.tipos.map((t) => ({
      id: t.id,
      version: t.version,
      nombre: t.nombre,
      marca: t.activo ? null : texto(d, "catalogo.estado.desactivado"),
      detalle: [
        encuadreDe(t.encuadre, d),
        ...(t.capacidad === null ? [] : [resumenDeCapacidad(t.capacidad, d)]),
        cuantasHabitaciones(t.habitaciones, d),
      ].join(" · "),
      proxima:
        t.proximaCapacidad === null
          ? null
          : texto(d, "reservas.capacidad.proxima", {
              fecha: fechaDeReservas(t.proximaCapacidad.vigenteDesde),
              resumen: resumenDeCapacidad(t.proximaCapacidad.capacidad, d),
            }),
      editar: puede(ofertas.editarTipo)
        ? { texto: textoEditar, titulo: textoEditar, nombre: t.nombre, encuadre: t.encuadre }
        : null,
      capacidad: puede(ofertas.editarTipo)
        ? {
            texto: textoCapacidad,
            titulo: `${textoCapacidad} · ${t.nombre}`,
            valores: valoresDe(t.capacidad),
          }
        : null,
      estado: t.activo
        ? puede(ofertas.desactivarTipo)
          ? { texto: texto(d, "catalogo.accion.desactivar"), reactivar: false }
          : null
        : puede(ofertas.reactivarTipo)
          ? { texto: texto(d, "salon.texto.admin_reactivar"), reactivar: true }
          : null,
    })),
  };
}

export type FilaDeHabitacion = Readonly<{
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

export function armarLasHabitaciones(
  datos: Readonly<{
    hoy: string;
    habitaciones: readonly HabitacionDeLaLista[];
    tipos: readonly Readonly<{ id: string; nombre: string; activo: boolean }>[];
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
