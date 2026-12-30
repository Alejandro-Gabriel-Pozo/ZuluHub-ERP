import { TEXTOS_DE_RESERVAS_POR_PANTALLA } from "./textos-de-reservas-por-pantalla";
import type { FuenteDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de Reservas (prefijo `reservas.`): las pantallas «Habitaciones» y «Tipos de habitación» (PR-RES-1). Los aprobó el dueño con la maqueta del 11/12/2026 (DEC-RES-030; inventario de la
 * maqueta `maqueta-pr-res-1.html`). Quién los consume lo declara la ficha de cada pantalla (`ficha-de-reservas.ts`): `usos: ["DE_FICHA"]`.
 * Los singulares («1 adulto», «1 menor», «1 plaza», «1 habitación») completan los resúmenes de la maqueta, que solo trae el plural y el singular de menores y de habitaciones (DEC-RES-031).
 */
const DE_LA_MAQUETA: FuenteDeTexto = { decision: "DEC-RES-030" };
const SINGULARES: FuenteDeTexto = { decision: "DEC-RES-031" };
/** Los textos de la pantalla «Bloqueos» (maqueta v6/v7 del dueño, 12/12/2026): DEC-RES-034, por aceptar por el orquestador (fila 173). */
const DE_BLOQUEOS: FuenteDeTexto = { decision: "DEC-RES-034" };
/** Los textos de «Armados», «Camas» y del botón «Armados» de «Habitaciones» (maqueta v3 del dueño, 12/12/2026): DEC-RES-040, por aceptar por el orquestador (fila 173). */
const DE_BLOQUEO_CON_RESERVAS: FuenteDeTexto = { decision: "DEC-RES-160" };
const DE_ARMADOS: FuenteDeTexto = { decision: "DEC-RES-040" };

export const TEXTOS_DE_RESERVAS = {
  "reservas.menu.area": { porDefecto: "Reservas", usos: ["DE_FICHA"], fuente: DE_LA_MAQUETA },
  "reservas.habitaciones.titulo": {
    porDefecto: "Habitaciones",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.tipos.titulo": {
    porDefecto: "Tipos de habitación",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.tipos.agregar": {
    porDefecto: "Agregar tipo de habitación",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.tipos.editar": { porDefecto: "Editar tipo", usos: ["DE_FICHA"], fuente: DE_LA_MAQUETA },
  "reservas.tipos.cambiar_capacidad": {
    porDefecto: "Cambiar la capacidad",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.tipos.encuadre": {
    porDefecto: "Cómo se vende",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.tipos.encuadre.hospedaje": {
    porDefecto: "Hospedaje",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.tipos.encuadre.locacion": {
    porDefecto: "Locación",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.capacidad.titulo": {
    porDefecto: "Capacidad",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.capacidad.adultos": {
    porDefecto: "Adultos como máximo",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.capacidad.menores": {
    porDefecto: "Menores como máximo",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.capacidad.plazas": { porDefecto: "Plazas", usos: ["DE_FICHA"], fuente: DE_LA_MAQUETA },
  "reservas.capacidad.compartida": {
    porDefecto: "Plazas en cama compartida",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.capacidad.extra": {
    porDefecto: "Camas extra como máximo",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.capacidad.cunas": {
    porDefecto: "Cunas como máximo",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  // El resumen de la tarjeta («2 adultos · 1 menor · 2 plazas») se arma con una parte por número, cada una con su plural y su singular; las partes se unen con « · ».
  "reservas.capacidad.resumen.adultos": {
    porDefecto: "{n} adultos",
    marcadores: ["n"],
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.capacidad.resumen.adulto": {
    porDefecto: "1 adulto",
    usos: ["DE_FICHA"],
    fuente: SINGULARES,
  },
  "reservas.capacidad.resumen.menores": {
    porDefecto: "{n} menores",
    marcadores: ["n"],
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.capacidad.resumen.menor": {
    porDefecto: "1 menor",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.capacidad.resumen.plazas": {
    porDefecto: "{n} plazas",
    marcadores: ["n"],
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.capacidad.resumen.plaza": {
    porDefecto: "1 plaza",
    usos: ["DE_FICHA"],
    fuente: SINGULARES,
  },
  "reservas.capacidad.proxima": {
    porDefecto: "Desde el {fecha}: {resumen}",
    marcadores: ["fecha", "resumen"],
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.tipos.habitaciones": {
    porDefecto: "{n} habitaciones",
    marcadores: ["n"],
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.tipos.habitacion": {
    porDefecto: "1 habitación",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.habitaciones.agregar": {
    porDefecto: "Agregar habitación",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.habitaciones.editar": {
    porDefecto: "Editar habitación",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.habitaciones.cambiar_tipo": {
    porDefecto: "Cambiar de tipo",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.habitaciones.dar_de_baja": {
    porDefecto: "Dar de baja",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.habitaciones.desde_el_dia": {
    porDefecto: "Desde el día",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.habitaciones.dada_de_baja": {
    porDefecto: "Dada de baja",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.habitaciones.horas": {
    porDefecto: "entrada {entrada} · salida {salida}",
    marcadores: ["entrada", "salida"],
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.habitaciones.hora_entrada": {
    porDefecto: "Hora de entrada",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.habitaciones.hora_salida": {
    porDefecto: "Hora de salida",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.habitaciones.proximo_tipo": {
    porDefecto: "Pasa a {tipo} el {fecha}",
    marcadores: ["tipo", "fecha"],
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.habitaciones.baja_programada": {
    porDefecto: "Se da de baja el {fecha}",
    marcadores: ["fecha"],
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.error.tipo_ya_existe": {
    porDefecto: "Ya existe un tipo con ese nombre",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.error.habitacion_ya_existe": {
    porDefecto: "Ya existe una habitación con ese nombre",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.error.capacidad": {
    porDefecto:
      "Revisá la capacidad. Los adultos y los menores no pueden superar las plazas más las camas extra.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.error.ya_cargado": {
    porDefecto: "Ya hay un cambio cargado para ese día",
    usos: ["DE_FICHA"],
    fuente: DE_LA_MAQUETA,
  },
  "reservas.bloqueos.titulo": {
    porDefecto: "Bloqueos",
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.habitacion": {
    porDefecto: "Habitación",
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.bloquear": {
    porDefecto: "Bloquear habitación",
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.levantar": {
    porDefecto: "Levantar",
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.ver_levantados": {
    porDefecto: "Ver también los levantados",
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.fechas": {
    porDefecto: "Del {desde} al {hasta} · {n} noches",
    marcadores: ["desde", "hasta", "n"],
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.fechas_una": {
    porDefecto: "Del {desde} al {hasta} · 1 noche",
    marcadores: ["desde", "hasta"],
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.levantado_desde": {
    porDefecto: "Levantado desde el {fecha}",
    marcadores: ["fecha"],
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.vacio": {
    porDefecto: "No hay bloqueos vigentes.",
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.noches": {
    porDefecto: "{n} noches. La habitación vuelve a estar libre el {fecha}.",
    marcadores: ["n", "fecha"],
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.noche": {
    porDefecto: "1 noche. La habitación vuelve a estar libre el {fecha}.",
    marcadores: ["fecha"],
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.en_curso": {
    porDefecto: "El bloqueo está en curso: se levanta desde hoy.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.error.habitacion_ocupada": {
    porDefecto: "La habitación ya está ocupada o bloqueada en esas noches",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEOS,
  },
  "reservas.bloqueos.afectadas": {
    porDefecto:
      "Hay {n} reservas en esas noches. Quedan en «Para resolver» hasta cambiarlas de habitación.",
    marcadores: ["n"],
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEO_CON_RESERVAS,
  },
  "reservas.bloqueos.afectada": {
    porDefecto:
      "Hay 1 reserva en esas noches. Queda en «Para resolver» hasta cambiarla de habitación.",
    largoMaximo: 120,
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEO_CON_RESERVAS,
  },
  "reservas.bloqueos.bloquear_igual": {
    porDefecto: "Bloquear igual",
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEO_CON_RESERVAS,
  },
  "reservas.bloqueos.para_resolver": {
    porDefecto: "Para resolver",
    usos: ["DE_FICHA"],
    fuente: DE_BLOQUEO_CON_RESERVAS,
  },
  "reservas.armados.titulo": {
    porDefecto: "Armados",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.armados.agregar": {
    porDefecto: "Agregar armado",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.armados.editar": {
    porDefecto: "Editar",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.armados.activo": {
    porDefecto: "Activo",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.armados.resumen": {
    porDefecto: "{plazas} · {camas} · {habitaciones} lo admiten",
    marcadores: ["plazas", "camas", "habitaciones"],
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.armados.resumen_una": {
    porDefecto: "{plazas} · {camas} · 1 habitación lo admite",
    marcadores: ["plazas", "camas"],
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.armados.ventana.titulo": {
    porDefecto: "Armado",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.armados.nombre": {
    porDefecto: "Nombre",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.armados.plazas": {
    porDefecto: "Plazas",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.armados.camas_que_ofrece": {
    porDefecto: "Camas que ofrece",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.camas.titulo": {
    porDefecto: "Camas",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.camas.agregar": {
    porDefecto: "Agregar cama",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.camas.editar": {
    porDefecto: "Editar",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.camas.activa": {
    porDefecto: "Activa",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.camas.ventana.titulo": {
    porDefecto: "Cama",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.camas.nombre": {
    porDefecto: "Nombre",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.camas.descripcion": {
    porDefecto: "Descripción",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.habitaciones.armados": {
    porDefecto: "Armados",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.habitaciones.sin_armados": {
    porDefecto: "Sin armados",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.habitaciones.armados.titulo": {
    porDefecto: "Armados de la habitación",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  "reservas.habitaciones.armados.admite": {
    porDefecto: "Armados que admite",
    usos: ["DE_FICHA"],
    fuente: DE_ARMADOS,
  },
  ...TEXTOS_DE_RESERVAS_POR_PANTALLA,
} as const;
