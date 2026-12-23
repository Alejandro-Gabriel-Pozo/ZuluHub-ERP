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

export const TEXTOS_DE_RESPUESTAS_DE_PEDIDOS = {
  "compras.pedidos_de_pago.respuestas_titulo": {
    porDefecto: "Respuestas a los pedidos de pago",
    usos: USO,
    fuente: { decision: "DEC-COM-213" },
  },
  "compras.pedidos_de_pago.sin_enviar": {
    porDefecto: "Sin enviar",
    usos: USO_DE_PEDIDOS,
    fuente: DE_LA_PANTALLA_DE_PEDIDOS,
  },
  "compras.pedidos_de_pago.no_se_pudo_enviar": {
    porDefecto: "No se pudo enviar",
    usos: USO_DE_PEDIDOS,
    fuente: DE_LA_PANTALLA_DE_PEDIDOS,
  },
  "compras.pedidos_de_pago.cerrar": {
    porDefecto: "Cerrar pedido",
    usos: USO_DE_PEDIDOS,
    fuente: DE_LA_PANTALLA_DE_PEDIDOS,
  },
  "compras.pedidos_de_pago.cerrar_aviso": {
    porDefecto: "Las respuestas que lleguen después se descartan.",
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
} as const;
