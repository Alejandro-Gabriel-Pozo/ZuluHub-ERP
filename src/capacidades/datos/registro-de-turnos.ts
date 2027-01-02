import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/** Los datos de las pantallas de Turnos; los suma `registro.ts`. Los largos viven en las primitivas. */

const VENTANAS_DE_PROFESIONALES =
  "apps/web/ui/plantillas/turnos/VentanasDeProfesionales.cliente.tsx";

const DE_TURNOS = (para: string): Proposito => ({
  para,
  fuente:
    "arquitectura/decisiones/autorizaciones-del-dueno.md (A-126, punto 2: el profesional de Turnos); arquitectura/decisiones/registro/DEC-RES-215.json y DEC-RES-234.json; quién: Gerente y Administrador (o el rol al que se delegue)",
});

const DEL_PROFESIONAL = (ficha: string, para: string): DefinicionDeDato => ({
  ficha,
  propositos: [DE_TURNOS(para)],
  consumidores: [VENTANAS_DE_PROFESIONALES],
  ponerPor: ["turnos.configurar"],
  requiere: { modulo: "turnos", estadoDeEmpresa: ["ACTIVE"] },
});

export const DATOS_DE_TURNOS = {
  "nombre-de-profesional": DEL_PROFESIONAL(
    "src/primitivas/texto/nombre-de-profesional.ts",
    "Nombre del profesional que se ve en la agenda; único en la sucursal.",
  ),
  "usuario-de-profesional": DEL_PROFESIONAL(
    "src/modulos/reservas/casos-de-uso/profesionales.ts",
    "Qué usuario de la empresa es ese profesional: decide cuál es su propia agenda.",
  ),
  "baja-de-profesional": DEL_PROFESIONAL(
    "src/modulos/reservas/casos-de-uso/profesionales.ts",
    "Desde qué día deja de recibir turnos; no cancela los ya dados.",
  ),
} as const;
