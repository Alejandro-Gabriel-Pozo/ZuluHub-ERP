import type { FuenteDeTexto, UsoDeTexto } from "./uso-y-fuente-de-texto";

/**
 * Los textos de la pantalla «Cobrar deuda» (prefijo `cuenta_corriente.cobrar_deuda.`), aprobados por el dueño el 25/12/2026 (`DEC-CCL-032`). Lo demás reutiliza claves que ya existían (cliente, caja,
 * medio, importe, movimiento, vuelto, «Sin resultados», «Cobro registrado», «Cobrar {importe}», cancelar, Salón, Mostrador y factura).
 */
const FUENTE: FuenteDeTexto = { decision: "DEC-CCL-032" };
const DEL_AVISO: FuenteDeTexto = { decision: "DEC-CCL-034" };
const DE_LA_NOCHE: FuenteDeTexto = { decision: "DEC-CCL-035" };
const DE_QUIEN_APLICA: FuenteDeTexto = { decision: "DEC-CCL-053" };
const DE: UsoDeTexto = {
  como: "FUNCION",
  archivo: "apps/web/ui/plantillas/cuenta-corriente/textos-de-cobrar-deuda.ts",
  nombre: "textosDeCobrarDeuda",
};
const delDueno = (porDefecto: string) =>
  ({ porDefecto, usos: [DE] as const, fuente: FUENTE }) as const;

export const TEXTOS_DE_COBRAR_DEUDA = {
  "cuenta_corriente.cobrar_deuda.titulo": delDueno("Cobrar deuda"),
  "cuenta_corriente.cobrar_deuda.buscar": delDueno("Buscar cliente"),
  "cuenta_corriente.cobrar_deuda.total": delDueno("Total que debe"),
  "cuenta_corriente.cobrar_deuda.falta": delDueno("Falta pagar"),
  "cuenta_corriente.cobrar_deuda.que_paga": delDueno("Qué está pagando"),
  "cuenta_corriente.cobrar_deuda.otra_sucursal": {
    porDefecto:
      "También tiene deuda en otra sucursal. Para cobrarla, pedíselo a alguien con acceso.",
    largoMaximo: 120,
    usos: [DE] as const,
    fuente: FUENTE,
  },
  "cuenta_corriente.cobrar_deuda.saldo_a_favor": {
    porDefecto: "Este cliente tiene saldo a favor. Consultalo con el gerente antes de cobrar.",
    largoMaximo: 120,
    usos: [DE] as const,
    fuente: FUENTE,
  },
  "cuenta_corriente.cobrar_deuda.saldo_a_favor_para_aplicar": {
    porDefecto: "Este cliente tiene saldo a favor.",
    largoMaximo: 120,
    usos: [DE] as const,
    fuente: DE_QUIEN_APLICA,
  },
  "cuenta_corriente.cobrar_deuda.tope": {
    porDefecto: "No podés cobrar más de lo que debe: {importe}.",
    marcadores: ["importe"],
    usos: [DE] as const,
    fuente: FUENTE,
  },
  // El aviso de cobro reciente: textos y botones aprobados por el dueño el 25/12/2026 (DEC-CCL-034).
  "cuenta_corriente.cobrar_deuda.ya_cobrado_recien": {
    porDefecto: "A {nombre} ya se le cobró {importe} recién. ¿Es otro pago?",
    marcadores: ["nombre", "importe"],
    largoMaximo: 120,
    usos: [DE] as const,
    fuente: DEL_AVISO,
  },
  "cuenta_corriente.cobrar_deuda.ya_cobrado_un_minuto": {
    porDefecto: "A {nombre} ya se le cobró {importe} hace 1 minuto. ¿Es otro pago?",
    marcadores: ["nombre", "importe"],
    largoMaximo: 120,
    usos: [DE] as const,
    fuente: DEL_AVISO,
  },
  "cuenta_corriente.cobrar_deuda.ya_cobrado_minutos": {
    porDefecto: "A {nombre} ya se le cobró {importe} hace {minutos} minutos. ¿Es otro pago?",
    marcadores: ["nombre", "importe", "minutos"],
    largoMaximo: 120,
    usos: [DE] as const,
    fuente: DEL_AVISO,
  },
  "cuenta_corriente.cobrar_deuda.si_cobrar": {
    porDefecto: "Sí, cobrar",
    usos: [DE] as const,
    fuente: DEL_AVISO,
  },
  "cuenta_corriente.cobrar_deuda.no_volver": {
    porDefecto: "No, volver",
    usos: [DE] as const,
    fuente: DEL_AVISO,
  },
  // Respuestas del dueño del 25/12 a la noche (DEC-CCL-035).
  "cuenta_corriente.cobrar_deuda.no_figura": {
    porDefecto:
      "Todavía no figura el cobro. Volvé a tocar “Cobrar”: si el anterior entró, no se cobra dos veces.",
    largoMaximo: 120,
    usos: [DE] as const,
    fuente: DE_LA_NOCHE,
  },
  "cuenta_corriente.cobrar_deuda.minimo_para_buscar": {
    porDefecto: "Escribí al menos 3 letras o números.",
    usos: [DE] as const,
    fuente: DE_LA_NOCHE,
  },
  "cuenta_corriente.cobrar_deuda.que_se_pago": {
    porDefecto: "Qué se pagó",
    usos: [DE] as const,
    fuente: DE_LA_NOCHE,
  },
} as const;
