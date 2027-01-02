import { DATOS_DE_ADMINISTRACION } from "./registro-de-administracion";
import { DATOS_DE_CAJA } from "./registro-de-caja";
import { DATOS_DE_CIERRE } from "./registro-de-cierre";
import { DATOS_DE_CLIENTES } from "./registro-de-clientes";
import { DATOS_DE_CARGAR_RESERVA } from "./registro-de-cargar-reserva";
import { DATOS_DE_CARTA } from "./registro-de-carta";
import { DATOS_DE_PORTAL } from "./registro-de-portal";
import { DATOS_DE_COMANDAS } from "./registro-de-comandas";
import { DATOS_DE_COMPRAS } from "./registro-de-compras";
import { DATOS_DE_COMPRAS_CUENTA } from "./registro-de-compras-cuenta";
import { DATOS_DE_COMPRAS_SALDOS } from "./registro-de-compras-saldos";
import { DATOS_DE_COMPRAS_DEVOLUCIONES } from "./registro-de-compras-devoluciones";
import { DATOS_DE_COMPRAS_DIFERENCIAS } from "./registro-de-compras-diferencias";
import { DATOS_DE_COMPRAS_PEDIDOS_DE_PAGO } from "./registro-de-compras-pedidos-de-pago";
import { DATOS_DE_COMPRAS_FACTURA_Y_PAGO } from "./registro-de-compras-factura-y-pago";
import { DATOS_DE_COMPRAS_MOTIVO } from "./registro-de-compras-motivo";
import { DATOS_DE_COMPRAS_CORRECCION_DE_RECIBIDO } from "./registro-de-compras-correccion-de-recibido";
import { DATOS_DE_COMPRAS_GASTO_POR_RUBRO } from "./registro-de-compras-gasto-por-rubro";
import { DATOS_DE_COMPRAS_LIBRO_IVA } from "./registro-de-compras-libro-iva";
import { DATOS_DE_COMPRAS_ORDENES } from "./registro-de-compras-ordenes";
import { DATOS_DE_CAJA_EXPORTACION } from "./registro-de-caja-exportacion";
import { DATOS_DE_STOCK_EXPORTACION } from "./registro-de-stock-exportacion";
import { DATOS_DE_COMPRAS_GASTOS } from "./registro-de-compras-gastos";
import { DATOS_DE_COMPRAS_RUBROS } from "./registro-de-compras-rubros";
import { DATOS_DE_CONSUMO_DE_OPCION } from "./registro-de-consumo";
import { DATOS_DE_FAMILIAS } from "./registro-de-familias";
import { DATOS_DE_FORMA_DE_VENTA } from "./registro-de-forma-de-venta";
import { DATOS_DE_PROMOCIONES } from "./registro-de-promociones";
import { DATOS_DE_FACTURACION } from "./registro-de-facturacion";
import { DATOS_DE_CONCEPTO_DE_FACTURA } from "./registro-de-concepto-de-factura";
import { DATOS_DE_FISCAL } from "./registro-de-fiscal";
import { DATOS_DE_OPCIONES } from "./registro-de-opciones";
import { DATOS_DE_PRESENTACIONES } from "./registro-de-presentaciones";
import { DATOS_DE_PRODUCCION } from "./registro-de-produccion";
import { DATOS_DE_PLATAFORMA } from "./registro-de-plataforma";
import { DATOS_DE_SEGUNDO_FACTOR } from "./registro-de-segundo-factor";
import { DATOS_DE_PLATAFORMA_ALTAS } from "./registro-de-plataforma-altas";
import { DATOS_DE_PRODUCTOS } from "./registro-de-productos";
import { DATOS_DE_PRODUCTOS_FOTO } from "./registro-de-productos-foto";
import { DATOS_DE_PRODUCTO_SERVICIO } from "./registro-de-producto-servicio";
import { DATOS_DE_RECETAS } from "./registro-de-recetas";
import { DATOS_DE_PRESUPUESTOS } from "./registro-de-presupuestos";
import { DATOS_DEL_PRECIO_DE_RESERVAS } from "./registro-de-precio-de-reservas";
import { DATOS_DE_RESERVAS } from "./registro-de-reservas";
import { DATOS_DE_BLOQUEOS } from "./registro-de-bloqueos";
import { DATOS_DE_LA_POLITICA_DE_CANCELACION } from "./registro-de-politica-de-cancelacion";
import { DATOS_DE_TARIFAS } from "./registro-de-tarifas";
import { DATOS_DE_SALON } from "./registro-de-salon";
import { DATOS_DE_STOCK_CONTEO } from "./registro-de-stock-conteo";
import { DATOS_DE_STOCK_LOTES } from "./registro-de-stock-lotes";
import { DATOS_DE_CUENTA_CORRIENTE } from "./registro-de-cuenta-corriente";
import { DATOS_DE_STOCK_DEPOSITOS } from "./registro-de-stock-depositos";
import { DATOS_DE_STOCK_DIFERENCIAS } from "./registro-de-stock-diferencias";
import { DATOS_DE_STOCK_EXCEPCIONES } from "./registro-de-stock-excepciones";
import { DATOS_DE_STOCK_MOVIMIENTOS } from "./registro-de-stock-movimientos";
import { DATOS_DE_VENTAS } from "./registro-de-ventas";
import { DATOS_DEL_CLIENTE_DE_LA_CARGA } from "./registro-de-cliente-de-la-carga";
import { DATOS_DEL_CLIENTE_DE_LA_FACTURA } from "./registro-de-cliente-de-la-factura";
import { DATOS_DE_VENTA_SIN_EMISION } from "./registro-de-venta-sin-emision";
import { DATOS_DE_COBROS_DE_VENTA_CARGADA } from "./registro-de-cobros-de-venta-cargada";
import type { DefinicionDeDato } from "./tipos-de-datos";

export type { DefinicionDeDato } from "./tipos-de-datos";

/**
 * REGISTRO DE DATOS (regla 5 de `Pedernal-docs/01-vision/primitivas-de-negocio.md`; dueño, 2026-11-05: «sin declaración de
 * existencia debería fallar»). Todo campo de entrada de la web y de la consola dice qué dato pide con la prop `dato`, y ese dato
 * tiene que estar acá, con su primitiva (ficha), para qué existe, dónde se pide, quién lo pone y qué necesita para existir.
 *
 * Previene: el fallo real que lo originó. La primitiva del CUIT existía y el campo de documento de «Emitir» no la usaba; el
 * nombre aceptó solo números y el CUIT quedó escrito como nombre. El chequeo mecánico es
 * `test/arquitectura/campos-con-dato.test.ts` (control crudo, campo sin dato, dato no registrado, consumidor no declarado y dato
 * huérfano fallan; cada uno con su violación inyectada).
 *
 * Todo nace cerrado: un dato nuevo se agrega acá, con consumidor real; lo que todavía no está declarado usa `DATO_PENDIENTE` y es
 * deuda registrada con vencimiento en `arquitectura/deuda/registro.json` (entradas `campos-sin-dato--*`), nunca una excepción
 * silenciosa. Solo se registran datos cuya primitiva ya está en `main` y que tienen al menos una pantalla real que los pide.
 *
 * SUPUESTO (DEC-0062) (a confirmar por el dueño): `estadoDeEmpresa` es solo `ACTIVE` (lo más cerrado); `ponerPor` de un filtro de lectura es la
 * acción que permite mirar.
 */

/** Marca de un campo cuyo dato todavía no está registrado: es deuda, la cuenta y la limita el chequeo. */
export const DATO_PENDIENTE = "pendiente" as const;

/**
 * Los datos por módulo, cada uno en su archivo (`registro-de-<módulo>.ts`): un módulo nuevo suma su archivo y UNA línea acá, y dos ramas que suman datos de módulos
 * distintos no se pisan. Un mismo id en dos fragmentos se perdería en silencio al juntarlos: `test/arquitectura/datos-por-modulo.test.ts` lo hace fallar.
 */
export const FRAGMENTOS_DEL_REGISTRO = {
  administracion: DATOS_DE_ADMINISTRACION,
  caja: DATOS_DE_CAJA,
  cierre: DATOS_DE_CIERRE,
  clientes: DATOS_DE_CLIENTES,
  carta: DATOS_DE_CARTA,
  portal: DATOS_DE_PORTAL,
  comandas: DATOS_DE_COMANDAS,
  compras: DATOS_DE_COMPRAS,
  "compras-cuenta": DATOS_DE_COMPRAS_CUENTA,
  "compras-saldos": DATOS_DE_COMPRAS_SALDOS,
  "compras-devoluciones": DATOS_DE_COMPRAS_DEVOLUCIONES,
  "compras-diferencias": DATOS_DE_COMPRAS_DIFERENCIAS,
  "compras-pedidos-de-pago": DATOS_DE_COMPRAS_PEDIDOS_DE_PAGO,
  "compras-factura-y-pago": DATOS_DE_COMPRAS_FACTURA_Y_PAGO,
  "compras-motivo": DATOS_DE_COMPRAS_MOTIVO,
  "compras-correccion-de-recibido": DATOS_DE_COMPRAS_CORRECCION_DE_RECIBIDO,
  "compras-libro-iva": DATOS_DE_COMPRAS_LIBRO_IVA,
  "compras-gasto-por-rubro": DATOS_DE_COMPRAS_GASTO_POR_RUBRO,
  "compras-ordenes": DATOS_DE_COMPRAS_ORDENES,
  "compras-rubros": DATOS_DE_COMPRAS_RUBROS,
  "compras-gastos": DATOS_DE_COMPRAS_GASTOS,
  "stock-exportacion": DATOS_DE_STOCK_EXPORTACION,
  "caja-exportacion": DATOS_DE_CAJA_EXPORTACION,
  consumo: DATOS_DE_CONSUMO_DE_OPCION,
  "cuenta-corriente": DATOS_DE_CUENTA_CORRIENTE,
  familias: DATOS_DE_FAMILIAS,
  "forma-de-venta": DATOS_DE_FORMA_DE_VENTA,
  facturacion: DATOS_DE_FACTURACION,
  "concepto-de-factura": DATOS_DE_CONCEPTO_DE_FACTURA,
  fiscal: DATOS_DE_FISCAL,
  opciones: DATOS_DE_OPCIONES,
  produccion: DATOS_DE_PRODUCCION,
  plataforma: DATOS_DE_PLATAFORMA,
  "plataforma-altas": DATOS_DE_PLATAFORMA_ALTAS,
  "segundo-factor": DATOS_DE_SEGUNDO_FACTOR,
  presentaciones: DATOS_DE_PRESENTACIONES,
  productos: DATOS_DE_PRODUCTOS,
  promociones: DATOS_DE_PROMOCIONES,
  "productos-foto": DATOS_DE_PRODUCTOS_FOTO,
  "producto-servicio": DATOS_DE_PRODUCTO_SERVICIO,
  recetas: DATOS_DE_RECETAS,
  presupuestos: DATOS_DE_PRESUPUESTOS,
  reservas: DATOS_DE_RESERVAS,
  bloqueos: DATOS_DE_BLOQUEOS,
  "politica-de-cancelacion": DATOS_DE_LA_POLITICA_DE_CANCELACION,
  "precio-de-reservas": DATOS_DEL_PRECIO_DE_RESERVAS,
  tarifas: DATOS_DE_TARIFAS,
  "cargar-reserva": DATOS_DE_CARGAR_RESERVA,
  salon: DATOS_DE_SALON,
  "stock-conteo": DATOS_DE_STOCK_CONTEO,
  "stock-lotes": DATOS_DE_STOCK_LOTES,
  "stock-depositos": DATOS_DE_STOCK_DEPOSITOS,
  "stock-diferencias": DATOS_DE_STOCK_DIFERENCIAS,
  "stock-excepciones": DATOS_DE_STOCK_EXCEPCIONES,
  "stock-movimientos": DATOS_DE_STOCK_MOVIMIENTOS,
  ventas: DATOS_DE_VENTAS,
  "venta-sin-emision": DATOS_DE_VENTA_SIN_EMISION,
  "cobros-de-venta-cargada": DATOS_DE_COBROS_DE_VENTA_CARGADA,
  "cliente-de-la-carga": DATOS_DEL_CLIENTE_DE_LA_CARGA,
  "cliente-de-la-factura": DATOS_DEL_CLIENTE_DE_LA_FACTURA,
} as const;

export const REGISTRO_DE_DATOS = {
  ...DATOS_DE_ADMINISTRACION,
  ...DATOS_DE_CAJA,
  ...DATOS_DE_CIERRE,
  ...DATOS_DE_CLIENTES,
  ...DATOS_DE_CARTA,
  ...DATOS_DE_PORTAL,
  ...DATOS_DE_COMANDAS,
  ...DATOS_DE_COMPRAS,
  ...DATOS_DE_COMPRAS_CUENTA,
  ...DATOS_DE_COMPRAS_SALDOS,
  ...DATOS_DE_COMPRAS_DEVOLUCIONES,
  ...DATOS_DE_COMPRAS_DIFERENCIAS,
  ...DATOS_DE_COMPRAS_PEDIDOS_DE_PAGO,
  ...DATOS_DE_COMPRAS_FACTURA_Y_PAGO,
  ...DATOS_DE_COMPRAS_MOTIVO,
  ...DATOS_DE_COMPRAS_CORRECCION_DE_RECIBIDO,
  ...DATOS_DE_COMPRAS_LIBRO_IVA,
  ...DATOS_DE_COMPRAS_GASTO_POR_RUBRO,
  ...DATOS_DE_COMPRAS_ORDENES,
  ...DATOS_DE_COMPRAS_RUBROS,
  ...DATOS_DE_COMPRAS_GASTOS,
  ...DATOS_DE_STOCK_EXPORTACION,
  ...DATOS_DE_CAJA_EXPORTACION,
  ...DATOS_DE_CONSUMO_DE_OPCION,
  ...DATOS_DE_CUENTA_CORRIENTE,
  ...DATOS_DE_FAMILIAS,
  ...DATOS_DE_FORMA_DE_VENTA,
  ...DATOS_DE_FACTURACION,
  ...DATOS_DE_CONCEPTO_DE_FACTURA,
  ...DATOS_DE_FISCAL,
  ...DATOS_DE_OPCIONES,
  ...DATOS_DE_PRODUCCION,
  ...DATOS_DE_PLATAFORMA,
  ...DATOS_DE_PLATAFORMA_ALTAS,
  ...DATOS_DE_SEGUNDO_FACTOR,
  ...DATOS_DE_PRESENTACIONES,
  ...DATOS_DE_PRODUCTOS,
  ...DATOS_DE_PROMOCIONES,
  ...DATOS_DE_PRODUCTOS_FOTO,
  ...DATOS_DE_PRODUCTO_SERVICIO,
  ...DATOS_DE_RECETAS,
  ...DATOS_DE_PRESUPUESTOS,
  ...DATOS_DE_RESERVAS,
  ...DATOS_DE_BLOQUEOS,
  ...DATOS_DE_LA_POLITICA_DE_CANCELACION,
  ...DATOS_DEL_PRECIO_DE_RESERVAS,
  ...DATOS_DE_TARIFAS,
  ...DATOS_DE_CARGAR_RESERVA,
  ...DATOS_DE_SALON,
  ...DATOS_DE_STOCK_CONTEO,
  ...DATOS_DE_STOCK_LOTES,
  ...DATOS_DE_STOCK_DEPOSITOS,
  ...DATOS_DE_STOCK_DIFERENCIAS,
  ...DATOS_DE_STOCK_EXCEPCIONES,
  ...DATOS_DE_STOCK_MOVIMIENTOS,
  ...DATOS_DE_VENTAS,
  ...DATOS_DE_VENTA_SIN_EMISION,
  ...DATOS_DE_COBROS_DE_VENTA_CARGADA,
  ...DATOS_DEL_CLIENTE_DE_LA_CARGA,
  ...DATOS_DEL_CLIENTE_DE_LA_FACTURA,
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;

export type IdDeDato = keyof typeof REGISTRO_DE_DATOS;

/** Lo que acepta la prop `dato` de un componente de campo. */
export type DatoDeCampo = IdDeDato | typeof DATO_PENDIENTE;

/**
 * Los únicos archivos que pueden tener un `<input>`, `<textarea>` o `<select>` crudo, y los únicos cuyo uso exige `dato`. Cada uno
 * tiene que declarar la prop `dato: DatoDeCampo` (lo comprueba el chequeo). Un componente de campo nuevo se suma acá.
 */
export const COMPONENTES_DE_CAMPO = [
  "apps/web/ui/componentes/AreaDeTexto.tsx",
  "apps/web/ui/componentes/BuscadorEnLista.tsx",
  "apps/web/ui/componentes/Campo.tsx",
  "apps/web/ui/componentes/Casilla.tsx",
  "apps/web/ui/componentes/CampoDeArchivo.tsx",
  "apps/web/ui/componentes/CampoDeCodigo.tsx",
  "apps/web/ui/componentes/CampoDeDocumento.tsx",
  "apps/web/ui/componentes/CampoImporte.tsx",
  "apps/web/ui/componentes/CampoNumero.tsx",
  "apps/web/ui/componentes/GrupoDeOpciones.tsx",
  "apps/web/ui/componentes/MuestraDeColor.tsx",
  "apps/web/ui/componentes/OpcionesExcluyentes.tsx",
  "apps/web/ui/componentes/Selector.tsx",
] as const;
