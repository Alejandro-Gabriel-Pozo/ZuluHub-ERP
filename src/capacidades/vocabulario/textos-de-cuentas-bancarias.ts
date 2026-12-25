/**
 * Los textos de la cuenta bancaria del proveedor (0281; prefijo `compras.cuentas.`): la ficha, la carga de facturas y el pedido de pago. Los aprobó el dueño el 25/12/2026 (DEC-COM-250); «CBU cargado y confirmado»
 * es un supuesto del orquestador, pendiente de su OK (DEC-COM-251).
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
const DUENO = { decision: "DEC-COM-250" } as const;
const PADRE = { decision: "DEC-COM-251" } as const;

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
    usos: USO,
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
  "compras.cuentas.contacto_reciente": {
    porDefecto: "Este contacto se cambió hace poco. Usá uno que ya teníamos.",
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
    fuente: PADRE,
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
    porDefecto: "Este CBU tiene un problema. Cargá y confirmá el nuevo antes de pedir el pago.",
    largoMaximo: 87,
    usos: USO_DE_PEDIDOS,
    fuente: DUENO,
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
    fuente: PADRE,
  },
} as const;
