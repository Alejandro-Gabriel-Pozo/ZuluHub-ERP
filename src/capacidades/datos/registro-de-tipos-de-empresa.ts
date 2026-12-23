import type { Proposito } from "./tipos-de-datos";

/** Los datos del nombre de los tipos de habitación (de sucursal y de la empresa) y de su asignación; `registro-de-reservas.ts` los suma a los suyos. */
const VENTANAS_DE_TIPOS = "apps/web/ui/plantillas/reservas/VentanasDeTipos.cliente.tsx";
const DOMINIO = "src/modulos/reservas/dominio/habitaciones.ts";
const REQUIERE_RESERVAS = { modulo: "reservas", estadoDeEmpresa: ["ACTIVE"] } as const;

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

export const DATOS_DE_TIPOS_DE_EMPRESA = {
  "nombre-de-tipo-de-habitacion": {
    ficha: "src/primitivas/texto/nombre-de-tipo-de-habitacion.ts",
    propositos: [
      DE_RESERVAS("Nombre del tipo de habitación al crearlo y editarlo: único por sucursal."),
      DE_TIPOS_DE_EMPRESA(
        "Nombre de un tipo de la empresa: único entre los activos de la empresa.",
      ),
    ],
    consumidores: [VENTANAS_DE_TIPOS],
    ponerPor: [
      "tipos_de_habitacion.crear",
      "tipos_de_habitacion.editar",
      "tipos_de_empresa.editar",
    ],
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
} as const;
