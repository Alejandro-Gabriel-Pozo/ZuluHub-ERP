import { DATOS_DEL_PRECIO_DE_RESERVAS } from "./registro-del-precio-de-reservas";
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
const VENTANAS_DE_TARIFAS = "apps/web/ui/plantillas/reservas/VentanasDeTarifas.cliente.tsx";
const DOMINIO_DE_TARIFAS = "src/modulos/tarifas/dominio/tarifas.ts";
const DE_TARIFAS = (para: string): Proposito => ({
  para,
  fuente:
    "arquitectura/decisiones/autorizaciones-del-dueno.md (maqueta de «Tarifas» aprobada el 23/12/2026, DEC-RES-077); quién: Gerente y Administrador",
});
const PONER_TARIFAS = ["tarifas.crear", "tarifas.editar"] as const;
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
  ...DATOS_DEL_PRECIO_DE_RESERVAS,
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
  "motivo-del-bloqueo": {
    ficha: "src/primitivas/texto/motivo-de-bloqueo.ts",
    propositos: [DE_BLOQUEOS("Por qué se bloquea la habitación: obligatorio, de 1 a 200 letras.")],
    consumidores: [VENTANAS_DE_BLOQUEOS],
    ponerPor: PONER_BLOQUEOS,
    requiere: REQUIERE_RESERVAS,
  },
  "nombre-de-la-tarifa": {
    ficha: "src/primitivas/texto/nombre-de-tarifa.ts",
    propositos: [DE_TARIFAS("Nombre de la tarifa al crearla y editarla: único por sucursal.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: PONER_TARIFAS,
    requiere: REQUIERE_RESERVAS,
  },
  "redondeo-de-la-tarifa": {
    ficha: "src/primitivas/dinero/variacion-de-tarifa.ts",
    propositos: [DE_TARIFAS("A qué múltiplo se redondea un porcentaje de la tarifa.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: PONER_TARIFAS,
    requiere: REQUIERE_RESERVAS,
  },
  "concepto-base-de-la-tarifa": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El producto que la tarifa cobra como base (el alojamiento).")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.crear"],
    requiere: REQUIERE_RESERVAS,
  },
  "como-se-cobra-el-concepto": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [
      DE_TARIFAS("Cómo se cobra el concepto: por armado, por adultos, por persona o por menor."),
    ],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: PONER_TARIFAS,
    requiere: REQUIERE_RESERVAS,
  },
  "fecha-desde-de-la-temporada": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("La primera noche de la temporada.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "fecha-hasta-de-la-temporada": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El día siguiente a la última noche de la temporada.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "concepto-de-la-tarifa": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El producto que se suma a la tarifa como concepto.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "rol-del-concepto": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("Si el concepto es base (obligatorio) o adicional.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "concepto-incluido": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("Si el concepto adicional viene incluido: figura y no suma.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.editar"],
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
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
