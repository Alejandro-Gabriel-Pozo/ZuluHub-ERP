import type { DatoDeConsola } from "./tipos-de-datos";

/**
 * Los datos de la consola de plataforma para el alta de empresa, el cambio de plan y la confirmación de una versión de submarca (ver `registro.ts`). Fuente: los casos de
 * uso de plataforma en las especificaciones, aceptados por DEC-PAN-127.
 */

const ALTA = "apps/plataforma/pantallas/formulario-de-alta.cliente.tsx";
const CAMBIO = "apps/plataforma/pantallas/cambio-de-plan.cliente.tsx";
const CASILLA_PROGRAMADA = "apps/plataforma/pantallas/casilla-de-programada.cliente.tsx";
const CONFIRMAR_SUBMARCA = "apps/plataforma/pantallas/ventana-de-confirmacion.cliente.tsx";
const CASO_DE_ALTA =
  "Pedernal-docs 11-especificaciones/plataforma-catalogo-de-errores-y-consultas.md §1.4, `altaDeEmpresa`, y h5-plataforma.md §B.5 (aceptado por DEC-PAN-127)";
const CASO_DE_ASIGNAR =
  "Pedernal-docs 11-especificaciones/plataforma-catalogo-de-errores-y-consultas.md §1.2, `asignarPlan` (aceptado por DEC-PAN-127)";
const CASO_DE_CONFIRMAR =
  "Pedernal-docs 11-especificaciones/plataforma-catalogo-de-errores-y-consultas.md §1.2, `confirmarVersionDeMarca` (aceptado por DEC-PAN-127)";
const FICHA_DE_ALTA = "src/plataforma/dominio/alta.ts";
const FICHA_DE_ENTRADA = "src/plataforma/dominio/formas-de-entrada.ts";
const FICHA_DE_PLAN = "src/capacidades/planes/version-de-plan.ts";

export const DATOS_DE_PLATAFORMA_ALTAS = {
  "razon-social-del-alta": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_ALTA,
    propositos: [{ para: "Razón social de la empresa que se da de alta.", fuente: CASO_DE_ALTA }],
    consumidores: [ALTA],
    ponerPor: ["empresas.alta"],
  },
  "cuit-del-alta": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_ALTA,
    propositos: [{ para: "CUIT de la empresa que se da de alta.", fuente: CASO_DE_ALTA }],
    consumidores: [ALTA],
    ponerPor: ["empresas.alta"],
  },
  "submarca-del-alta": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_ALTA,
    propositos: [{ para: "Submarca del cliente nuevo.", fuente: CASO_DE_ALTA }],
    consumidores: [ALTA],
    ponerPor: ["empresas.alta"],
  },
  "plan-del-alta": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_PLAN,
    propositos: [{ para: "Versión de plan del cliente nuevo (opcional).", fuente: CASO_DE_ALTA }],
    consumidores: [ALTA],
    ponerPor: ["empresas.alta"],
  },
  "correo-del-primer-gerente": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_ALTA,
    propositos: [
      { para: "Correo al que va la invitación del primer gerente.", fuente: CASO_DE_ALTA },
    ],
    consumidores: [ALTA],
    ponerPor: ["empresas.alta"],
  },
  "zona-horaria-del-alta": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_ALTA,
    propositos: [
      { para: "Zona horaria de la empresa (define el corte de día).", fuente: CASO_DE_ALTA },
    ],
    consumidores: [ALTA],
    ponerPor: ["empresas.alta"],
  },
  "plan-del-cambio": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_PLAN,
    propositos: [
      { para: "Versión publicada a la que cambia el cliente.", fuente: CASO_DE_ASIGNAR },
    ],
    consumidores: [CAMBIO],
    ponerPor: ["planes.asignar"],
  },
  "vigencia-del-cambio-de-plan": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_ENTRADA,
    propositos: [{ para: "Desde qué fecha rige el cambio de plan.", fuente: CASO_DE_ASIGNAR }],
    consumidores: [CAMBIO],
    ponerPor: ["planes.asignar"],
  },
  "motivo-del-cambio-de-plan": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_ENTRADA,
    propositos: [{ para: "Motivo obligatorio del cambio de plan.", fuente: CASO_DE_ASIGNAR }],
    consumidores: [CAMBIO],
    ponerPor: ["planes.asignar"],
  },
  "reemplazo-de-cambio-de-plan-programado": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_PLAN,
    propositos: [
      { para: "Confirmar que se reemplaza el cambio de plan programado.", fuente: CASO_DE_ASIGNAR },
    ],
    consumidores: [CASILLA_PROGRAMADA],
    ponerPor: ["planes.asignar"],
  },
  "vigencia-de-version-de-submarca": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_ENTRADA,
    propositos: [
      { para: "Desde qué fecha rige la versión de la submarca.", fuente: CASO_DE_CONFIRMAR },
    ],
    consumidores: [CONFIRMAR_SUBMARCA],
    ponerPor: ["marcas.confirmar_version"],
  },
  "motivo-de-version-de-submarca": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_ENTRADA,
    propositos: [
      {
        para: "Motivo obligatorio de confirmar la versión de la submarca.",
        fuente: CASO_DE_CONFIRMAR,
      },
    ],
    consumidores: [CONFIRMAR_SUBMARCA],
    ponerPor: ["marcas.confirmar_version"],
  },
  "reemplazo-de-version-de-submarca-programada": {
    ambito: "PLATAFORMA",
    ficha: FICHA_DE_ENTRADA,
    propositos: [
      {
        para: "Confirmar que se reemplaza la versión programada de la submarca.",
        fuente: CASO_DE_CONFIRMAR,
      },
    ],
    consumidores: [CONFIRMAR_SUBMARCA],
    ponerPor: ["marcas.confirmar_version"],
  },
} as const satisfies Readonly<Record<string, DatoDeConsola>>;
