/** La caja quedaría bajo cero: avisa y deja seguir (textos aprobados por el dueño el 29/12/2026, DEC-CAJ-163; se usan exactos). */
const DONDE = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/caja/efectivo-negativo.tsx",
    nombre: "useAvisoDeEfectivoNegativo",
  },
] as const;
const FUENTE = { decision: "DEC-CAJ-163" } as const;

export const TEXTOS_DEL_EFECTIVO_NEGATIVO = {
  "caja.error.efectivo_negativo_avisa": {
    porDefecto: "La caja va a quedar en {saldo} en efectivo",
    marcadores: ["saldo"],
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-caja.ts",
        nombre: "traducirErrorDeCaja",
      },
    ],
    fuente: FUENTE,
  },
  "caja.aviso.revisa_el_importe": {
    porDefecto: "Revisá el importe antes de seguir",
    usos: DONDE,
    fuente: FUENTE,
  },
  "caja.accion.corregir": { porDefecto: "Corregir", usos: DONDE, fuente: FUENTE },
  "caja.accion.registrar_igual": { porDefecto: "Registrar igual", usos: DONDE, fuente: FUENTE },
} as const;
