import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/** El conteo ciego de la caja (DEC-AUD-015, DEC-AUD-017). «Confirmar conteo» y «Volver a contar» los aprobó el dueño (DEC-CAJ-152); los demás están pendientes de su OK (DEC-CAJ-186). */
const DONDE = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/caja/FormularioDeCierre.cliente.tsx",
    nombre: "FormularioDeCierre",
  },
] as const;
const DE_UN_RECHAZO = [
  { como: "FUNCION", archivo: "src/composicion/errores-de-caja.ts", nombre: "traducirErrorDeCaja" },
] as const;
const APROBADO = { decision: "DEC-CAJ-152" } as const;
const PENDIENTE = { decision: "DEC-CAJ-186" } as const;

/** El permiso de encender el arqueo ciego, en «Roles» (DEC-CAJ-187). */
export const TEXTOS_DE_ACCIONES_DEL_CONTEO_CIEGO = {
  "roles.accion.caja.configurar": nombreDeAccionDeRol("Configurar la caja", undefined, {
    decision: "DEC-CAJ-187",
  }),
} as const;

export const TEXTOS_DEL_CONTEO_CIEGO = {
  "caja.conteo.declarar": { porDefecto: "Confirmar conteo", usos: DONDE, fuente: APROBADO },
  "caja.conteo.volver_a_contar": { porDefecto: "Volver a contar", usos: DONDE, fuente: APROBADO },
  "caja.conteo.falta": {
    porDefecto: "Falta contar: {medio}",
    marcadores: ["medio"],
    usos: DONDE,
    fuente: PENDIENTE,
  },
  "caja.error.sin_conteo_declarado": {
    porDefecto: "Tocá «Confirmar conteo» antes de cerrar la caja.",
    usos: DE_UN_RECHAZO,
    fuente: PENDIENTE,
  },
  "caja.error.conteo_cambio": {
    porDefecto:
      "Los datos cambiaron mientras los mirabas. Actualizá la pantalla e intentá de nuevo.",
    largoMaximo: 120,
    usos: DE_UN_RECHAZO,
    fuente: PENDIENTE,
  },
  "caja.error.efectivo_negativo_a_ciegas": {
    porDefecto: "La caja va a quedar en negativo en efectivo",
    usos: DE_UN_RECHAZO,
    fuente: PENDIENTE,
  },
} as const;
