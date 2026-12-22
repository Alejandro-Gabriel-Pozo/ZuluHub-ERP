/**
 * Lo ÚNICO que otros módulos pueden usar de `presupuestos` (ADR-001). El módulo nace CERRADO (`en_desarrollo`, sin acciones ni pantallas): P1 trae el dominio puro y las tablas (0216); los casos
 * de uso y sus permisos llegan en P2. Un presupuesto solo informa: no asienta, no suma saldo, no consume límite ni reserva (DEC-VEN-113).
 */
export {
  ESTADOS_DE_PRESUPUESTO,
  estaVencido,
  puedePasarA,
  sePuedeEditar,
  type EstadoDePresupuesto,
} from "./dominio/estados";
export {
  cotizar,
  type Cotizacion,
  type ErrorAlCotizar,
  type RenglonCotizado,
} from "./dominio/totales";
