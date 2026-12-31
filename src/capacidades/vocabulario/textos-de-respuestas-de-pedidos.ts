/**
 * Los textos de «Respuestas a los pedidos de pago» (prefijo `compras.pedidos_de_pago.`): el título (también la fila del menú) y las dos marcas de autenticidad. «Pedido», «Sin asignar» y «Sin resultados» ya existían y se reutilizan.
 * «Dudosa» y «Desconocida» son las palabras del dueño (DEC-COM-206: se marca como dudosa; sin dato es desconocida). El título lo aceptó el orquestador por la delegación de textos (DEC-COM-213, pendiente del OK del dueño).
 */
const USO = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-respuestas.ts",
    nombre: "textosDeRespuestas",
  },
] as const;
const DEL_DUENO = { decision: "DEC-COM-206" } as const;

const DE_LA_PANTALLA_DE_PEDIDOS = { decision: "DEC-COM-223" } as const;
const USO_DE_PEDIDOS = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-pedidos.ts",
    nombre: "textosDePedidos",
  },
] as const;
const DUENO_CERRADO = { decision: "DEC-COM-264" } as const;
const USO_AL_PEDIR = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-pedir-pago.ts",
    nombre: "textosDePedirPago",
  },
] as const;

/** Por qué no salió el correo, en el detalle del pedido: el dueño pidió avisarlo; las palabras las aceptó el orquestador por delegación. */
const DEL_MOTIVO = { decision: "DEC-COM-237" } as const;

/** Cuánto se pagó de un pedido: son las palabras del dueño (respuestas del 25/12/2026, transmitidas por el orquestador). */
const DEL_PAGO = { decision: "DEC-COM-270" } as const;
/** Cuando los archivos de un pedido pasan lo que admite un correo: las palabras del dueño (25/12/2026), transmitidas por el orquestador. */
const DE_LOS_ARCHIVOS = { decision: "DEC-COM-271" } as const;
const USO_AL_PEDIR_PAGO = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-pedir-pago.ts",
    nombre: "textosDePedirPago",
  },
] as const;

/** Los archivos que llegan por correo (0280): las dos frases que aprobó el dueño (25/12/2026) y los motivos, pendientes. */
const DEL_DUENO_ADJUNTOS = { decision: "DEC-COM-248" } as const;
const DE_LOS_MOTIVOS = { decision: "DEC-COM-249" } as const;

export const TEXTOS_DE_RESPUESTAS_DE_PEDIDOS = {
  "compras.pedidos_de_pago.adjunto_no_guardado": {
    porDefecto: "No se pudo guardar",
    usos: USO,
    fuente: DEL_DUENO_ADJUNTOS,
  },
  "compras.pedidos_de_pago.adjunto_macros": {
    porDefecto:
      "Este archivo tiene macros y no se puede recibir. Pedilo en PDF o en Word sin macros.",
    largoMaximo: 120,
    usos: USO,
    fuente: DEL_DUENO_ADJUNTOS,
  },
  "compras.pedidos_de_pago.adjunto_formato": {
    porDefecto: "no es PDF, JPG, PNG ni Word (.docx)",
    usos: USO,
    fuente: DE_LOS_MOTIVOS,
  },
  "compras.pedidos_de_pago.adjunto_tamano": {
    porDefecto: "pesa más de 10 MB",
    usos: USO,
    fuente: DE_LOS_MOTIVOS,
  },
  "compras.pedidos_de_pago.adjunto_danado": {
    porDefecto: "está dañado",
    usos: USO,
    fuente: DE_LOS_MOTIVOS,
  },
  "compras.pedidos_de_pago.adjunto_cupo": {
    porDefecto: "vinieron demasiados archivos",
    usos: USO,
    fuente: DE_LOS_MOTIVOS,
  },
  "compras.pedidos_de_pago.respuestas_titulo": {
    porDefecto: "Respuestas a los pedidos de pago",
    usos: USO,
    fuente: { decision: "DEC-COM-213" },
  },
  "compras.pedidos_de_pago.factura_ya_pedida": {
    porDefecto:
      "La {comprobante} ya se pidió en el pedido {pedido}, que está cerrado. Si la pedís de nuevo, revisá que no se haya pagado.",
    marcadores: ["comprobante", "pedido"],
    largoMaximo: 160,
    usos: USO_AL_PEDIR,
    fuente: DUENO_CERRADO,
  },
  "compras.pedidos_de_pago.sin_enviar": {
    porDefecto: "Sin enviar",
    usos: USO_DE_PEDIDOS,
    fuente: DE_LA_PANTALLA_DE_PEDIDOS,
  },
  // DEC-COM-276 (dueño, 29/12/2026): la marca de un pedido que se mandó por fuera del sistema, con sus palabras.
  "compras.pedidos_de_pago.por_otro_medio": {
    porDefecto: "Enviado por otro medio",
    usos: USO_DE_PEDIDOS,
    fuente: { decision: "DEC-COM-276" },
  },
  "compras.pedidos_de_pago.falta_destinatario": {
    porDefecto: "Falta el destinatario",
    usos: USO_DE_PEDIDOS,
    fuente: { decision: "DEC-COM-293" },
  },
  "compras.pedidos_de_pago.marcar_por_otro_medio": {
    porDefecto: "Marcar enviado por otro medio",
    usos: USO_DE_PEDIDOS,
    fuente: { decision: "DEC-COM-293" },
  },
  "compras.pedidos_de_pago.actualizar_el_importe": {
    porDefecto: "Actualizar el importe",
    usos: USO_DE_PEDIDOS,
    fuente: { decision: "DEC-COM-295" },
  },
  "compras.pedidos_de_pago.no_va_por_correo": {
    porDefecto: "No se envía por correo.",
    usos: USO_DE_PEDIDOS,
    fuente: { decision: "DEC-COM-294" },
  },
  "compras.pedidos_de_pago.no_se_pudo_enviar": {
    porDefecto: "No se pudo enviar",
    usos: USO_DE_PEDIDOS,
    fuente: DE_LA_PANTALLA_DE_PEDIDOS,
  },
  "compras.pedidos_de_pago.causa_pedido_anulado": {
    porDefecto: "El pedido se anuló antes de enviarlo",
    usos: USO_DE_PEDIDOS,
    fuente: DEL_MOTIVO,
  },
  "compras.pedidos_de_pago.causa_proveedor_de_correo": {
    porDefecto: "El servicio de correo no lo pudo enviar",
    usos: USO_DE_PEDIDOS,
    fuente: DEL_MOTIVO,
  },
  "compras.pedidos_de_pago.causa_se_reintenta": {
    porDefecto: "Falló el envío; se vuelve a intentar",
    usos: USO_DE_PEDIDOS,
    fuente: DEL_MOTIVO,
  },
  "compras.pedidos_de_pago.causa_archivos": {
    porDefecto: "No se pudieron leer los archivos adjuntos",
    usos: USO_DE_PEDIDOS,
    fuente: DEL_MOTIVO,
  },
  "compras.pedidos_de_pago.causa_factura_anulada": {
    porDefecto: "Se anuló una factura del pedido",
    usos: USO_DE_PEDIDOS,
    fuente: DEL_MOTIVO,
  },
  "compras.pedidos_de_pago.causa_deuda_cambiada": {
    porDefecto: "Hubo un pago o cambió la deuda de una factura",
    usos: USO_DE_PEDIDOS,
    fuente: DEL_MOTIVO,
  },
  "compras.pedidos_de_pago.pagado_pendiente": {
    porDefecto: "Pagado {pagado} · Pendiente {pendiente}",
    marcadores: ["pagado", "pendiente"],
    usos: USO_DE_PEDIDOS,
    fuente: DEL_PAGO,
  },
  "compras.pedidos_de_pago.pagadas": {
    porDefecto: "{n} de {total} pagadas",
    marcadores: ["n", "total"],
    usos: USO_DE_PEDIDOS,
    fuente: DEL_PAGO,
  },
  "compras.pedidos_de_pago.archivos_exceden": {
    porDefecto:
      "Los archivos de {proveedor} pesan más de lo que admite un mail. Sacá facturas o mandalo sin archivos.",
    marcadores: ["proveedor"],
    largoMaximo: 120,
    usos: USO_AL_PEDIR_PAGO,
    fuente: DE_LOS_ARCHIVOS,
  },
  "compras.pedidos_de_pago.sacar_facturas": {
    porDefecto: "Sacar facturas",
    usos: USO_AL_PEDIR_PAGO,
    fuente: DE_LOS_ARCHIVOS,
  },
  "compras.pedidos_de_pago.mandar_sin_archivos": {
    porDefecto: "Mandar sin archivos",
    usos: USO_AL_PEDIR_PAGO,
    fuente: DE_LOS_ARCHIVOS,
  },
  "compras.pedidos_de_pago.cerrar": {
    porDefecto: "Cerrar pedido",
    usos: USO_DE_PEDIDOS,
    fuente: DE_LA_PANTALLA_DE_PEDIDOS,
  },
  "compras.pedidos_de_pago.respuesta_dudosa": {
    porDefecto: "Dudosa",
    usos: USO,
    fuente: DEL_DUENO,
  },
  "compras.pedidos_de_pago.respuesta_desconocida": {
    porDefecto: "Desconocida",
    usos: USO,
    fuente: DEL_DUENO,
  },
  "compras.pedidos_de_pago.imagenes_del_correo": {
    porDefecto: "Imágenes dentro del correo ({cantidad})",
    marcadores: ["cantidad"],
    usos: USO,
    fuente: { decision: "DEC-COM-260" },
  },
} as const;
