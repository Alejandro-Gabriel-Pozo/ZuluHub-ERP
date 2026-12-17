import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * El dato de «Excepciones» de stock (DEC-STK-025) del registro de datos (ver `registro.ts`), en su propio archivo (una línea en el registro por módulo): el día que se mira. Lo pone quien puede mirar stock
 * (`stock.ver`); no viaja a ningún otro lado ni se guarda: filtra la lectura del reporte diario.
 */

const FORMULARIO_DE_EXCEPCIONES =
  "apps/web/ui/plantillas/stock/excepciones/FormularioDeExcepciones.cliente.tsx";

const DE_EXCEPCIONES = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (respuesta del dueño del 17/12/2026, relevada por Padre: reporte diario de excepciones de stock, día de Argentina; DEC-STK-025); «Fecha» es una clave genérica ya aprobada; quién: stock.ver",
});

export const DATOS_DE_STOCK_EXCEPCIONES = {
  "fecha-de-excepciones-de-stock": {
    ficha: "src/primitivas/tiempo/fecha-civil.ts",
    propositos: [
      DE_EXCEPCIONES(
        "El día (fecha de negocio, Argentina) cuyas excepciones de existencia negativa muestra el reporte; sin ella, hoy.",
      ),
    ],
    consumidores: [FORMULARIO_DE_EXCEPCIONES],
    ponerPor: ["stock.ver"],
    requiere: { modulo: "stock", estadoDeEmpresa: ["ACTIVE"] },
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
