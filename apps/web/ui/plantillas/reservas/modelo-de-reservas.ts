import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  armarLosTiposDeEmpresa,
  type SeccionDeTiposDeEmpresa,
  type SelectorDeTipoDeEmpresa,
  type TipoDeEmpresaDeLaLista,
} from "./modelo-de-tipos-de-empresa";
import {
  fechaCivilDesdeTexto,
  sumarDiasCiviles,
} from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import {
  RUTA_DE_ARMADOS,
  RUTA_DE_CAMAS,
  RUTA_DE_CORTESIAS,
  RUTA_DE_HABITACIONES,
  RUTA_DE_TARIFAS,
  RUTA_DE_TIPOS_DE_HABITACION,
} from "./rutas-de-reservas";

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
  tipoDeEmpresaId: string | null;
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
  editarTiposDeEmpresa: boolean;
  crearTipo: boolean;
  editarTipo: boolean;
  desactivarTipo: boolean;
  reactivarTipo: boolean;
  crearHabitacion: boolean;
  editarHabitacion: boolean;
  darDeBajaHabitacion: boolean;
  reactivarHabitacion: boolean;
  crearBloqueo: boolean;
  levantarBloqueo: boolean;
  crearArmado: boolean;
  editarArmado: boolean;
  desactivarArmado: boolean;
  reactivarArmado: boolean;
  crearCama: boolean;
  editarCama: boolean;
  desactivarCama: boolean;
  reactivarCama: boolean;
  crearReserva: boolean;
  registrarEntrada: boolean;
  registrarSalida: boolean;
  noSePresento: boolean;
  cancelarEstadia: boolean;
  /** «Reserva»: editar la estadía (vincularla con un cliente) y, de Clientes, crear un cliente: las dos hacen falta para ofrecer «Crear cliente a partir de este huésped». */
  editarEstadia: boolean;
  crearCliente: boolean;
  /** «Reserva»: «Reprogramar» una habitación (DEC-RES-049). «Editar», «Cambiar producto» y «Vincular cliente» cuelgan de `editarEstadia` (la misma acción que exigen sus casos de uso). */
  reprogramarEstadia: boolean;
  /** «Reserva»: «Editar» y «Quitar» el precio de una noche, y «Copiar» a las que no tienen. */
  ajustarPrecio: boolean;
  copiarPrecio: boolean;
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

export const puede = (valor: boolean | undefined): boolean => valor === true;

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

type FilaDeTipo = Readonly<{
  id: string;
  version: number;
  nombre: string;
  /** «Desactivado»; `null` si está activo. */
  marca: string | null;
  /** «Hospedaje · 2 adultos · 1 menor · 2 plazas · 3 habitaciones». */
  detalle: string;
  /** «Desde el 01/03/2027: 5 adultos · 3 menores · 5 plazas»; `null` sin cambio cargado. */
  proxima: string | null;
  /** «Tipo de la empresa: Doble» o «Sin tipo de la empresa». */
  deEmpresa: string;
  /** «Editar tipo» con lo que tiene hoy; `null` sin la oferta. */
  editar: Readonly<{
    texto: string;
    titulo: string;
    nombre: string;
    encuadre: string;
    /** El selector «Tipo de la empresa»; `null` si la empresa no tiene ninguno (la asignación no se toca). */
    tipoDeEmpresa: SelectorDeTipoDeEmpresa | null;
  }> | null;
  /** «Cambiar la capacidad · Familiar», con la capacidad de hoy; `null` sin la oferta. */
  capacidad: Readonly<{ texto: string; titulo: string; valores: ValoresDeCapacidad }> | null;
  /** «Desactivar» o «Reactivar»; `null` sin la oferta de esa acción. */
  estado: Readonly<{ texto: string; reactivar: boolean }> | null;
}>;

/** Las pestañas de Reservas: el rótulo de la barra y las pantallas a las que se puede ir (la actual siempre figura). */
export type PestanasArmadas = Readonly<{
  etiqueta: string;
  items: readonly Readonly<{ href: string; texto: string; actual: boolean }>[];
}>;

/**
 * Las pestañas «Tipos de habitación», «Habitaciones», «Armados» y «Camas» que se ven en las pantallas de Reservas. Cada una sale solo si la persona puede ver esa pantalla (`puedeVer`, la ayuda del servidor:
 * decide el guard de la página); la actual siempre. Con una sola pestaña no se dibuja nada (`null`: no hay adónde cambiar). Los textos son los ya aprobados de los títulos y del grupo del menú.
 */
export function armarLasPestanas(
  actual: "tipos" | "habitaciones" | "armados" | "camas" | "tarifas" | "cortesias",
  puedeVer: Readonly<{
    tipos: boolean;
    habitaciones: boolean;
    armados: boolean;
    camas: boolean;
    tarifas: boolean;
    cortesias: boolean;
  }>,
  d: DiccionarioResuelto = {},
): PestanasArmadas | null {
  const items = [
    {
      href: RUTA_DE_TIPOS_DE_HABITACION,
      texto: texto(d, "reservas.tipos.titulo"),
      actual: actual === "tipos",
      visible: actual === "tipos" || puedeVer.tipos === true,
    },
    {
      href: RUTA_DE_HABITACIONES,
      texto: texto(d, "reservas.habitaciones.titulo"),
      actual: actual === "habitaciones",
      visible: actual === "habitaciones" || puedeVer.habitaciones === true,
    },
    {
      href: RUTA_DE_ARMADOS,
      texto: texto(d, "reservas.armados.titulo"),
      actual: actual === "armados",
      visible: actual === "armados" || puedeVer.armados === true,
    },
    {
      href: RUTA_DE_CAMAS,
      texto: texto(d, "reservas.camas.titulo"),
      actual: actual === "camas",
      visible: actual === "camas" || puedeVer.camas === true,
    },
    {
      href: RUTA_DE_TARIFAS,
      texto: texto(d, "reservas.tarifas.titulo"),
      actual: actual === "tarifas",
      visible: actual === "tarifas" || puedeVer.tarifas === true,
    },
    {
      href: RUTA_DE_CORTESIAS,
      texto: texto(d, "cierre.control.cortesias"),
      actual: actual === "cortesias",
      visible: actual === "cortesias" || puedeVer.cortesias === true,
    },
  ]
    .filter((i) => i.visible)
    .map(({ href, texto: rotulo, actual: esActual }) => ({
      href,
      texto: rotulo,
      actual: esActual,
    }));
  return items.length < 2 ? null : { etiqueta: texto(d, "reservas.menu.area"), items };
}

export type ListaDeTiposArmada = Readonly<{
  /** «Agregar tipo de habitación»; `null` sin la oferta. */
  agregar: Readonly<{ texto: string; valores: ValoresDeCapacidad }> | null;
  /** La primera fecha que se ofrece para una capacidad nueva (mañana). */
  minimoDeCapacidad: string;
  filas: readonly FilaDeTipo[];
  textos: TextosDeLasVentanas;
  /** La sección «Tipos de la empresa». */
  deEmpresa: SeccionDeTiposDeEmpresa;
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
  datos: Readonly<{
    hoy: string;
    tipos: readonly TipoDeLaLista[];
    tiposDeEmpresa: readonly TipoDeEmpresaDeLaLista[];
  }>,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto = {},
): ListaDeTiposArmada {
  const textoEditar = texto(d, "reservas.tipos.editar");
  const textoCapacidad = texto(d, "reservas.tipos.cambiar_capacidad");
  const deEmpresa = armarLosTiposDeEmpresa(datos.tiposDeEmpresa, ofertas, d);
  return {
    deEmpresa: deEmpresa.seccion,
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
      deEmpresa: deEmpresa.linea(t.tipoDeEmpresaId),
      editar: puede(ofertas.editarTipo)
        ? {
            texto: textoEditar,
            titulo: textoEditar,
            nombre: t.nombre,
            encuadre: t.encuadre,
            tipoDeEmpresa: deEmpresa.selector(t.tipoDeEmpresaId),
          }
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
