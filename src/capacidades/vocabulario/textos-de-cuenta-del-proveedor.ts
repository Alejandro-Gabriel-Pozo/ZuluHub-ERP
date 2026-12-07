/**
 * Los textos de la cuenta del proveedor (prefijo `compras.cuenta.`; Compras CP-2c-1, dueño 04/12/2026): «Pagar a cuenta», «Registrar anticipo», sus retenciones y la lista de pagos de la ficha del proveedor. Los aprobó el dueño
 * el 04/12/2026 (DEC-COM-057): los 30 de CP-2 más «Pendiente» y «Pagos»; «IVA» reutiliza `compras.factura.iva`.
 * Todo lo demás de las pantallas reutiliza textos ya aprobados (`compras.pago.declarar`, fecha, medio, caja, motivo, importe, `compras.gasto.porcentaje`, `compras.gasto.sin_sucursal`, «Anular», «Cancelar», «Guardar», «Quitar»). Los
 * errores salen con el genérico de compras (`compras.error.sin_permiso`), sin textos por motivo. Su propio archivo para que `catalogo-compras.ts` no pase el tope de líneas.
 */

const ARCHIVO_DE_TEXTOS = "apps/web/ui/plantillas/compras/cuenta/textos-de-cuenta.ts";
const FUENTE = { decision: "DEC-COM-057" } as const;
const textos = [{ como: "FUNCION", archivo: ARCHIVO_DE_TEXTOS, nombre: "textosDeCuenta" }] as const;

export const TEXTOS_DE_CUENTA_DEL_PROVEEDOR = {
  "compras.cuenta.pagar_a_cuenta": { porDefecto: "Pagar a cuenta", usos: textos, fuente: FUENTE },
  "compras.cuenta.registrar_anticipo": {
    porDefecto: "Registrar anticipo",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.elegir_facturas": { porDefecto: "Elegir facturas", usos: textos, fuente: FUENTE },
  "compras.cuenta.la_mas_antigua_primero": {
    porDefecto: "La más antigua primero",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.importe_transferido": {
    porDefecto: "Importe transferido",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.se_cancela_de_la_deuda": {
    porDefecto: "Se cancela de la deuda",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.retenciones": { porDefecto: "Retenciones", usos: textos, fuente: FUENTE },
  "compras.cuenta.agregar_retencion": {
    porDefecto: "Agregar retención",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.tipo_de_retencion": {
    porDefecto: "Tipo de retención",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.referencia": { porDefecto: "Referencia", usos: textos, fuente: FUENTE },
  "compras.cuenta.saldo_a_favor": { porDefecto: "Saldo a favor", usos: textos, fuente: FUENTE },
  "compras.cuenta.retencion.ganancias": { porDefecto: "Ganancias", usos: textos, fuente: FUENTE },
  "compras.cuenta.retencion.ingresos_brutos": {
    porDefecto: "Ingresos Brutos",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.retencion.suss": { porDefecto: "SUSS", usos: textos, fuente: FUENTE },
  "compras.cuenta.retencion.otra": { porDefecto: "Otra", usos: textos, fuente: FUENTE },
  "compras.cuenta.numero_de_certificado": {
    porDefecto: "Número de certificado",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.fecha_del_certificado": {
    porDefecto: "Fecha del certificado",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.regimen": { porDefecto: "Régimen", usos: textos, fuente: FUENTE },
  "compras.cuenta.base": { porDefecto: "Base", usos: textos, fuente: FUENTE },
  "compras.cuenta.alicuota": { porDefecto: "Alícuota", usos: textos, fuente: FUENTE },
  "compras.cuenta.faltan_datos_del_certificado": {
    porDefecto: "Faltan datos del certificado",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.aviso_retencion_declarada": {
    porDefecto: "Hay retenciones registradas: dejarlas sin efecto ante ARCA es manual",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.pendiente": { porDefecto: "Pendiente", usos: textos, fuente: FUENTE },
  "compras.cuenta.pagos": { porDefecto: "Pagos", usos: textos, fuente: FUENTE },
  // Los 7 que faltaban de los 32 aprobados (DEC-COM-057): llegan con CP-2c-2 (aplicar y deshacer un anticipo, completar datos y el listado de retenciones incompletas).
  "compras.cuenta.aplicar_anticipo": {
    porDefecto: "Aplicar anticipo",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.deshacer_aplicacion": {
    porDefecto: "Deshacer aplicación",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.anticipos_sin_factura": {
    porDefecto: "Anticipos sin factura aplicada",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.retenciones_incompletas": {
    porDefecto: "Retenciones con datos incompletos",
    usos: textos,
    fuente: FUENTE,
  },
  "compras.cuenta.incompletas": { porDefecto: "Incompletas", usos: textos, fuente: FUENTE },
  "compras.cuenta.falta": { porDefecto: "Falta", usos: textos, fuente: FUENTE },
  "compras.cuenta.completar_datos": {
    porDefecto: "Completar datos",
    usos: textos,
    fuente: FUENTE,
  },
} as const;
