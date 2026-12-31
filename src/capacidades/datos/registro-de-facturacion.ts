import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * Los datos del módulo facturación del registro de datos (ver `registro.ts`), en su propio archivo para que dos ramas que suman datos de módulos distintos no toquen
 * las mismas líneas: solo cambia la ubicación, ningún dato ni consumidor. Un dato no puede estar en dos fragmentos (lo comprueba `test/arquitectura/datos-por-modulo.test.ts`).
 */

const REQUIERE_FACTURACION = { modulo: "facturacion", estadoDeEmpresa: ["ACTIVE"] } as const;

export const DATOS_DE_FACTURACION = {
  "fecha-civil": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      {
        para: "Período personalizado (desde, hasta) del listado de comprobantes.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 1: Listado de comprobantes»",
      },
    ],
    consumidores: [
      "apps/web/ui/componentes/Campo.test.tsx",
      "apps/web/ui/plantillas/facturacion/FormularioDeFiltros.cliente.tsx",
    ],
    ponerPor: ["comprobantes.ver"],
    requiere: REQUIERE_FACTURACION,
  },
  importe: {
    ficha: "src/primitivas/dinero/importe.ts",
    propositos: [
      {
        para: "Importe unitario de cada renglón al emitir una factura (importes como texto decimal).",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 3: Emitir una factura» (paso 2, renglones)",
      },
      {
        para: "Importe a anular por alícuota en la anulación parcial (D-69).",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 2: Detalle de un comprobante» (anulación por importe) y registro de decisiones D-69",
      },
    ],
    consumidores: [
      "apps/web/ui/componentes/CampoImporte.test.tsx",
      "apps/web/ui/plantillas/facturacion/PasosDeEmision.tsx",
      "apps/web/ui/plantillas/facturacion/PantallaDeAnularComprobante.cliente.tsx",
    ],
    ponerPor: ["comprobantes.emitir", "notas_de_credito.emitir", "presupuestos.preparar"],
    requiere: REQUIERE_FACTURACION,
  },
  cantidad: {
    ficha: "src/primitivas/cantidad/cantidad.ts",
    propositos: [
      {
        para: "Cantidad de cada renglón al emitir una factura.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 3: Emitir una factura» (paso 2, renglones)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/PasosDeEmision.tsx"],
    ponerPor: ["comprobantes.emitir", "presupuestos.preparar"],
    requiere: REQUIERE_FACTURACION,
  },
  "nombre-o-razon-social": {
    ficha: "src/primitivas/texto/nombre-o-razon-social.ts",
    propositos: [
      {
        para: "Nombre o razón social del cliente al emitir una factura (RG 1415 Anexo II A.II: se imprime en la factura).",
        fuente:
          "Pedernal-docs/11-especificaciones/emitir-plan-factura-a.md §1 (decisiones del dueño, 2026-11-06) y facturador-contratos-de-pantalla.md «Contrato de la pantalla 3: Emitir una factura» (paso 1, cliente)",
      },
    ],
    consumidores: [
      "apps/web/ui/componentes/Campo.test.tsx",
      "apps/web/ui/patrones/Superposicion.test.tsx",
      "apps/web/ui/plantillas/facturacion/PasosDeEmision.tsx",
    ],
    ponerPor: ["comprobantes.emitir"],
    requiere: REQUIERE_FACTURACION,
  },
  "documento-de-identidad": {
    ficha: "src/primitivas/identificacion-fiscal/documento.ts",
    propositos: [
      {
        para: "Tipo y número de documento del cliente al emitir una factura (CUIT, CUIL, CDI, DNI o pasaporte; la clase A exige CUIT).",
        fuente:
          "Pedernal-docs/11-especificaciones/emitir-plan-factura-a.md §1 (decisiones del dueño, 2026-11-06) y facturador-contratos-de-pantalla.md «Contrato de la pantalla 3: Emitir una factura» (paso 1, cliente)",
      },
    ],
    consumidores: [
      "apps/web/ui/componentes/CampoDeDocumento.test.tsx",
      "apps/web/ui/plantillas/facturacion/PasosDeEmision.tsx",
    ],
    ponerPor: ["comprobantes.emitir"],
    requiere: REQUIERE_FACTURACION,
  },
  "domicilio-libre": {
    ficha: "src/primitivas/domicilio/domicilio-libre.ts",
    propositos: [
      {
        para: "Domicilio comercial del cliente al emitir una factura: obligatorio salvo consumidor final (RG 1415 Anexo II A.II).",
        fuente:
          "Pedernal-docs/11-especificaciones/emitir-plan-factura-a.md §1 (decisiones del dueño, 2026-11-06) y facturador-contratos-de-pantalla.md «Contrato de la pantalla 3: Emitir una factura» (paso 1, cliente)",
      },
    ],
    consumidores: [
      "apps/web/ui/componentes/AreaDeTexto.test.tsx",
      "apps/web/ui/plantillas/facturacion/PasosDeEmision.tsx",
    ],
    ponerPor: ["comprobantes.emitir"],
    requiere: REQUIERE_FACTURACION,
  },
  "condicion-iva": {
    ficha: "src/primitivas/identificacion-fiscal/condicion-iva.ts",
    propositos: [
      {
        para: "Condición frente al IVA del cliente al emitir una factura (de ella sale la letra A, B o C).",
        fuente:
          "Pedernal-docs/11-especificaciones/emitir-plan-factura-a.md §1 (decisiones del dueño, 2026-11-06) y facturador-contratos-de-pantalla.md «Contrato de la pantalla 3: Emitir una factura» (paso 1, cliente)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/PasosDeEmision.tsx"],
    ponerPor: ["comprobantes.emitir"],
    requiere: REQUIERE_FACTURACION,
  },
  "cargos-a-facturar-de-estadia": {
    ficha: "src/composicion/factura-de-estadia-tipos.ts",
    propositos: [
      {
        para: "Qué noches y consumos de la cuenta de una estadía entran en la factura que se emite (casillas, todas marcadas de entrada).",
        fuente:
          "arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-79 (facturación de la estadía); dueño 28/12/2026, vía orquestador: facturar después, eligiendo.",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/PantallaDeFacturarEstadia.cliente.tsx"],
    ponerPor: ["comprobantes.emitir"],
    requiere: REQUIERE_FACTURACION,
  },
  "condicion-de-venta": {
    ficha: "src/primitivas/comprobante-fiscal/condicion-de-venta.ts",
    propositos: [
      {
        para: "Condición de venta de la factura, la nota de crédito o la de débito, elegida al emitir de la lista de RCEL (casillas de selección múltiple); se imprime (RG 1415 Anexo II B.e).",
        fuente:
          "Registro de decisiones DEC-FIS-045 (dueño, 15/12/2026, «B como en Arca») y Pedernal-docs/12-referencias-externas/arca-normas-de-comprobantes/rcel-condiciones-de-venta.md",
      },
    ],
    // Las casillas viven en un solo campo, que usan Emitir (PasosDeEmision), Emitir desde una venta y Anular.
    consumidores: ["apps/web/ui/plantillas/facturacion/CampoDeCondicionDeVenta.tsx"],
    ponerPor: ["comprobantes.emitir", "notas_de_credito.emitir"],
    requiere: REQUIERE_FACTURACION,
  },
  "busqueda-de-comprobantes": {
    ficha: "src/modulos/fiscal/consultas/criterios-de-listado.ts",
    propositos: [
      {
        para: "Buscar en el listado de comprobantes por nombre o CUIT.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 1: Listado de comprobantes» (aceptado por DEC-PAN-128)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/FormularioDeFiltros.cliente.tsx"],
    ponerPor: ["comprobantes.ver"],
    requiere: REQUIERE_FACTURACION,
  },
  "periodo-del-listado-de-comprobantes": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      {
        para: "Período del listado de comprobantes.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 1: Listado de comprobantes» (aceptado por DEC-PAN-128)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/FormularioDeFiltros.cliente.tsx"],
    ponerPor: ["comprobantes.ver"],
    requiere: REQUIERE_FACTURACION,
  },
  "estado-del-listado-de-comprobantes": {
    ficha: "src/modulos/fiscal/dominio/estados-de-comprobante.ts",
    propositos: [
      {
        para: "Filtrar el listado por estado del comprobante.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 1: Listado de comprobantes» y D-52 (aceptado por DEC-PAN-128)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/FormularioDeFiltros.cliente.tsx"],
    ponerPor: ["comprobantes.ver"],
    requiere: REQUIERE_FACTURACION,
  },
  "letra-del-listado-de-comprobantes": {
    ficha: "src/modulos/fiscal/dominio/letra-de-comprobante.ts",
    propositos: [
      {
        para: "Filtrar el listado por letra.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 1: Listado de comprobantes» (aceptado por DEC-PAN-128)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/FormularioDeFiltros.cliente.tsx"],
    ponerPor: ["comprobantes.ver"],
    requiere: REQUIERE_FACTURACION,
  },
  "punto-de-venta-del-listado-de-comprobantes": {
    ficha: "src/modulos/fiscal/dominio/punto-de-venta.ts",
    propositos: [
      {
        para: "Filtrar el listado por punto de venta de la sucursal.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 1: Listado de comprobantes» y D-18 (aceptado por DEC-PAN-128)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/FormularioDeFiltros.cliente.tsx"],
    ponerPor: ["comprobantes.ver"],
    requiere: REQUIERE_FACTURACION,
  },
  "sucursal-de-facturacion": {
    ficha: "src/modulos/fiscal/dominio/punto-de-venta.ts",
    propositos: [
      {
        para: "La sucursal con la que se trabaja en facturación, entre las que la persona tiene permitidas.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md D-34 y D-36 (aceptado por DEC-PAN-128)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/EleccionDeSucursal.cliente.tsx"],
    ponerPor: ["comprobantes.ver"],
    requiere: REQUIERE_FACTURACION,
  },
  "descripcion-de-renglon-de-factura": {
    ficha: "src/modulos/fiscal/dominio/comprobante-nuevo.ts",
    propositos: [
      {
        para: "Descripción de cada renglón al emitir una factura.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 3: Emitir una factura» (paso 2) (aceptado por DEC-PAN-128)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/PasosDeEmision.tsx"],
    ponerPor: ["comprobantes.emitir"],
    requiere: REQUIERE_FACTURACION,
  },
  "alicuota-de-renglon-de-factura": {
    ficha: "src/modulos/fiscal/dominio/comprobante-nuevo.ts",
    propositos: [
      {
        para: "Alícuota de IVA del renglón, cuando corresponde.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 3: Emitir una factura» (paso 2) (aceptado por DEC-PAN-128)",
      },
    ],
    consumidores: [
      "apps/web/ui/plantillas/facturacion/PasosDeEmision.tsx",
      "apps/web/ui/plantillas/facturacion/PantallaDeFacturarSena.cliente.tsx",
    ],
    ponerPor: ["comprobantes.emitir"],
    requiere: REQUIERE_FACTURACION,
  },
  "punto-de-venta-al-emitir": {
    ficha: "src/modulos/fiscal/dominio/punto-de-venta.ts",
    propositos: [
      {
        para: "Punto de venta con el que se emite, cuando la sucursal tiene varios activos.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md «Contrato de la pantalla 3: Emitir una factura» (paso 3), D-6 y D-86 (aceptado por DEC-PAN-128)",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/PasosDeEmision.tsx"],
    ponerPor: ["comprobantes.emitir"],
    requiere: REQUIERE_FACTURACION,
  },
  "motivo-de-anulacion-de-comprobante": {
    ficha: "src/modulos/fiscal/dominio/comprobante-nuevo.ts",
    propositos: [
      {
        para: "Motivo, obligatorio y de texto libre, al anular un comprobante con una nota de crédito.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md D-9 y «Flujo de la anulación», paso 2",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/PantallaDeAnularComprobante.cliente.tsx"],
    ponerPor: ["notas_de_credito.emitir"],
    requiere: REQUIERE_FACTURACION,
  },
  "formato-de-impresion-de-comprobante": {
    ficha: "src/modulos/fiscal/dominio/modelo-de-impresion.ts",
    propositos: [
      {
        para: "Formato con el que se ve e imprime un comprobante: A4 o ticket.",
        fuente:
          "Pedernal-docs/11-especificaciones/facturador-contratos-de-pantalla.md D-97, D-100 y D-111",
      },
    ],
    consumidores: ["apps/web/ui/plantillas/facturacion/PantallaDeImprimirComprobante.cliente.tsx"],
    ponerPor: ["comprobantes.ver"],
    requiere: REQUIERE_FACTURACION,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
