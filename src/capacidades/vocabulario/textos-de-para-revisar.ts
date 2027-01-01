import { nombreDeAccionDeRol } from "./nombre-de-accion-de-rol";

/**
 * Los textos de «Para revisar». El nombre de la pantalla es el del dueño (A-94 p.15: «la misma lista "Para revisar"»); los rótulos de cada tipo que
 * no existían son descriptivos (DEC-AUD-019). «A cuenta corriente», «Con la cuenta ya mostrada» y las columnas reutilizan claves ya aprobadas.
 */
const USOS = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/para-revisar/textos-de-para-revisar.ts",
    nombre: "textosDeParaRevisar",
  },
] as const;
const DEL_DUENO = { decision: "DEC-AUD-008" } as const;
const DESCRIPTIVOS = { decision: "DEC-AUD-019" } as const;

export const TEXTOS_DE_PARA_REVISAR = {
  "para_revisar.titulo": { porDefecto: "Para revisar", usos: USOS, fuente: DEL_DUENO },
  "para_revisar.tipo.stock_negativo": {
    porDefecto: "Existencia en negativo",
    usos: USOS,
    fuente: DESCRIPTIVOS,
  },
  "para_revisar.tipo.lote_vencido": {
    porDefecto: "Mercadería vencida",
    usos: USOS,
    fuente: DESCRIPTIVOS,
  },
  "para_revisar.tipo.efectivo_negativo": {
    porDefecto: "Efectivo bajo cero",
    usos: USOS,
    fuente: DESCRIPTIVOS,
  },
  "para_revisar.tipo.sin_identificar": {
    porDefecto: "Sin identificar",
    usos: USOS,
    fuente: DESCRIPTIVOS,
  },
  "para_revisar.tipo.limite_superado": {
    porDefecto: "Límite de crédito superado",
    usos: USOS,
    fuente: DESCRIPTIVOS,
  },
  "para_revisar.tipo.medio_corregido": {
    porDefecto: "Cobro en efectivo cambiado a otro medio",
    usos: USOS,
    fuente: { decision: "DEC-AUD-016" },
  },
  "para_revisar.tipo.factura_sin_cargar": {
    porDefecto: "Factura a cuenta sin cargar",
    usos: USOS,
    fuente: { decision: "DEC-CCL-064" },
  },
  "para_revisar.motivo.sin_cuenta": {
    porDefecto: "Cliente sin cuenta: habilitarle la cuenta corriente",
    usos: USOS,
    largoMaximo: 160,
    fuente: { decision: "DEC-CCL-064" },
  },
  "para_revisar.motivo.suspendida": {
    porDefecto: "Cuenta suspendida: reactivarla",
    usos: USOS,
    largoMaximo: 160,
    fuente: { decision: "DEC-CCL-064" },
  },
  "para_revisar.motivo.sin_permiso": {
    porDefecto:
      "A quien la emitió le falta el permiso «Cargar una venta a la cuenta corriente de un cliente»: dárselo",
    usos: USOS,
    largoMaximo: 160,
    fuente: { decision: "DEC-CCL-064" },
  },
  "para_revisar.motivo.sin_acceso": {
    porDefecto:
      "Quien la emitió ya no tiene acceso: devolvérselo, o anularla con nota de crédito y emitirla de nuevo",
    usos: USOS,
    largoMaximo: 160,
    fuente: { decision: "DEC-CCL-064" },
  },
  "para_revisar.motivo.sin_sucursal": {
    porDefecto:
      "Quien la emitió ya no tiene esta sucursal: devolvérsela, o anularla con nota de crédito y emitirla de nuevo",
    usos: USOS,
    largoMaximo: 160,
    fuente: { decision: "DEC-CCL-064" },
  },
  "para_revisar.motivo.datos_invalidos": {
    porDefecto: "Sus datos no permiten cargarla: anularla con nota de crédito y emitirla de nuevo",
    usos: USOS,
    largoMaximo: 160,
    fuente: { decision: "DEC-CCL-064" },
  },
  "para_revisar.vacio": {
    porDefecto: "No hay nada para revisar.",
    usos: USOS,
    fuente: DESCRIPTIVOS,
  },
  "para_revisar.la_revisa_otra_persona": {
    porDefecto: "La revisa otra persona",
    usos: USOS,
    fuente: DESCRIPTIVOS,
  },
  "para_revisar.sin_revisar": {
    porDefecto: "Sin revisar: {cantidad}",
    marcadores: ["cantidad"],
    usos: USOS,
    fuente: DESCRIPTIVOS,
  },
  "para_revisar.sin_revisar_propias": {
    porDefecto: "Tuyas sin revisar: {cantidad}",
    marcadores: ["cantidad"],
    usos: USOS,
    fuente: DESCRIPTIVOS,
  },
  "para_revisar.sin_mas_cambios": {
    porDefecto: "Esta marca ya no se puede cambiar más. Avisale a quien administra el sistema.",
    largoMaximo: 120,
    usos: USOS,
    fuente: DESCRIPTIVOS,
  },
  "para_revisar.marcar": { porDefecto: "Marcar como revisado", usos: USOS, fuente: DESCRIPTIVOS },
  "para_revisar.desmarcar": { porDefecto: "Desmarcar", usos: USOS, fuente: DESCRIPTIVOS },
  "para_revisar.revisado_por": { porDefecto: "Revisado por", usos: USOS, fuente: DESCRIPTIVOS },
  "roles.accion.para_revisar.marcar": nombreDeAccionDeRol("Marcar como revisado", undefined, {
    decision: "DEC-AUD-020",
  }),
  "roles.accion.para_revisar.ver": nombreDeAccionDeRol("Ver lo que hay para revisar", undefined, {
    decision: "DEC-AUD-020",
  }),
} as const;
