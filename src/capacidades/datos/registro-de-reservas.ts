import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de Reservas del registro de datos (ver `registro.ts`), en su propio archivo: los campos de «Tipos de habitación» y «Habitaciones» (PR-RES-1). Los largos, los rangos y las listas
 * cerradas viven UNA vez, en las primitivas de los nombres y en `src/modulos/reservas/dominio/habitaciones.ts` (la ficha del dato); la pantalla no escribe ningún número.
 */

const VENTANAS_DE_TIPOS = "apps/web/ui/plantillas/reservas/VentanasDeTipos.cliente.tsx";
const VENTANAS_DE_HABITACIONES =
  "apps/web/ui/plantillas/reservas/VentanasDeHabitaciones.cliente.tsx";
const VENTANAS_DE_BLOQUEOS = "apps/web/ui/plantillas/reservas/VentanasDeBloqueos.cliente.tsx";
const VENTANAS_DE_ARMADOS = "apps/web/ui/plantillas/reservas/VentanasDeArmados.cliente.tsx";
const VENTANAS_DE_CAMAS = "apps/web/ui/plantillas/reservas/VentanasDeCamas.cliente.tsx";
const VENTANA_DE_ARMADOS_DE_LA_HABITACION =
  "apps/web/ui/plantillas/reservas/VentanaDeArmadosDeLaHabitacion.cliente.tsx";
const VENTANA_DE_CANCELAR_ESTADIA =
  "apps/web/ui/plantillas/reservas/VentanaDeCancelarEstadia.cliente.tsx";
const VENTANAS_DE_MODIFICAR =
  "apps/web/ui/plantillas/reservas/VentanasDeModificarLaHabitacion.cliente.tsx";
const CALENDARIO_DE_HABITACIONES =
  "apps/web/ui/plantillas/reservas/CalendarioDeHabitaciones.cliente.tsx";
const HOJAS_DE_LA_SENA = "apps/web/ui/plantillas/reservas/ResolverLaSena.cliente.tsx";
const DE_LA_SENA = (ficha: string, para: string): DefinicionDeDato => ({
  ficha,
  propositos: [
    {
      para,
      fuente:
        "arquitectura/decisiones/autorizaciones-del-dueno.md (A-103 punto 7 y A-112 punto 7); arquitectura/decisiones/registro/DEC-RES-134.json y DEC-RES-135.json; quién: recepción confirma lo propuesto, apartarse pide permiso propio",
    },
  ],
  consumidores: [HOJAS_DE_LA_SENA],
  ponerPor: ["estadias.cancelar", "estadias.cambiar_destino_de_sena"],
  requiere: { modulo: "reservas", estadoDeEmpresa: ["ACTIVE"] },
});
const DOMINIO = "src/modulos/reservas/dominio/habitaciones.ts";
const DOMINIO_DE_ARMADOS = "src/modulos/reservas/dominio/armados.ts";
const DOMINIO_DE_BLOQUEOS = "src/modulos/reservas/dominio/bloqueos.ts";
const REQUIERE_RESERVAS = { modulo: "reservas", estadoDeEmpresa: ["ACTIVE"] } as const;
const PONER_TIPOS = ["tipos_de_habitacion.crear", "tipos_de_habitacion.editar"] as const;
const PONER_NOMBRE_DE_TIPO = [...PONER_TIPOS, "tipos_de_empresa.editar"] as const;
const PONER_HABITACIONES = ["habitaciones.crear", "habitaciones.editar"] as const;

const DE_RESERVAS = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (decisiones de Reservas del 10 y 11/12/2026) y la maqueta maqueta-pr-res-1.html que el dueño aprobó el 11/12/2026 (DEC-RES-030); quién: Gerente y Administrador",
});

const DE_TIPOS_DE_EMPRESA = (para: string): Proposito => ({
  para,
  fuente:
    "arquitectura/decisiones/registro/DEC-RES-086.json y DEC-RES-084.json (plan B' de Tarifas; por asentar en Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md); quién: Gerente y Administrador (o el rol al que se delegue)",
});

const DE_BLOQUEOS = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (decisión del dueño del 12/12/2026 sobre los bloqueos de habitación, DEC-RES-032) y la maqueta «Reservas del hotel v6»; quién: Gerente, Administrador y Operador (o el rol al que el gerente delegue)",
});
const PONER_BLOQUEOS = ["bloqueos.crear"] as const;

const DE_HORAS = (para: string): Proposito => ({
  para,
  fuente:
    "arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-125 (dueño, 31/12/2026, DEC-RES-175): bloqueos con hora o sin fin; quién: quien puede bloquear",
});

const DE_ARMADOS = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (decisión del dueño del 12/12/2026 sobre armados y camas, DEC-RES-040) y la maqueta «Reservas del hotel v3»; quién: Gerente y Administrador",
});
const PONER_ARMADOS = ["armados.crear", "armados.editar"] as const;
const PONER_CAMAS = ["camas.crear", "camas.editar"] as const;

const DE_LA_RESERVA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (decisiones de Reservas del 12 y 13/12/2026), la maqueta «Reserva v1» (DEC-RES-046); quién: Gerente, Administrador y Operador (o el rol al que el gerente delegue)",
});

const DEL_CALENDARIO = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (decisión del dueño del 12/12/2026 sobre el calendario de habitaciones, DEC-RES-041) y la maqueta «Calendario de habitaciones v8»; quién: Gerente, Administrador y Operador",
});

const DE_LA_CAPACIDAD = (para: string): DefinicionDeDato => ({
  ficha: DOMINIO,
  propositos: [DE_RESERVAS(para)],
  consumidores: [VENTANAS_DE_TIPOS],
  ponerPor: PONER_TIPOS,
  requiere: REQUIERE_RESERVAS,
});

const FILTROS_DE_CORTESIAS =
  "apps/web/ui/plantillas/reservas/FormularioDeFiltrosDeCortesias.cliente.tsx";
const DE_CORTESIAS = (para: string): DefinicionDeDato => ({
  ficha: "src/modulos/reservas/consultas/precio.ts",
  propositos: [
    {
      para,
      fuente:
        "arquitectura/decisiones/autorizaciones-del-dueno.md (A-63: cortesías con motivo, registro y reporte; DEC-RES-065); quién: Gerente y Administrador",
    },
  ],
  consumidores: [FILTROS_DE_CORTESIAS],
  ponerPor: ["estadias.dar_cortesia"],
  requiere: REQUIERE_RESERVAS,
});

export const DATOS_DE_RESERVAS = {
  "fecha-desde-de-cortesias": DE_CORTESIAS(
    "Primera jornada del período del reporte de noches sin cargo; sin fechas, el mes en curso.",
  ),
  "fecha-hasta-de-cortesias": DE_CORTESIAS(
    "Última jornada del período del reporte de noches sin cargo; sin fechas, hoy.",
  ),
  "buscar-en-el-calendario": {
    ficha: "apps/web/ui/plantillas/reservas/vista-del-calendario.ts",
    propositos: [
      DEL_CALENDARIO(
        "Texto con el que se busca, en la pantalla y sin consultar al servidor, entre las reservas del calendario: el huésped o la habitación.",
      ),
    ],
    consumidores: [CALENDARIO_DE_HABITACIONES],
    ponerPor: ["habitaciones.ver"],
    requiere: REQUIERE_RESERVAS,
  },
  "fecha-del-calendario": {
    ficha: "apps/web/ui/plantillas/reservas/vista-del-calendario.ts",
    propositos: [
      DEL_CALENDARIO(
        "Día al que se salta: el calendario muestra la semana o el mes que lo contiene, y el servidor valida que sea una fecha admitida.",
      ),
    ],
    consumidores: [CALENDARIO_DE_HABITACIONES],
    ponerPor: ["habitaciones.ver"],
    requiere: REQUIERE_RESERVAS,
  },
  "nombre-de-tipo-de-habitacion": {
    ficha: "src/primitivas/texto/nombre-de-tipo-de-habitacion.ts",
    propositos: [
      DE_RESERVAS("Nombre del tipo de habitación al crearlo y editarlo: único por sucursal."),
      DE_TIPOS_DE_EMPRESA(
        "Nombre de un tipo de la empresa: único entre los activos de la empresa.",
      ),
    ],
    consumidores: [VENTANAS_DE_TIPOS],
    ponerPor: PONER_NOMBRE_DE_TIPO,
    requiere: REQUIERE_RESERVAS,
  },
  "tipo-de-empresa-del-tipo": {
    ficha: DOMINIO,
    propositos: [
      DE_TIPOS_DE_EMPRESA("A qué tipo de la empresa corresponde el tipo de la sucursal."),
    ],
    consumidores: [VENTANAS_DE_TIPOS],
    ponerPor: ["tipos_de_habitacion.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "ficha-para-el-cobro": {
    // Sin primitiva: la elección de una de las fichas parecidas que el servidor ofrece, o una nueva (lista cerrada).
    ficha: "src/modulos/reservas/casos-de-uso/fichas-parecidas.ts",
    propositos: [
      {
        para: "A quién cobrarle cuando hay fichas de clientes parecidas al huésped: una de ellas o una nueva.",
        fuente:
          "arquitectura/decisiones/autorizaciones-del-dueno.md (A-112 punto 2) y arquitectura/decisiones/registro/DEC-RES-152.json (dueño: «Avisá fichas parecidas, sin vincular sola»); quién: quien registra cobros y puede ver clientes",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/reservas/HojaDelCobroDeLaEstadia.cliente.tsx"],
    ponerPor: ["reservas.registrar_cobro"],
    requiere: REQUIERE_RESERVAS,
  },
  "encuadre-de-tipo-de-habitacion": {
    ficha: DOMINIO,
    propositos: [DE_RESERVAS("«Cómo se vende» el tipo: hospedaje o locación.")],
    consumidores: [VENTANAS_DE_TIPOS],
    ponerPor: PONER_TIPOS,
    requiere: REQUIERE_RESERVAS,
  },
  "maximo-de-adultos": DE_LA_CAPACIDAD("Cuántos adultos entran como máximo en el tipo."),
  "maximo-de-menores": DE_LA_CAPACIDAD("Cuántos menores entran como máximo en el tipo."),
  "plazas-del-tipo": DE_LA_CAPACIDAD("Cuántas plazas (lugares para dormir) tiene el tipo."),
  "plazas-en-cama-compartida": DE_LA_CAPACIDAD("Cuántas de las plazas son en cama compartida."),
  "maximo-de-camas-extra": DE_LA_CAPACIDAD("Cuántas camas extra se pueden sumar."),
  "maximo-de-cunas": DE_LA_CAPACIDAD("Cuántas cunas se pueden sumar."),
  "vigencia-de-la-capacidad": DE_LA_CAPACIDAD(
    "Desde qué día rige una capacidad nueva del tipo (desde mañana): las reservas ya tomadas no cambian.",
  ),
  "nombre-de-habitacion": {
    ficha: "src/primitivas/texto/nombre-de-habitacion.ts",
    propositos: [DE_RESERVAS("Nombre de la habitación al crearla y editarla: único por sucursal.")],
    consumidores: [VENTANAS_DE_HABITACIONES],
    ponerPor: PONER_HABITACIONES,
    requiere: REQUIERE_RESERVAS,
  },
  "tipo-de-la-habitacion": {
    ficha: DOMINIO,
    propositos: [
      DE_RESERVAS(
        "El tipo de la habitación al crearla y el tipo nuevo al cambiarla de tipo (solo tipos activos).",
      ),
    ],
    consumidores: [VENTANAS_DE_HABITACIONES],
    ponerPor: PONER_HABITACIONES,
    requiere: REQUIERE_RESERVAS,
  },
  "hora-de-entrada-de-la-habitacion": {
    ficha: DOMINIO,
    propositos: [DE_RESERVAS("La hora de entrada de la habitación (14:00 si no se cambia).")],
    consumidores: [VENTANAS_DE_HABITACIONES],
    ponerPor: PONER_HABITACIONES,
    requiere: REQUIERE_RESERVAS,
  },
  "hora-de-salida-de-la-habitacion": {
    ficha: DOMINIO,
    propositos: [DE_RESERVAS("La hora de salida de la habitación (10:00 si no se cambia).")],
    consumidores: [VENTANAS_DE_HABITACIONES],
    ponerPor: PONER_HABITACIONES,
    requiere: REQUIERE_RESERVAS,
  },
  "vigencia-del-cambio-de-tipo": {
    ficha: DOMINIO,
    propositos: [DE_RESERVAS("Desde qué día la habitación pasa al tipo nuevo (desde hoy).")],
    consumidores: [VENTANAS_DE_HABITACIONES],
    ponerPor: ["habitaciones.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "fecha-de-baja-de-la-habitacion": {
    ficha: DOMINIO,
    propositos: [DE_RESERVAS("Desde qué día la habitación deja de ofrecerse (desde mañana).")],
    consumidores: [VENTANAS_DE_HABITACIONES],
    ponerPor: ["habitaciones.dar_de_baja"],
    requiere: REQUIERE_RESERVAS,
  },
  "habitacion-del-bloqueo": {
    ficha: DOMINIO_DE_BLOQUEOS,
    propositos: [DE_BLOQUEOS("La habitación que se bloquea (de las que hoy se ofrecen).")],
    consumidores: [VENTANAS_DE_BLOQUEOS],
    ponerPor: PONER_BLOQUEOS,
    requiere: REQUIERE_RESERVAS,
  },
  "fecha-desde-del-bloqueo": {
    ficha: DOMINIO_DE_BLOQUEOS,
    propositos: [DE_BLOQUEOS("La primera noche bloqueada (desde hoy).")],
    consumidores: [VENTANAS_DE_BLOQUEOS],
    ponerPor: PONER_BLOQUEOS,
    requiere: REQUIERE_RESERVAS,
  },
  "fecha-hasta-del-bloqueo": {
    ficha: DOMINIO_DE_BLOQUEOS,
    propositos: [
      DE_BLOQUEOS(
        "El día en que la habitación vuelve a estar libre (el de salida): la noche de ese día no se bloquea.",
      ),
    ],
    consumidores: [VENTANAS_DE_BLOQUEOS],
    ponerPor: PONER_BLOQUEOS,
    requiere: REQUIERE_RESERVAS,
  },
  "hora-desde-del-bloqueo": {
    ficha: DOMINIO_DE_BLOQUEOS,
    propositos: [DE_HORAS("La hora en que empieza el bloqueo (de Argentina); opcional.")],
    consumidores: [VENTANAS_DE_BLOQUEOS],
    ponerPor: PONER_BLOQUEOS,
    requiere: REQUIERE_RESERVAS,
  },
  "hora-hasta-del-bloqueo": {
    ficha: DOMINIO_DE_BLOQUEOS,
    propositos: [
      DE_HORAS("La hora en que termina el bloqueo (de Argentina): va con la de inicio, o ninguna."),
    ],
    consumidores: [VENTANAS_DE_BLOQUEOS],
    ponerPor: PONER_BLOQUEOS,
    requiere: REQUIERE_RESERVAS,
  },
  "bloqueo-sin-fecha-de-fin": {
    ficha: DOMINIO_DE_BLOQUEOS,
    propositos: [DE_HORAS("Si el bloqueo dura hasta que alguien lo levante.")],
    consumidores: [VENTANAS_DE_BLOQUEOS],
    ponerPor: PONER_BLOQUEOS,
    requiere: REQUIERE_RESERVAS,
  },
  "motivo-del-bloqueo": {
    ficha: "src/primitivas/texto/motivo-de-bloqueo.ts",
    propositos: [DE_BLOQUEOS("Por qué se bloquea la habitación: obligatorio, de 1 a 200 letras.")],
    consumidores: [VENTANAS_DE_BLOQUEOS],
    ponerPor: PONER_BLOQUEOS,
    requiere: REQUIERE_RESERVAS,
  },
  "nombre-del-armado": {
    ficha: "src/primitivas/texto/nombre-de-armado.ts",
    propositos: [
      DE_ARMADOS(
        "Nombre del armado al crearlo y editarlo: único por empresa, de 1 a 60 caracteres.",
      ),
    ],
    consumidores: [VENTANAS_DE_ARMADOS],
    ponerPor: PONER_ARMADOS,
    requiere: REQUIERE_RESERVAS,
  },
  "plazas-del-armado": {
    ficha: DOMINIO_DE_ARMADOS,
    propositos: [
      DE_ARMADOS("Cuántas plazas tiene el armado al crearlo (de 1 a 99): no cambian nunca."),
    ],
    consumidores: [VENTANAS_DE_ARMADOS],
    ponerPor: ["armados.crear"],
    requiere: REQUIERE_RESERVAS,
  },
  "camas-del-armado": {
    ficha: DOMINIO_DE_ARMADOS,
    propositos: [DE_ARMADOS("Qué camas del catálogo ofrece el armado (el conjunto final).")],
    consumidores: [VENTANAS_DE_ARMADOS],
    ponerPor: ["armados.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "armado-activo": {
    ficha: DOMINIO_DE_ARMADOS,
    propositos: [
      DE_ARMADOS("Si el armado está activo: desactivarlo lo deja de ofrecer, no lo borra."),
    ],
    consumidores: [VENTANAS_DE_ARMADOS],
    ponerPor: ["armados.desactivar", "armados.reactivar"],
    requiere: REQUIERE_RESERVAS,
  },
  "nombre-de-la-cama": {
    ficha: "src/primitivas/texto/nombre-de-cama.ts",
    propositos: [
      DE_ARMADOS(
        "Nombre de la cama al crearla y editarla: único por empresa, de 1 a 60 caracteres.",
      ),
    ],
    consumidores: [VENTANAS_DE_CAMAS],
    ponerPor: PONER_CAMAS,
    requiere: REQUIERE_RESERVAS,
  },
  "descripcion-de-la-cama": {
    ficha: "src/primitivas/texto/nombre-de-cama.ts",
    propositos: [
      DE_ARMADOS("Descripción corta de la cama («2 camas individuales»), de 1 a 80 caracteres."),
    ],
    consumidores: [VENTANAS_DE_CAMAS],
    ponerPor: PONER_CAMAS,
    requiere: REQUIERE_RESERVAS,
  },
  "cama-activa": {
    ficha: "src/primitivas/texto/nombre-de-cama.ts",
    propositos: [
      DE_ARMADOS("Si la cama está activa: desactivarla deja de ofrecerla, no la borra."),
    ],
    consumidores: [VENTANAS_DE_CAMAS],
    ponerPor: ["camas.desactivar", "camas.reactivar"],
    requiere: REQUIERE_RESERVAS,
  },
  "estadia-permite-consumos": {
    ficha: "src/modulos/reservas/casos-de-uso/permiso-de-consumos.ts",
    propositos: [
      {
        para: "Si a la habitación se le pueden cargar consumos del bar (sí o no, por estadía).",
        fuente:
          "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (dueño, 24 y 25/12/2026; DEC-RES-103 y 110); quién: Recepción lo apaga y volver a prenderlo pide un permiso delegable",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/reservas/AccionesDeLaHabitacion.cliente.tsx"],
    ponerPor: ["estadias.editar", "estadias.habilitar_consumos"],
    requiere: REQUIERE_RESERVAS,
  },
  "armados-de-la-habitacion": {
    ficha: DOMINIO_DE_ARMADOS,
    propositos: [
      DE_ARMADOS(
        "Qué armados admite la habitación (el conjunto final); un armado no puede tener más plazas que el tipo.",
      ),
    ],
    consumidores: [VENTANA_DE_ARMADOS_DE_LA_HABITACION],
    ponerPor: ["habitaciones.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "motivo-de-cancelacion-de-la-estadia": {
    ficha: "src/primitivas/texto/motivo-de-cancelacion-de-estadia.ts",
    propositos: [
      DE_LA_RESERVA(
        "Por qué se cancela una habitación de la reserva: obligatorio, de 1 a 200 caracteres.",
      ),
    ],
    consumidores: [VENTANA_DE_CANCELAR_ESTADIA],
    ponerPor: ["estadias.cancelar"],
    requiere: REQUIERE_RESERVAS,
  },
  "motivo-de-deshacer-de-la-estadia": {
    ficha: "src/primitivas/texto/motivo-de-cancelacion-de-estadia.ts",
    propositos: [
      {
        para: "Por qué se deshace la entrada, la salida, el «no vino» o la cancelación: lo exige el servidor cuando deshace gerencia o administración; de 1 a 200 caracteres.",
        fuente:
          "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-11.md (fila 173): acta A-112 punto 5, DEC-RES-164 del repositorio de código",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/reservas/AccionesDeLaHabitacion.cliente.tsx"],
    ponerPor: ["estadias.deshacer"],
    requiere: REQUIERE_RESERVAS,
  },
  "cliente-de-la-estadia": {
    ficha: "src/modulos/reservas/casos-de-uso/estadias-cliente.ts",
    propositos: [
      {
        para: "El cliente (uno ya cargado en Clientes) de UNA habitación de la reserva; se fija una sola vez y no se cambia ni se quita.",
        fuente:
          "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (13/12/2026, «Aprobadas las dos maquetas»: maqueta «Modificar una habitación», DEC-RES-049); quién: quien tenga la acción de editar o de reprogramar estadías",
      },
    ],
    consumidores: [VENTANAS_DE_MODIFICAR],
    ponerPor: ["estadias.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "importe-de-resolucion-de-sena": DE_LA_SENA(
    "src/primitivas/dinero/forma-del-importe.ts",
    "Cuánto de la seña de una cancelada se retiene o se deja a favor: texto decimal con punto y hasta dos decimales.",
  ),
  "motivo-de-resolucion-de-sena": DE_LA_SENA(
    "src/modulos/caja/dominio/texto.ts",
    "Por qué se aparta de lo propuesto sobre la seña, o por qué se anula lo resuelto.",
  ),
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
