const USO = [{ como: "DATO", dato: "concepto-de-factura" }] as const;
const FUENTE = { decision: "DEC-FIS-161" } as const;
const texto = <T extends string>(porDefecto: T) =>
  ({ porDefecto, largoMaximo: 120, usos: USO, fuente: FUENTE }) as const;

/** La factura a mano con concepto y fechas de servicio (A-111 C17). Textos SUPUESTO (DEC-FIS-161). Aparte por el tope de líneas. */
export const TEXTOS_DE_CONCEPTO_A_MANO = {
  "fiscal.concepto.rotulo": texto("Concepto"),
  "fiscal.concepto.productos": texto("Productos"),
  "fiscal.concepto.servicios": texto("Servicios"),
  "fiscal.concepto.productos_y_servicios": texto("Productos y servicios"),
  "fiscal.concepto.periodo": texto("Período facturado"),
  "fiscal.concepto.desde": texto("Desde"),
  "fiscal.concepto.hasta": texto("Hasta"),
  "fiscal.concepto.vencimiento": texto("Vencimiento para el pago"),
  "fiscal.concepto.faltan_fechas": texto("Completá las fechas del período."),
  "fiscal.concepto.revisar_anio": texto(
    "Revisá el año de la fecha: tiene que estar entre 2000 y 2200.",
  ),
  "fiscal.concepto.desde_posterior": texto("«Desde» no puede ser posterior a «Hasta»."),
  "fiscal.concepto.vencimiento_anterior": texto(
    "El vencimiento de pago no puede ser anterior a hoy.",
  ),
} as const;
