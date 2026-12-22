import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * Los datos de la configuración fiscal del registro de datos (ver `registro.ts`), en su propio archivo (un fragmento por módulo/pantalla) para que dos ramas
 * que suman datos de pantallas distintas no toquen las mismas líneas. Un dato no puede estar en dos fragmentos (`test/arquitectura/datos-por-modulo.test.ts`).
 *
 * `ponerPor` y `requiere` salen del caso de uso que guarda estos datos: `guardarBorradorDeDatosFiscales` exige `datos_fiscales.editar`, acción del módulo
 * `administracion` (`src/capacidades/modulos/catalogo.ts`). `estadoDeEmpresa` es solo `ACTIVE` (supuesto DEC-0062, lo más cerrado).
 */

const REQUIERE_ADMINISTRACION = { modulo: "administracion", estadoDeEmpresa: ["ACTIVE"] } as const;
const CONSUMIDOR_DE_DATOS_FISCALES =
  "apps/web/ui/plantillas/configuracion-fiscal/FormularioDeDatosFiscales.cliente.tsx";
const CONSUMIDOR_DE_PUNTO_DE_VENTA =
  "apps/web/ui/plantillas/configuracion-fiscal/FormularioDePuntoDeVenta.cliente.tsx";
const CONSUMIDOR_DE_PEDIDO_DE_CERTIFICADO =
  "apps/web/ui/plantillas/configuracion-fiscal/PasoGenerarPedido.cliente.tsx";
const PONER_PUNTO_DE_VENTA = ["puntos_de_venta.crear", "puntos_de_venta.editar"] as const;
const FUENTE_DE_PANTALLAS = "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md";

/** El domicilio propio de cada punto de venta usa los mismos datos de domicilio que el fiscal (D-63). */
const EN_EL_PUNTO_DE_VENTA = (para: string) => ({
  para,
  fuente: `${FUENTE_DE_PANTALLAS} D-63 y h7-fiscal.md §B.4`,
});

export const DATOS_DE_FISCAL = {
  "razon-social-del-emisor": {
    ficha: "src/primitivas/texto/nombre-o-razon-social.ts",
    propositos: [
      {
        para: "Razón social fiscal del emisor, que edita el gerente dentro de los datos fiscales (obligatoria para confirmar).",
        fuente: "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.3 (`razon_social`) y §F.1",
      },
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES],
    ponerPor: ["datos_fiscales.editar"],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "condicion-iva-del-emisor": {
    ficha: "src/primitivas/identificacion-fiscal/condicion-iva.ts",
    propositos: [
      {
        para: "Condición frente al IVA del emisor en sus datos fiscales (obligatoria para confirmar).",
        fuente: "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.3 (`condicion_iva`)",
      },
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES],
    ponerPor: ["datos_fiscales.editar"],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "calle-de-domicilio": {
    ficha: "src/primitivas/domicilio/domicilio.ts",
    propositos: [
      {
        para: "Calle del domicilio fiscal del emisor.",
        fuente:
          "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.3 (`domicilio_fiscal_id`) y §B.4",
      },
      EN_EL_PUNTO_DE_VENTA("Calle del domicilio de un punto de venta."),
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES, CONSUMIDOR_DE_PUNTO_DE_VENTA],
    ponerPor: ["datos_fiscales.editar", ...PONER_PUNTO_DE_VENTA],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "numero-de-calle-de-domicilio": {
    ficha: "src/primitivas/domicilio/domicilio.ts",
    propositos: [
      {
        para: "Número del domicilio fiscal del emisor (hasta seis dígitos o `S/N`).",
        fuente: "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.4 (domicilios y provincias)",
      },
      EN_EL_PUNTO_DE_VENTA("Número de la calle del domicilio de un punto de venta."),
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES, CONSUMIDOR_DE_PUNTO_DE_VENTA],
    ponerPor: ["datos_fiscales.editar", ...PONER_PUNTO_DE_VENTA],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "piso-de-domicilio": {
    ficha: "src/primitivas/domicilio/domicilio.ts",
    propositos: [
      {
        para: "Piso del domicilio fiscal del emisor (opcional).",
        fuente:
          "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.4 (piso, departamento y CP opcionales)",
      },
      EN_EL_PUNTO_DE_VENTA("Piso del domicilio de un punto de venta."),
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES, CONSUMIDOR_DE_PUNTO_DE_VENTA],
    ponerPor: ["datos_fiscales.editar", ...PONER_PUNTO_DE_VENTA],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "departamento-de-domicilio": {
    ficha: "src/primitivas/domicilio/domicilio.ts",
    propositos: [
      {
        para: "Departamento del domicilio fiscal del emisor (opcional).",
        fuente:
          "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.4 (piso, departamento y CP opcionales)",
      },
      EN_EL_PUNTO_DE_VENTA("Departamento del domicilio de un punto de venta."),
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES, CONSUMIDOR_DE_PUNTO_DE_VENTA],
    ponerPor: ["datos_fiscales.editar", ...PONER_PUNTO_DE_VENTA],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "localidad-de-domicilio": {
    ficha: "src/primitivas/domicilio/domicilio.ts",
    propositos: [
      {
        para: "Localidad del domicilio fiscal del emisor.",
        fuente: "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.4 (domicilios y provincias)",
      },
      EN_EL_PUNTO_DE_VENTA("Localidad del domicilio de un punto de venta."),
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES, CONSUMIDOR_DE_PUNTO_DE_VENTA],
    ponerPor: ["datos_fiscales.editar", ...PONER_PUNTO_DE_VENTA],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "provincia-de-domicilio": {
    ficha: "src/primitivas/domicilio/provincias.ts",
    propositos: [
      {
        para: "Provincia del domicilio fiscal del emisor, elegida del catálogo de 24 jurisdicciones.",
        fuente:
          "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.4 (`provincia`: catálogo global)",
      },
      EN_EL_PUNTO_DE_VENTA("Provincia del domicilio de un punto de venta."),
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES, CONSUMIDOR_DE_PUNTO_DE_VENTA],
    ponerPor: ["datos_fiscales.editar", ...PONER_PUNTO_DE_VENTA],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "codigo-postal-de-domicilio": {
    ficha: "src/primitivas/domicilio/domicilio.ts",
    propositos: [
      {
        para: "Código postal del domicilio fiscal del emisor (opcional).",
        fuente:
          "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.4 (formato del CP NO VERIFICADO: alfanumérico de 4 a 8)",
      },
      EN_EL_PUNTO_DE_VENTA("Código postal del domicilio de un punto de venta."),
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES, CONSUMIDOR_DE_PUNTO_DE_VENTA],
    ponerPor: ["datos_fiscales.editar", ...PONER_PUNTO_DE_VENTA],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "condicion-de-ingresos-brutos": {
    ficha: "src/primitivas/identificacion-fiscal/ingresos-brutos.ts",
    propositos: [
      {
        para: "Cómo se declara Ingresos Brutos en los datos fiscales del emisor: con número de inscripción o como «No contribuyente».",
        fuente:
          "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.3 (`iibb_condicion`) y D-115/D-116 (RG 1415 Anexo II A.I.a punto 4)",
      },
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES],
    ponerPor: ["datos_fiscales.editar"],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "numero-de-ingresos-brutos": {
    ficha: "src/primitivas/identificacion-fiscal/ingresos-brutos.ts",
    propositos: [
      {
        para: "Número de inscripción en Ingresos Brutos del emisor (cuando no es «No contribuyente»).",
        fuente:
          "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.3 (`iibb_numero`) y D-115/D-116 (RG 1415 Anexo II A.I.a punto 4)",
      },
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES],
    ponerPor: ["datos_fiscales.editar"],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "inicio-de-actividades": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      {
        para: "Fecha de inicio de actividades del emisor, fecha civil aaaa-mm-dd (obligatoria para confirmar).",
        fuente: "Pedernal-docs/11-especificaciones/h7-fiscal.md §B.3 (`inicio_actividades`)",
      },
    ],
    consumidores: [CONSUMIDOR_DE_DATOS_FISCALES],
    ponerPor: ["datos_fiscales.editar"],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "sucursal-de-punto-de-venta-traido-de-arca": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Sucursal de la empresa a la que se asigna un punto de venta que ARCA ya tiene y el gerente trae a Pedernal: una sola, entre las abiertas (pantalla «Traer desde ARCA»).",
        fuente:
          "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-11.md, aprobación del dueño del 15/12/2026 («Bien, está bien») de la maqueta «Activar facturación» v5 y DEC-FIS-050",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/configuracion-fiscal/TraerDesdeArca.cliente.tsx"],
    ponerPor: ["puntos_de_venta.crear"],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "numero-de-punto-de-venta-propio": {
    ficha: "src/modulos/fiscal/dominio/punto-de-venta.ts",
    propositos: [
      {
        para: "Número del punto de venta de la empresa al darlo de alta o editarlo (el que está habilitado en ARCA).",
        fuente: `${FUENTE_DE_PANTALLAS} D-66 y D-77`,
      },
    ],
    consumidores: [CONSUMIDOR_DE_PUNTO_DE_VENTA],
    ponerPor: PONER_PUNTO_DE_VENTA,
    requiere: REQUIERE_ADMINISTRACION,
  },
  "sucursal-de-punto-de-venta": {
    ficha: "src/primitivas/identificadores/marca.ts",
    propositos: [
      {
        para: "Sucursal a la que pertenece el punto de venta, al darlo de alta o editarlo (al crear, solo una abierta).",
        fuente: `${FUENTE_DE_PANTALLAS} D-78`,
      },
    ],
    consumidores: [CONSUMIDOR_DE_PUNTO_DE_VENTA],
    ponerPor: PONER_PUNTO_DE_VENTA,
    requiere: REQUIERE_ADMINISTRACION,
  },
  "alias-de-certificado": {
    ficha: "src/modulos/fiscal/dominio/certificado-pedido.ts",
    propositos: [
      {
        para: "Alias del certificado de ARCA al generar el pedido; en un reemplazo viene cargado el del vigente.",
        fuente: `${FUENTE_DE_PANTALLAS} D-90 y D-91`,
      },
    ],
    consumidores: [CONSUMIDOR_DE_PEDIDO_DE_CERTIFICADO],
    ponerPor: ["certificados.gestionar"],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "cuit-del-titular-del-certificado": {
    ficha: "src/primitivas/identificacion-fiscal/cuit.ts",
    propositos: [
      {
        para: "CUIT del titular del certificado al generar el pedido.",
        fuente: `${FUENTE_DE_PANTALLAS} D-90`,
      },
    ],
    consumidores: [CONSUMIDOR_DE_PEDIDO_DE_CERTIFICADO],
    ponerPor: ["certificados.gestionar"],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "organizacion-del-certificado": {
    ficha: "src/modulos/fiscal/dominio/certificado-pedido.ts",
    propositos: [
      {
        para: "Organización que figura en el pedido del certificado.",
        fuente: `${FUENTE_DE_PANTALLAS} D-90`,
      },
    ],
    consumidores: [CONSUMIDOR_DE_PEDIDO_DE_CERTIFICADO],
    ponerPor: ["certificados.gestionar"],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "certificado-de-arca-pegado": {
    ficha: "src/modulos/fiscal/dominio/certificado-carga.ts",
    propositos: [
      {
        para: "Texto del certificado que entregó ARCA, pegado para cargarlo (no se sube archivo).",
        fuente: "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md D-90 (4)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/configuracion-fiscal/PasoCargarCertificado.cliente.tsx"],
    ponerPor: ["certificados.gestionar"],
    requiere: REQUIERE_ADMINISTRACION,
  },
  "pedido-de-certificado": {
    ficha: "src/modulos/fiscal/dominio/certificado-pedido.ts",
    propositos: [
      {
        para: "Pedido de certificado generado, que se muestra una sola vez para copiarlo y subirlo a ARCA; no se escribe.",
        fuente: "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md D-90 (3)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/configuracion-fiscal/PasoDelPedido.cliente.tsx"],
    ponerPor: ["certificados.gestionar"],
    requiere: REQUIERE_ADMINISTRACION,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
