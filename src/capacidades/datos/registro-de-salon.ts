import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos del salón del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo, sin pisar a los demás): los cinco datos de una mesa de la pantalla
 * «Mesas» y, desde la capacidad operativa (0128), las sillas y los comensales. Los rangos y las listas cerradas viven UNA vez, en `src/modulos/salon/dominio/mesa.ts` (la ficha del dato); la pantalla no escribe ningún número.
 */

const FORMULARIO_DE_MESA = "apps/web/ui/plantillas/salon/FormularioDeMesa.cliente.tsx";
const EDITOR_DEL_SALON = "apps/web/ui/plantillas/salon/PiezasDelEditor.cliente.tsx";
const FICHA_DE_LA_MESA = "src/modulos/salon/dominio/mesa.ts";
const FICHA_DE_LA_CAPACIDAD = "src/modulos/salon/dominio/capacidad.ts";
const PANTALLAS_DE_COMENSALES = [
  "apps/web/ui/plantillas/salon/AbrirLaMesa.cliente.tsx",
  "apps/web/ui/plantillas/salon/ComensalesDeLaCuenta.cliente.tsx",
  "apps/web/ui/plantillas/salon/HojaDeUnir.cliente.tsx",
] as const;
const REQUIERE_SALON = { modulo: "salon", estadoDeEmpresa: ["ACTIVE"] } as const;
const PONER_MESAS = ["mesas.crear", "mesas.editar"] as const;

const DE_LA_CAPACIDAD = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-11.md (fila del 02/12/2026 por asentar: «Sí, corregir comensales; aprobado», capacidad operativa del salón; DEC-SAL-011) y la maqueta que el dueño aprobó; quién: Gerente y Administrador cargan las sillas (mesas.*); abrir y corregir la cuenta, los tres roles (cuentas.abrir); unir, salon.unir",
});

const DE_LA_MESA = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/e7-salon-e-impresion-especificacion.md §3.4 (`crearMesa` y `editarMesa`) y §10, y la maqueta aprobada el 09/11/2026 (`mesas.html`, «Agregar mesa» y «Editar mesa», carpeta de prototipos de Pedernal-docs 10-ux-ui); quién: Gerente y Administrador (el dueño, mesas.*)",
});

const FILTROS_DE_CERRADAS =
  "apps/web/ui/plantillas/salon/FormularioDeFiltrosDeCerradas.cliente.tsx";
const DE_CERRADAS = (para: string): DefinicionDeDato => ({
  ficha: "src/modulos/salon/consultas/sin-consumo.ts",
  propositos: [
    {
      para,
      fuente:
        "arquitectura/decisiones/autorizaciones-del-dueno.md (A-69: cerrar sin consumo y su reporte por usuario y día; DEC-SAL-021); quién: Gerente y Administrador",
    },
  ],
  consumidores: [FILTROS_DE_CERRADAS],
  ponerPor: ["salon.cerrar_sin_consumo"],
  requiere: REQUIERE_SALON,
});

export const DATOS_DE_SALON = {
  "fecha-desde-de-cerradas-sin-consumo": DE_CERRADAS(
    "Primera jornada del período del reporte de cuentas cerradas sin consumo; sin fechas, el mes en curso.",
  ),
  "fecha-hasta-de-cerradas-sin-consumo": DE_CERRADAS(
    "Última jornada del período del reporte de cuentas cerradas sin consumo; sin fechas, hoy.",
  ),
  "numero-de-mesa": {
    ficha: FICHA_DE_LA_MESA,
    propositos: [
      DE_LA_MESA("Número de la mesa al crearla y editarla: de 1 a 99, único por sucursal."),
      DE_LA_MESA(
        "Número de la mesa elegida en «Armar el salón» (el editor del plano del gerente): de 1 a 99, único por sucursal.",
      ),
    ],
    consumidores: [FORMULARIO_DE_MESA, EDITOR_DEL_SALON],
    ponerPor: PONER_MESAS,
    requiere: REQUIERE_SALON,
  },
  "forma-de-mesa": {
    ficha: FICHA_DE_LA_MESA,
    propositos: [DE_LA_MESA("Forma de la mesa: redonda, cuadrada o larga.")],
    consumidores: [FORMULARIO_DE_MESA],
    ponerPor: PONER_MESAS,
    requiere: REQUIERE_SALON,
  },
  "tamano-de-mesa": {
    ficha: FICHA_DE_LA_MESA,
    propositos: [DE_LA_MESA("Tamaño de la mesa: chica, mediana o grande.")],
    consumidores: [FORMULARIO_DE_MESA],
    ponerPor: PONER_MESAS,
    requiere: REQUIERE_SALON,
  },
  "columna-de-mesa": {
    ficha: FICHA_DE_LA_MESA,
    propositos: [DE_LA_MESA("Columna de la esquina de la mesa en el plano (de 1 a 14).")],
    consumidores: [FORMULARIO_DE_MESA],
    ponerPor: PONER_MESAS,
    requiere: REQUIERE_SALON,
  },
  "fila-de-mesa": {
    ficha: FICHA_DE_LA_MESA,
    propositos: [DE_LA_MESA("Fila de la esquina de la mesa en el plano (de 1 a 9).")],
    consumidores: [FORMULARIO_DE_MESA],
    ponerPor: PONER_MESAS,
    requiere: REQUIERE_SALON,
  },
  "sillas-de-la-mesa": {
    ficha: FICHA_DE_LA_CAPACIDAD,
    propositos: [DE_LA_CAPACIDAD("Sillas de la mesa al crearla y editarla: de 1 a 40.")],
    consumidores: [FORMULARIO_DE_MESA],
    ponerPor: PONER_MESAS,
    requiere: REQUIERE_SALON,
  },
  "comensales-de-la-cuenta": {
    ficha: FICHA_DE_LA_CAPACIDAD,
    propositos: [
      DE_LA_CAPACIDAD(
        "Cuántos comensales se sentaron: al abrir la cuenta de una mesa (obligatorio, de 1 a 99, sin valor por defecto), al corregirlos mientras está abierta y al unir mesas.",
      ),
    ],
    consumidores: PANTALLAS_DE_COMENSALES,
    ponerPor: ["cuentas.abrir", "salon.unir"],
    requiere: REQUIERE_SALON,
  },
  "sillas-de-la-union": {
    ficha: FICHA_DE_LA_CAPACIDAD,
    propositos: [
      DE_LA_CAPACIDAD(
        "Sillas de la mesa unida: se propone la suma de las de cada mesa y quien une puede corregirla (de 1 a 99).",
      ),
    ],
    consumidores: [PANTALLAS_DE_COMENSALES[2]],
    ponerPor: ["salon.unir"],
    requiere: REQUIERE_SALON,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
