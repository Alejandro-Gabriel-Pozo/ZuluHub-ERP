/**
 * Los textos de la cuenta bancaria del proveedor (0281; prefijo `compras.cuentas.`): la ficha, la carga de facturas y el pedido de pago. Los aprobó el dueño el 25/12/2026 (DEC-COM-250); «CBU cargado y confirmado»
 * y «Reenviar», el 26/12 (DEC-COM-251).
 */
const USO = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/proveedor/textos-de-cuentas.ts",
    nombre: "textosDeCuentas",
  },
] as const;
/** «Reenviar» y los estados del pedido se leen en la pantalla de pedidos. */
const USO_DE_PEDIDOS = [
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-pedidos.ts",
    nombre: "textosDePedidos",
  },
] as const;
/** El aviso al cargar una factura lo arma el servidor de la web. */
const USO_AL_CARGAR = [
  {
    como: "FUNCION",
    archivo: "apps/web/servidor/cuenta-bancaria.ts",
    nombre: "cargarElAvisoDeCbu",
  },
] as const;
/** La pantalla de «pedir el pago» de un proveedor. */
const USO_AL_PEDIR = [
  {
    como: "FUNCION",
    archivo: "apps/web/app/s/app/(operacion)/compras/proveedores/[id]/pedir-pago/page.tsx",
    nombre: "PaginaDePedirElPago",
  },
] as const;
/** Lo que el dueño respondió el 25/12 a las 16:21 (DEC-COM-252). */
const DUENO_2 = { decision: "DEC-COM-252" } as const;
/** La pantalla de «Declarar pago». */
const USO_AL_PAGAR = [
  {
    como: "FUNCION",
    archivo: "apps/web/app/s/app/(operacion)/compras/[id]/pago/page.tsx",
    nombre: "PaginaDeDeclararElPago",
  },
  {
    como: "FUNCION",
    archivo: "apps/web/ui/plantillas/compras/cuenta/textos-de-cuenta.ts",
    nombre: "textosDeCuenta",
  },
] as const;
const DUENO_3 = { decision: "DEC-COM-255" } as const;
const DUENO_4 = { decision: "DEC-COM-256" } as const;
const DUENO_5 = { decision: "DEC-COM-257" } as const;
const CORRECCION = { decision: "DEC-COM-261" } as const;
const SIN_CONTACTO = { decision: "DEC-COM-262" } as const;
const DUENO = { decision: "DEC-COM-250" } as const;
const DUENO_7 = { decision: "DEC-COM-263" } as const;
/** El aviso al pagar a cuenta sale por el código de error de compras. */
const USO_AL_PAGAR_A_CUENTA = [
  {
    como: "FUNCION",
    archivo: "src/capacidades/experiencia/respuesta-de-compras.ts",
    nombre: "CLAVES_DE_ERRORES_DE_COMPRAS",
  },
] as const;
const DUENO_6 = { decision: "DEC-COM-251" } as const;
const DUENO_8 = { decision: "DEC-COM-259" } as const;

export const TEXTOS_DE_CUENTAS_BANCARIAS = {
  "compras.cuentas.titulo": {
    porDefecto: "CBU",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.titular": {
    porDefecto: "Titular",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.banco": {
    porDefecto: "Banco",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.alias": {
    porDefecto: "Alias",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.cargar": {
    porDefecto: "Cargar CBU",
    usos: [...USO, ...USO_AL_PEDIR],
    fuente: DUENO,
  },
  "compras.cuentas.cuit_del_titular": {
    porDefecto: "CUIT del titular",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.cbu_invalido": {
    porDefecto: "El CBU no es válido. Revisá los números.",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.sin_numero": {
    porDefecto: "Falta anotar el número del CBU",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.chequear": {
    porDefecto: "Confirmar CBU",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.con_quien": {
    porDefecto: "Con quién se confirmó",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.chequeado_con": {
    porDefecto: "Confirmado con {contacto}",
    marcadores: ["contacto"],
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.cuit_distinto": {
    porDefecto: "El CUIT del titular no coincide con el del proveedor. Confirmalo antes de pagar.",
    largoMaximo: 90,
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.ultimo_pago": {
    porDefecto: "Último pago con este CBU: {fecha}",
    marcadores: ["fecha"],
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.falta": {
    porDefecto: "Falta el CBU de este proveedor",
    usos: USO_AL_CARGAR,
    fuente: DUENO,
  },
  "compras.cuentas.pendiente": {
    porDefecto: "CBU pendiente",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.sin_chequear": {
    porDefecto: "CBU sin confirmar",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.cargado_y_chequeado": {
    porDefecto: "CBU cargado y confirmado",
    usos: USO,
    fuente: DUENO_6,
  },
  "compras.cuentas.con_problema": {
    porDefecto: "Con problema",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.marcar_problema": {
    porDefecto: "Marcar con problema",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.quien_aviso": {
    porDefecto: "Quién avisó",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.que_dijo": {
    porDefecto: "Qué dijo",
    usos: USO,
    fuente: DUENO,
  },
  "compras.cuentas.con_problema_bloquea": {
    porDefecto:
      "Este CBU tiene un problema. Cargá el número de nuevo y confirmalo para que salga en el mail.",
    largoMaximo: 120,
    usos: [...USO_DE_PEDIDOS, ...USO_AL_PEDIR],
    fuente: DUENO_2,
  },
  "compras.cuentas.para_resolver": {
    porDefecto: "Para resolver",
    usos: USO_DE_PEDIDOS,
    fuente: DUENO,
  },
  "compras.cuentas.no_llego": {
    porDefecto: "No llegó: la dirección rechazó el mail. Revisala y volvé a enviarlo.",
    largoMaximo: 78,
    usos: USO_DE_PEDIDOS,
    fuente: DUENO,
  },
  "compras.cuentas.reenviar": {
    porDefecto: "Reenviar",
    usos: USO_DE_PEDIDOS,
    fuente: DUENO_6,
  },
  "compras.cuentas.como_se_hablo": {
    porDefecto: "Cómo se habló",
    usos: USO,
    fuente: DUENO_2,
  },
  "compras.cuentas.como_telefono": {
    porDefecto: "Teléfono",
    usos: USO,
    fuente: DUENO_2,
  },
  "compras.cuentas.como_whatsapp": {
    porDefecto: "WhatsApp",
    usos: USO,
    fuente: DUENO_2,
  },
  "compras.cuentas.como_en_persona": {
    porDefecto: "En persona",
    usos: USO,
    fuente: DUENO_2,
  },
  "compras.cuentas.como_otro": {
    porDefecto: "Otro",
    usos: USO,
    fuente: DUENO_2,
  },
  "compras.cuentas.nombre_de_quien_atendio": {
    porDefecto: "Nombre de quien atendió",
    usos: USO,
    fuente: DUENO_2,
  },
  "compras.cuentas.fecha_en_que_se_hablo": {
    porDefecto: "Fecha en que se habló",
    usos: USO,
    fuente: DUENO_2,
  },
  "compras.cuentas.contacto_bloqueado": {
    porDefecto:
      "El contacto se cambió hace menos de 30 días. Confirmá con el contacto anterior o pedile que confirme a otra persona con permiso, que no sea quien lo cambió.",
    largoMaximo: 166,
    usos: USO,
    fuente: DUENO_3,
  },
  "compras.cuentas.contacto_bloqueado_sin_anterior": {
    porDefecto:
      "El contacto se cambió hace menos de 30 días y no queda guardado el anterior. Pedile a otra persona con permiso que lo confirme, que no sea quien lo cambió.",
    largoMaximo: 165,
    usos: USO,
    fuente: DUENO_5,
  },
  "compras.cuentas.origen_del_contacto": {
    porDefecto: "De dónde salió el contacto",
    usos: USO,
    fuente: DUENO_3,
  },
  "compras.cuentas.origen_factura": {
    porDefecto: "Factura",
    usos: USO,
    fuente: DUENO_3,
  },
  "compras.cuentas.origen_web": {
    porDefecto: "Web",
    usos: USO,
    fuente: DUENO_3,
  },
  "compras.cuentas.origen_en_persona": {
    porDefecto: "En persona",
    usos: USO,
    fuente: DUENO_3,
  },
  "compras.cuentas.problema_anterior": {
    porDefecto: "Este CBU ya tuvo un problema el {fecha}.",
    marcadores: ["fecha"],
    usos: USO,
    fuente: DUENO_2,
  },
  "compras.cuentas.chequear_ahora": {
    porDefecto: "Confirmar ahora",
    usos: USO_AL_PEDIR,
    fuente: DUENO_2,
  },
  "compras.cuentas.enviar_con_pendiente": {
    porDefecto: "Enviar con CBU pendiente",
    usos: USO_AL_PEDIR,
    fuente: DUENO_2,
  },
  "compras.cuentas.enviar_los_datos": {
    porDefecto: "Enviar los datos de transferencia",
    usos: USO_DE_PEDIDOS,
    fuente: DUENO_2,
  },
  "compras.cuentas.detalle_del_origen": {
    porDefecto: "Detalle",
    usos: USO,
    fuente: DUENO_3,
  },
  "compras.pagos.es_el_del_pedido": {
    porDefecto: "¿Este pago es el del pedido {pedido}?",
    marcadores: ["pedido"],
    usos: USO_AL_PAGAR,
    fuente: DUENO_4,
  },
  "compras.pagos.si": {
    porDefecto: "Sí",
    usos: USO_AL_PAGAR,
    fuente: DUENO_4,
  },
  "compras.pagos.no": {
    porDefecto: "No",
    usos: USO_AL_PAGAR,
    fuente: DUENO_4,
  },
  "compras.pagos.el_pedido_cambio": {
    porDefecto:
      "No se registró el pago. El pedido cambió mientras registrabas el pago. Revisalo y volvé a intentar.",
    largoMaximo: 109,
    usos: USO_AL_PAGAR,
    fuente: DUENO_5,
  },
  "compras.anticipos.el_pedido_cambio": {
    porDefecto:
      "No se aplicó el anticipo. El pedido cambió mientras lo aplicabas. Revisalo y volvé a intentar.",
    largoMaximo: 100,
    usos: USO_AL_PAGAR_A_CUENTA,
    fuente: DUENO_8,
  },
  "compras.cuentas.cuit_del_titular_invalido": {
    porDefecto: "El CUIT del titular no es válido. Revisá los números.",
    largoMaximo: 63,
    usos: USO,
    fuente: CORRECCION,
  },
  "compras.cuentas.alias_invalido": {
    porDefecto:
      "El alias no es válido. Usá de 6 a 20 letras sin acento, números, puntos o guiones.",
    largoMaximo: 92,
    usos: USO,
    fuente: CORRECCION,
  },
  "compras.cuentas.cbu_cambiado": {
    porDefecto: "Otra persona cambió el CBU. Volvé a abrir la ficha y revisalo.",
    largoMaximo: 72,
    usos: USO,
    fuente: CORRECCION,
  },
  "compras.cuentas.sin_contacto": {
    porDefecto:
      "Este proveedor no tiene teléfono ni email. Cargá al menos uno en sus datos para poder confirmar.",
    largoMaximo: 106,
    usos: USO,
    fuente: SIN_CONTACTO,
  },
  "compras.pagos.otro_pago_mientras_mirabas": {
    porDefecto:
      "Se registró otro pago de esta factura mientras mirabas la pantalla: $\u00a0{importe}. Si el tuyo es otro pago, registralo igual: lo que supere la deuda queda a favor del proveedor.",
    marcadores: ["importe"],
    largoMaximo: 200,
    usos: USO_AL_PAGAR_A_CUENTA,
    fuente: DUENO_7,
  },
} as const;
