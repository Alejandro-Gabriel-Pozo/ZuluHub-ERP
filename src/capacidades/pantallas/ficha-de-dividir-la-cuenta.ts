import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE «DIVIDIR LA CUENTA» (SAL-E2, S11) Y DE LA LISTA DE CUENTAS DE UNA MESA DIVIDIDA (S9; DDD:174: toda pantalla nueva nace con ficha). Es parte de la pantalla «Mesa» (`ficha-de-la-mesa.ts`: misma ruta, mismo acceso)
 * y la de «Cobrar» una cuenta hija (`?cuenta=` en la ruta de cobrar la mesa). Declara lo que se ve y se hace en la hoja de reparto por ítems y en la lista de cuentas: los botones con la acción de permiso que cada uno envía y cada texto
 * con SU uso y SU fuente. Todos los textos ya existían en el catálogo (aprobados con las maquetas `salon.html` y `unir.html`, 09/11/2026); ninguno es nuevo. «Por porcentaje» NO tiene pantalla propia: es un cobro con varios
 * importes (DEC-SAL-001); desde SAL-E3 es la hoja «Por porcentaje» del cobro de una mesa, que solo carga las filas de cobro (un ticket, varios cobros). La comprueba `test/web/ficha-de-dividir-la-cuenta.test.ts`. Previene: un botón o un texto que nadie aprobó y una hoja que se desfasa de lo declarado.
 */
const USO_DEL_MODELO = "textos-de-dividir.ts y modelo-de-dividir.ts (SAL-E2)";
const USO_DEL_COBRO =
  "textos-de-dividir-en-el-cobro.ts y HojaDeDividirEnElCobro.cliente.tsx (SAL-E3)";
const SALON_APROBADO = {
  decidio:
    "el dueño, 09/11/2026 (aprobó la maqueta `salon.html`, grupo «Dividir»; Pedernal-docs 11-especificaciones/decisiones-del-dueno-2026-11.md, D115: 302 textos)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta salon.html (grupo «Dividir») y 11-especificaciones/salon-dia-uno-inventario-de-textos.md, sección A.3",
} as const;
const UNIR_APROBADO = {
  decidio:
    "el dueño, 09/11/2026 (aprobó la maqueta `unir.html`, grupo «Dividir por ítems y unir»; D115: 302 textos y CYN 117)",
  donde:
    "Pedernal-docs 10-ux-ui, maqueta unir.html y 11-especificaciones/briefs/salon/SAL-E2-dividir-la-cuenta.md §3 (S11)",
} as const;
const GENERAL_APROBADO = {
  decidio:
    "el dueño, 09/11/2026 (aprobó el texto en la venta rápida y la ficha de la vidriera; D115: 302 textos)",
  donde:
    "Pedernal-docs 10-ux-ui, maquetas venta-rapida-v4.html y salon.html, y 11-especificaciones/salon-dia-uno-inventario-de-textos.md, sección A.3",
} as const;

export const FICHA_DE_DIVIDIR_LA_CUENTA = {
  archivos: [
    "apps/web/ui/plantillas/salon/DividirLaMesa.cliente.tsx",
    "apps/web/ui/plantillas/salon/HojaDeDividir.cliente.tsx",
    "apps/web/ui/plantillas/salon/LineaDeLaDivision.cliente.tsx",
    "apps/web/ui/plantillas/salon/CuentasDeLaMesaDividida.cliente.tsx",
    "apps/web/ui/plantillas/salon/ElegirCuentaDeLaDivision.cliente.tsx",
    "apps/web/ui/plantillas/salon/GruposDeLaCuenta.cliente.tsx",
    "apps/web/ui/plantillas/salon/modelo-de-platos.ts",
    "apps/web/ui/plantillas/salon/UnirODividirLaMesa.cliente.tsx",
    "apps/web/ui/plantillas/salon/modelo-de-dividir.ts",
    "apps/web/ui/plantillas/salon/textos-de-dividir.ts",
    "apps/web/ui/plantillas/salon/CobroDeLaMesa.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/HojaDeDividirEnElCobro.cliente.tsx",
    "apps/web/ui/plantillas/cobrar/textos-de-dividir-en-el-cobro.ts",
    "apps/web/ui/plantillas/cobrar/modelo-de-reparto-en-el-cobro.ts",
    "src/primitivas/cuentas/reparto-por-porcentaje.ts",
    "apps/web/app/s/app/(operacion)/salon/cuenta/[mesaId]/cobrar/page.tsx",
  ],
  rutas: ["/salon/cuenta/[mesaId]", "/salon/cuenta/[mesaId]/cobrar"],
  titulo: "salon.texto.unir_dividir_por_items",
  acceso: "mesas.ver",
  botones: [
    {
      id: "dividir",
      texto: "salon.texto.dividir_dividir_la_cuenta",
      hace: { envia: "salon.dividir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "confirmar-division",
      texto: "salon.texto.unir_dividir_ahora",
      hace: { envia: "salon.dividir" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "cobrar-cuenta",
      texto: "ventas.cobro.cobrar",
      hace: { envia: "tickets.cobrar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "salon.texto.dividir_dividir_la_cuenta": {
      usos: [
        "botón que abre la hoja de dividir",
        USO_DEL_MODELO,
        "botón del cobro de una mesa que abre «Por porcentaje»",
        USO_DEL_COBRO,
      ],
      fuente: SALON_APROBADO,
    },
    "salon.texto.unir_dividir_por_items": {
      usos: ["título de la hoja de dividir por ítems", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.unir_cuentas": {
      usos: ["subtítulo de la lista de cuentas de la hoja", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.unir_agregar_cuenta": {
      usos: ["botón de sumar una cuenta (hasta el máximo)", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.unir_falta_asignar": {
      usos: ["estado de la línea que no se repartió del todo", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.unir_cuenta_vacia": {
      usos: ["estado de la cuenta sin nada", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.dividir_no_se_deshace": {
      usos: ["aviso en la hoja, antes de «Confirmar división»", USO_DEL_MODELO],
      fuente: {
        decidio: "el dueño, 24/12/2026 (hoja 11, punto 5: el texto del aviso)",
        donde:
          "Pedernal-docs: respuesta del dueño del 24/12/2026 transmitida por el orquestador (hoja 11, punto 5); acta A-73 y arquitectura/decisiones/registro/DEC-SAL-025.json del repositorio de código",
      },
    },
    "salon.texto.unir_dividir_ahora": {
      usos: ["botón «Confirmar división»", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.unir_entero": {
      usos: ["forma de repartir una línea: entera a una cuenta", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.unir_por_unidades": {
      usos: ["forma de repartir una línea: cada unidad a una cuenta", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.unir_compartido": {
      usos: ["forma de repartir una línea: en partes iguales entre cuentas", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.unir_repartir": {
      usos: ["rótulo de las formas de repartir una línea", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.unir_entre_cuales": {
      usos: ["rótulo de las cuentas entre las que se comparte una línea", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.unir_el_centavo_que_sobra_va_a_la_cuenta_1": {
      usos: ["aviso de una línea compartida", USO_DEL_MODELO],
      fuente: UNIR_APROBADO,
    },
    "salon.texto.dividir_por_porcentaje": {
      usos: [
        "título de la hoja de dividir por porcentaje dentro del cobro de una mesa",
        USO_DEL_COBRO,
      ],
      fuente: SALON_APROBADO,
    },
    "salon.texto.dividir_parte": {
      usos: [
        "rótulo «Parte N» de cada parte de la hoja por porcentaje (con el número y «(%)»)",
        USO_DEL_COBRO,
      ],
      fuente: SALON_APROBADO,
    },
    "salon.texto.dividir_resto": {
      usos: ["rótulo de la parte 1: el resto hasta 100 %", USO_DEL_COBRO],
      fuente: SALON_APROBADO,
    },
    "salon.texto.dividir_agregar_parte": {
      usos: ["botón de sumar una parte (hasta el máximo de partes por porcentaje)", USO_DEL_COBRO],
      fuente: SALON_APROBADO,
    },
    "salon.texto.dividir_usar_en_el_cobro": {
      usos: [
        "botón que pasa los importes de las partes a las filas de cobro (no cobra)",
        USO_DEL_COBRO,
      ],
      fuente: SALON_APROBADO,
    },
    "salon.texto.dividir_cuenta_n": {
      usos: [
        "rótulo «Cuenta N» de cada cuenta (plantilla con la N final)",
        "botón que elige a qué cuenta agregar (ElegirCuentaDeLaDivision.cliente.tsx, DEC-SAL-016)",
        "título del catálogo con la cuenta elegida («Agregar · Cuenta N»)",
        USO_DEL_MODELO,
      ],
      fuente: SALON_APROBADO,
    },
    "salon.texto.dividir_pendiente": {
      usos: ["estado de una cuenta hija sin cobrar", USO_DEL_MODELO],
      fuente: SALON_APROBADO,
    },
    "salon.texto.dividir_cobrada": {
      usos: ["estado de una cuenta hija ya cobrada", USO_DEL_MODELO],
      fuente: SALON_APROBADO,
    },
    "salon.texto.dividir_volver_a_las_cuentas": {
      usos: ["botón del resultado de cobrar una cuenta cuando quedan otras", USO_DEL_MODELO],
      fuente: SALON_APROBADO,
    },
    "salon.texto.dividir_mesa_cobrada": {
      usos: ["aviso del resultado de cobrar la última cuenta", USO_DEL_MODELO],
      fuente: SALON_APROBADO,
    },
    "ventas.venta.cancelar": {
      usos: ["botón «Cancelar» de la hoja", USO_DEL_MODELO],
      fuente: GENERAL_APROBADO,
    },
    "vidriera.producto.cerrar": {
      usos: ["nombre accesible del botón de cerrar la hoja", USO_DEL_MODELO],
      fuente: GENERAL_APROBADO,
    },
    "ventas.cobro.cobrar": {
      usos: ["botón «Cobrar» de cada cuenta hija", USO_DEL_MODELO],
      fuente: GENERAL_APROBADO,
    },
    "ventas.cobro.importe": {
      usos: ["rótulo del importe de cada parte de la hoja por porcentaje", USO_DEL_COBRO],
      fuente: GENERAL_APROBADO,
    },
    "ventas.venta.quitar": {
      usos: ["botón de quitar una parte de la hoja por porcentaje", USO_DEL_COBRO],
      fuente: GENERAL_APROBADO,
    },
    "ventas.cobro.volver_al_cobro": {
      usos: [
        "nombre accesible del botón de volver de la hoja por porcentaje al cobro",
        USO_DEL_COBRO,
      ],
      fuente: GENERAL_APROBADO,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
