/**
 * Los textos de los motivos que la persona puede corregir en compras (prefijo `compras.error.`; DEC-PAN-122): cada uno dice qué falta o qué hacer en lugar de «Esta acción no está permitida».
 * La tabla de textos la aprobó el dueño el 05/12/2026. Cómo se llega de un error del módulo a uno de estos lo decide `src/composicion/errores-de-compras.ts`. Su propio archivo para que
 * `catalogo-compras.ts` no pase el tope de líneas.
 */
export const TEXTOS_DE_MOTIVOS_CORREGIBLES_DE_COMPRAS = {
  "compras.error.factura_no_corresponde_al_nivel": {
    porDefecto: "Para cargar facturas, activá «Con factura» en el nivel de compras.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.cuit_requerido": {
    porDefecto: "Falta el CUIT del proveedor para cargar su primera factura.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.cuit_invalido": {
    porDefecto: "El CUIT no es válido.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.alicuota_requerida": {
    porDefecto: "Elegí la alícuota de IVA de cada línea.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.factura_requerida": {
    porDefecto: "Falta cargar los datos de la factura.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.lineas_requeridas": {
    porDefecto: "Agregá al menos una línea.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.linea_sin_precio": {
    porDefecto: "Falta el precio de una línea.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.fecha_invalida": {
    porDefecto: "La fecha no es válida.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.libro_de_toda_la_empresa": {
    porDefecto:
      "El Libro IVA es de toda la empresa. Pedíselo a alguien con acceso a todas las sucursales.",
    largoMaximo: 120,
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-151" },
  },
  "compras.error.medios_no_suman": {
    porDefecto: "Los medios de pago tienen que sumar el total.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.nada_para_pagar": {
    porDefecto: "Esta factura no tiene saldo para pagar.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.deposito_a_elegir": {
    porDefecto: "Elegí el depósito donde entra la mercadería.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.nivel_sin_orden_y_recepcion": {
    porDefecto: "Para usar órdenes y recepciones, activá ese nivel en el nivel de compras.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.caja_cerrada": {
    porDefecto: "Hay que abrir la caja para pagar en efectivo.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.caja_en_cierre": {
    porDefecto: "La caja está en cierre. Cancelá el cierre o pagá por otro medio.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.anular_compra_pagada": {
    porDefecto: "Primero anulá el pago de esta compra. Después podés anular la compra.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/correccion-de-compra-web.ts",
        nombre: "anularLaCompra",
      },
    ],
    fuente: { decision: "DEC-COM-286" },
  },
  "compras.error.anular_con_caja_cerrada": {
    porDefecto: "La caja ya cerró. Corregilo con un ajuste en el día de hoy, con motivo.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-COM-216" },
  },
  "compras.error.caja_no_disponible": {
    porDefecto: "Esa caja no se puede usar para este pago. Elegí otra.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-PAN-122" },
  },
  "compras.error.devolucion_con_nota": {
    porDefecto: "Primero anulá la nota de crédito que la cubre.",
    usos: [
      {
        como: "FUNCION",
        archivo: "src/composicion/errores-de-compras.ts",
        nombre: "traducirErrorDeCompras",
      },
    ],
    fuente: { decision: "DEC-COM-301" },
  },
  "compras.devolucion_proveedor.ver_la_nota": {
    porDefecto: "Ver la nota",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/devoluciones/textos-de-devoluciones.ts",
        nombre: "textosDeDevoluciones",
      },
    ],
    fuente: { decision: "DEC-COM-301" },
  },
  "compras.notas.ver_el_pago": {
    porDefecto: "Ver el pago",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/notas/textos-de-notas.ts",
        nombre: "textosDeNotas",
      },
    ],
    fuente: { decision: "DEC-COM-301" },
  },
  "compras.pagos.devolver_elegir_caja": {
    porDefecto:
      "La caja de ese pago ya cerró. Elegí en qué caja abierta entran los {importe} en efectivo.",
    marcadores: ["importe"],
    largoMaximo: 160,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/textos-de-compras.ts",
        nombre: "textosDeCompras",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/cuenta/textos-de-cuenta.ts",
        nombre: "textosDeCuenta",
      },
    ],
    fuente: { decision: "DEC-COM-300" },
  },
  "compras.pagos.devolver_sin_cajas": {
    porDefecto:
      "La caja de ese pago ya cerró. Abrí una caja en {sucursal}, o pedíselo a quien pueda, y volvé a anular.",
    marcadores: ["sucursal"],
    largoMaximo: 200,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/textos-de-compras.ts",
        nombre: "textosDeCompras",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/cuenta/textos-de-cuenta.ts",
        nombre: "textosDeCuenta",
      },
    ],
    fuente: { decision: "DEC-COM-300" },
  },
  "compras.pagos.devolver_otra_caja": {
    porDefecto:
      "La caja que elegiste ya no está abierta. Elegí otra para los {importe} en efectivo.",
    marcadores: ["importe"],
    largoMaximo: 160,
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/textos-de-compras.ts",
        nombre: "textosDeCompras",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/cuenta/textos-de-cuenta.ts",
        nombre: "textosDeCuenta",
      },
    ],
    fuente: { decision: "DEC-COM-300" },
  },
  "compras.pagos.caja_donde_entra": {
    porDefecto: "Caja donde entra la plata",
    usos: [
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/textos-de-compras.ts",
        nombre: "textosDeCompras",
      },
      {
        como: "FUNCION",
        archivo: "apps/web/ui/plantillas/compras/cuenta/textos-de-cuenta.ts",
        nombre: "textosDeCuenta",
      },
    ],
    fuente: { decision: "DEC-COM-300" },
  },
} as const;
