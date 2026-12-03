import type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * Los datos de «Rubros de gasto» (Compras GS-1) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo, sin pisar a los demás): el nombre de un rubro nuevo. Lo pone
 * quien administra los rubros (`rubros_de_gasto.administrar`, gerente y administrador). La regla del nombre vive UNA vez, en su primitiva; la pantalla no copia ninguna: manda lo escrito y el servidor decide.
 * El código contable del rubro (texto libre opcional) todavía no tiene campo: no hay texto aprobado para rotularlo, así que no se registra un dato que ninguna pantalla pide.
 */

const FORMULARIO_DE_NUEVO_RUBRO =
  "apps/web/ui/plantillas/compras/rubros/FormularioDeNuevoRubro.cliente.tsx";

export const DATOS_DE_COMPRAS_RUBROS = {
  "nombre-del-rubro-de-gasto": {
    ficha: "src/primitivas/texto/nombre-de-rubro-de-gasto.ts",
    propositos: [
      {
        para: "Nombre de un rubro de gasto nuevo («Electricidad», «Alquiler»): único por empresa sin distinguir mayúsculas; sirve para imputar los gastos y servicios de la empresa.",
        fuente:
          "Pedernal-docs, `11-especificaciones/compras-gastos-y-servicios-diseno-2026-12-03.md` §3 y §6 (decisiones del dueño del 03/12/2026, relayadas por el orquestador); quién: gerente y administrador (`rubros_de_gasto.administrar`, DEC-COM-025); aceptada por delegación de pantallas (fila 174)",
      },
    ],
    consumidores: [FORMULARIO_DE_NUEVO_RUBRO],
    ponerPor: ["rubros_de_gasto.administrar"],
    requiere: { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] },
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
