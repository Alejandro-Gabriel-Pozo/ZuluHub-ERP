import { TEXTOS_DE_LOTE_VENCIDO } from "./textos-de-lote-vencido";

/** Carga a mano de stock: fecha pasada (DEC-STK-042) y entrada parecida (DEC-STK-036). En su archivo para que el de stock no pase de 400 líneas. */
const FECHA = { usos: ["DE_FICHA"], fuente: { decision: "DEC-STK-042" } } as const;
const PARECIDA = { usos: ["DE_FICHA"], fuente: { decision: "DEC-STK-036" } } as const;
/** Redacción aceptada por el orquestador. */
const DE_PADRE = { usos: ["DE_FICHA"], fuente: { decision: "DEC-STK-045" } } as const;

export const TEXTOS_DE_CARGA_A_MANO = {
  ...TEXTOS_DE_LOTE_VENCIDO,
  "stock.formulario.fecha": { porDefecto: "Fecha", ...DE_PADRE },
  "stock.carga_a_mano.fecha_pasada": { porDefecto: "Cargado con fecha pasada", ...FECHA },
  "stock.carga_a_mano.conteo_posterior": {
    porDefecto: "Hay un conteo del {fecha}. Puede que esto ya esté contado.",
    marcadores: ["fecha"],
    ...FECHA,
  },
  "stock.carga_a_mano.parecida": {
    porDefecto: "Ya hay una entrada parecida: {cantidadDeStock} el {fecha}.",
    marcadores: ["cantidadDeStock", "fecha"],
    ...DE_PADRE,
  },
  "stock.carga_a_mano.suman_solos": {
    porDefecto: "Recibir la compra y anular el ticket ya suman solos.",
    ...PARECIDA,
  },
  "stock.lotes.quedara_vencido": {
    porDefecto: "Va a quedar marcado «Vencido»: no se usa para vender ni producir",
    usos: ["DE_FICHA"],
    fuente: { decision: "DEC-STK-046" },
  },
  "stock.error.fecha_fuera_de_rango": {
    porDefecto: "La fecha tiene que estar entre el {desde} y el {hasta}, que es el día en curso.",
    marcadores: ["desde", "hasta"],
    ...DE_PADRE,
  },
  "stock.carga_a_mano.registrar_igual": { porDefecto: "Registrar igual", ...DE_PADRE },
} as const;
