import { campoDelReceptor } from "./errores-fiscales-del-receptor";

/**
 * El campo del formulario al que apunta cada error de dato que traduce `errores-fiscales.ts` (el nombre que usa el pedido, no uno interno): la
 * pantalla lo marca (dueño, 2026-11-06, Q21). Vive aparte para que `errores-fiscales.ts` quede bajo el tope de 400 líneas; solo cambió de archivo.
 * Chequeo: `errores-fiscales.test.ts`.
 */

/** El campo del formulario de cada dato obligatorio de los datos fiscales (el domicilio es un bloque entero). */
const CAMPO_DE_OBLIGATORIO: Readonly<Record<string, string>> = {
  razonSocial: "razonSocial",
  condicionIva: "condicionIva",
  domicilioFiscalId: "domicilio",
  inicioActividades: "inicioActividades",
  ingresosBrutos: "ingresosBrutos",
};

/** Una posición base cero se muestra base uno (`renglon1`): el campo es un nombre de formulario, nunca texto libre. */
const campoDeRenglon = (posicion: unknown, campo: string): string | undefined =>
  typeof posicion === "number" && Number.isInteger(posicion) && posicion >= 0
    ? `renglon${posicion + 1}.${campo}`
    : undefined;

export function campoDeError(error: Readonly<Record<string, unknown>>): string | undefined {
  switch (error["codigo"]) {
    case "RENGLON_INVALIDO":
      return typeof error["campo"] === "string"
        ? campoDeRenglon(error["posicion"], error["campo"])
        : undefined;
    case "ALICUOTA_EN_LETRA_C":
    case "FALTA_ALICUOTA":
      return campoDeRenglon(error["posicion"], "alicuota");
    case "MOTIVO_INVALIDO":
      return "motivo";
    case "CONDICION_DE_VENTA_INVALIDA":
      return "condicionDeVenta";
    case "DATOS_FISCALES_INCOMPLETOS": {
      const primero: unknown = Array.isArray(error["faltantes"])
        ? error["faltantes"][0]
        : undefined;
      return typeof primero === "string" ? (CAMPO_DE_OBLIGATORIO[primero] ?? undefined) : undefined;
    }
    default:
      return campoDelReceptor(error);
  }
}
