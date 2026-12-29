/** Mercadería que entra ya vencida (DEC-STK-036): los textos literales que el dueño aprobó el 29/12/2026. En su archivo para que el de stock no pase de 400 líneas. */
const USO = { usos: ["DE_FICHA"], fuente: { decision: "DEC-STK-036" } } as const;

export const TEXTOS_DE_LOTE_VENCIDO = {
  "stock.lote_vencido.titulo": {
    porDefecto: "Este lote venció el {fecha}",
    marcadores: ["fecha"],
    ...USO,
  },
  "stock.lote_vencido.detalle": {
    porDefecto: "Va a entrar marcado «Vencido»: no se usa para vender ni producir",
    ...USO,
  },
  "stock.lote_vencido.corregir": { porDefecto: "Corregir la fecha", ...USO },
  "stock.lote_vencido.cargar": { porDefecto: "Cargar igual", ...USO },
} as const;
