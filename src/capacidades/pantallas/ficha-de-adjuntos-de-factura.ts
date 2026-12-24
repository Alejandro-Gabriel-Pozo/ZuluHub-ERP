/**
 * LA FICHA DE LA SECCIÓN «ADJUNTOS» del detalle de una factura (`/compras/facturas/[id]`): ver, descargar, subir y anular archivos (DEC-COM-192, 242 y 243). Ficha propia porque `ficha-de-facturas.ts` está en el tope de líneas.
 * Subir y anular es de quien puede cargar la factura (el Empleado incluido); ver y descargar, de quien la ve. Anular no borra. Lo que no puede la persona nace ausente; el servidor decide igual.
 */
const FUENTE = {
  decidio:
    "El orquestador por delegación del dueño (fila 173), 24/12/2026, sobre el inventario de Pagos",
  donde:
    "Pedernal-docs, decisiones-del-dueno-2026-11.md, fila 173 (la delegación); DEC-COM-244; permisos DEC-COM-192 y 242, tamaño DEC-COM-193, anulados DEC-COM-243",
};
const texto = (uso: string) => ({ usos: [`adjuntos de la factura: ${uso}`], fuente: FUENTE });

const TEXTOS = {
  "compras.adjuntos.titulo": texto("título de la sección"),
  "compras.adjuntos.vacio": texto("sin ningún archivo"),
  "compras.adjuntos.archivo": texto("etiqueta del selector"),
  "compras.adjuntos.subir": texto("botón de subir"),
  "compras.adjuntos.subiendo": texto("botón mientras sube"),
  "compras.adjuntos.descargar": texto("botón de cada archivo"),
  "compras.adjuntos.anular": texto("botón y hoja de anular"),
  "compras.adjuntos.anulado": texto("estado de un archivo anulado"),
  "compras.adjuntos.motivo": texto("campo del motivo"),
  "compras.adjuntos.error_tipo": texto("tipo no admitido"),
  "compras.adjuntos.error_tamano": texto("archivo vacío o de más de 10 MB"),
  "compras.adjuntos.error_tope": texto("ya hay 10"),
  "compras.adjuntos.error_subida": texto("la subida falló"),
  "compras.adjuntos.error_almacen": texto("almacén sin configurar o caído"),
};

const ARCHIVOS = [
  "apps/web/app/s/app/(operacion)/compras/facturas/[id]/page.tsx",
  "apps/web/ui/plantillas/compras/adjuntos/AdjuntosDeLaFactura.cliente.tsx",
  "apps/web/ui/plantillas/compras/adjuntos/subir-adjunto.ts",
  "apps/web/ui/plantillas/compras/adjuntos/textos-de-adjuntos.ts",
  "apps/web/app/s/app/acciones-de-adjuntos-de-factura.ts",
  "apps/web/servidor/adjuntos-de-factura.ts",
  "src/composicion/adjuntos-de-factura-web.ts",
  "src/composicion/subida-de-adjunto-de-factura-web.ts",
  "src/composicion/entradas-de-adjuntos.ts",
] as const;

const BOTONES = [
  {
    id: "subir-adjunto",
    texto: "compras.adjuntos.subir",
    hace: { envia: "comprobantes_de_proveedor.registrar" },
    sinPermiso: "AUSENTE",
  },
  {
    id: "descargar-adjunto",
    texto: "compras.adjuntos.descargar",
    hace: { envia: "comprobantes_de_proveedor.ver" },
    sinPermiso: "AUSENTE",
  },
  {
    id: "anular-adjunto",
    texto: "compras.adjuntos.anular",
    hace: { envia: "comprobantes_de_proveedor.registrar" },
    sinPermiso: "AUSENTE",
  },
] as const;

export const FICHA_DE_ADJUNTOS_DE_FACTURA = {
  archivos: ARCHIVOS,
  rutas: ["/compras/facturas/[id]"],
  accesos: { "/compras/facturas/[id]": "comprobantes_de_proveedor.ver" },
  botones: BOTONES,
  estados: {
    VACIA: "compras.adjuntos.vacio",
    ANULADO: "compras.adjuntos.anulado",
    ERROR: "compras.adjuntos.error_subida",
  },
  textos: TEXTOS,
} as const;
