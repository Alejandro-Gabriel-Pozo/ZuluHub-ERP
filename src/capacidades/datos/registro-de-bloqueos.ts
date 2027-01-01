import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/** Los datos de «Bloquear habitación», aparte de `registro-de-reservas.ts` por el largo del archivo; los suma `registro.ts`. */

const VENTANAS_DE_BLOQUEOS = "apps/web/ui/plantillas/reservas/VentanasDeBloqueos.cliente.tsx";
const DOMINIO_DE_BLOQUEOS = "src/modulos/reservas/dominio/bloqueos.ts";
const REQUIERE_RESERVAS = { modulo: "reservas", estadoDeEmpresa: ["ACTIVE"] } as const;

const DE_BLOQUEOS = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs/11-especificaciones/decisiones-del-dueno-2026-12.md (decisión del dueño del 12/12/2026 sobre los bloqueos de habitación, DEC-RES-032) y la maqueta «Reservas del hotel v6»; quién: Gerente, Administrador y Operador (o el rol al que el gerente delegue)",
});
const PONER_BLOQUEOS = ["bloqueos.crear"] as const;

const DE_HORAS = (para: string): Proposito => ({
  para,
  fuente:
    "arquitectura/decisiones/autorizaciones-del-dueno.md, acta A-125 (dueño, 31/12/2026, DEC-RES-175): bloqueos con hora o sin fin; quién: quien puede bloquear",
});

export const DATOS_DE_BLOQUEOS = {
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
  "hora-desde-del-bloqueo": {
    ficha: DOMINIO_DE_BLOQUEOS,
    propositos: [DE_HORAS("La hora en que empieza el bloqueo (de Argentina); opcional.")],
    consumidores: [VENTANAS_DE_BLOQUEOS],
    ponerPor: PONER_BLOQUEOS,
    requiere: REQUIERE_RESERVAS,
  },
  "hora-hasta-del-bloqueo": {
    ficha: DOMINIO_DE_BLOQUEOS,
    propositos: [
      DE_HORAS("La hora en que termina el bloqueo (de Argentina): va con la de inicio, o ninguna."),
    ],
    consumidores: [VENTANAS_DE_BLOQUEOS],
    ponerPor: PONER_BLOQUEOS,
    requiere: REQUIERE_RESERVAS,
  },
  "bloqueo-sin-fecha-de-fin": {
    ficha: DOMINIO_DE_BLOQUEOS,
    propositos: [DE_HORAS("Si el bloqueo dura hasta que alguien lo levante.")],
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
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
