/**
 * La entrada al módulo `reservas`: los tipos de habitación y las habitaciones de cada sucursal (PR-1) sus bloqueos y sus estadías (reserva por noches y su ciclo: entrada, salida, cancelación, no se presentó y reprogramación); las tarifas y la disponibilidad llegan en tramos siguientes.
 * Entre módulos se entra SOLO por acá. El módulo nace `en_desarrollo` (sin permisos para nadie hasta que se abra). No escribe lógica de dinero: el cobro y la facturación son de sus
 * módulos (regla del dueño, «cada proceso llama a su módulo»).
 */
export {
  crearRepositoriosDeReservas,
  type RepositoriosDeReservas,
} from "./persistencia/repositorios-de-reservas";
export { ERRORES_DE_RESERVAS_POR_RESTRICCION } from "./persistencia/errores-por-restriccion";
export {
  crearPasoDeAnonimizacionDeReservas,
  type PasoDeAnonimizacionDeReservas,
} from "./persistencia/paso-de-anonimizacion";
export type { ReservasDb } from "./persistencia/esquema";
export type { DependenciasDeReservas, TxDeReservas } from "./casos-de-uso/contrato";
export type { ErrorDeReservas } from "./casos-de-uso/errores";
export {
  anularConsumoEnTx,
  cargarConsumoEnTx,
  habitacionDeLaEstadiaEnTx,
  prepararConsumoEnTx,
  type ErrorDelConsumo,
  type TxDeConsumo,
} from "./casos-de-uso/consumos-en-tx";
export {
  liberarFranjasEnTx,
  ocuparFranjasEnTx,
  type DuenoDeFranja,
  type DuenoALiberar,
  type FranjaAOcupar,
} from "./casos-de-uso/franjas-en-tx";
export {
  habitacionPorNocheEnTx,
  type HabitacionDeLaNoche,
} from "./casos-de-uso/habitacion-por-noche-en-tx";
export {
  armarRegistrarCobroDeEstadia,
  type DependenciasDeCobroDeReservas,
  type EntradaDeRegistrarCobro,
  type SalidaDeRegistrarCobro,
} from "./casos-de-uso/cobro-de-la-estadia";
export { DECLARACIONES_DE_COBRO as DECLARACIONES_DE_COBRO_DE_RESERVAS } from "./casos-de-uso/declaraciones-de-cobro";
export type { MedioDelCobro, SenaParaReservas } from "./casos-de-uso/puertos-de-cobro";
export {
  cobrosDeSenaDeLaEstadiaEnTx,
  todosLosCobrosDeLaEstadiaEnTx,
  type CobroDeSena,
} from "./consultas/cobros-en-tx";
export { bloquearCuentaYEstadia } from "./casos-de-uso/cuenta-en-tx";
export { sumaDeImportes } from "./dominio/precio-pactado";
export { cobroDescuentaLaFactura } from "./dominio/falta-cobrar-directo";
export { SALDO_SIN_IMPORTE, type SalidaConSaldo } from "./casos-de-uso/estadias-ciclo";
export type { AvisoDeSalida } from "./consultas/aviso-de-salida";
export { faltaCobrarDirectoEnTx } from "./casos-de-uso/falta-cobrar-directo-en-tx";
export type { CobroSuperaLoDirecto } from "./casos-de-uso/cobro-de-la-estadia";
export type { LecturaDeFacturasEnCuenta } from "./casos-de-uso/contrato";
export type { FacturaPasadaACuenta } from "./dominio/falta-cobrar-directo";
export {
  cargosAFacturarEnTx,
  clienteDeLaEstadiaEnTx,
  facturacionDeEstadiaEnTx,
  registrarFacturacionDeEstadiaEnTx,
  senasDeLaEstadiaEnTx,
  comprobantesDeLaEstadiaEnTx,
  facturaDeSenaEnTx,
  nochesSinPasarEnTx,
  nochesSinPrecioDeLaEstadiaEnTx,
  porFacturarDeLaEstadiaEnTx,
  registrarFacturaDeSenaEnTx,
  type CargosAFacturar,
  type TxDeFacturacionDeEstadia,
} from "./casos-de-uso/facturacion-en-tx";
export { estadiasPendientesDeFacturarEnTx } from "./consultas/pendientes-de-facturar";
export { PERMISO_DE_LA_ACCION } from "./casos-de-uso/estadias-deshacer";
export type { EstadiaPendiente, EstadiasPendientes } from "./consultas/pendientes-de-facturar";
export type { OrigenDelTipoFacturado } from "./persistencia/repositorio-de-facturacion";
export type {
  MotivoDeQuitarFacturaT,
  RepositorioDeFacturaT,
} from "./persistencia/repositorio-de-factura-t";
export type { SenaDeLaEstadia } from "./persistencia/repositorio-de-senas";
export { crearCasosDeUsoDeReservas, type CasosDeUsoDeReservas } from "./casos-de-uso/casos-de-uso";
export { DECLARACIONES as DECLARACIONES_DE_RESERVAS } from "./casos-de-uso/declaraciones";
export { crearConsultasDeReservas, type ConsultasDeReservas } from "./consultas/listas";
export { DECLARACIONES_DE_CONSULTAS_DE_RESERVAS } from "./consultas/declaraciones";
export type {
  EntradaDelHuespedRecurrente,
  HuespedRecurrente,
} from "./consultas/huesped-recurrente";
export type {
  EntradaDeHabitacionesParaCargar,
  HabitacionParaCargar,
} from "./consultas/para-cargar";
export type { MotivoSinConsumos } from "./casos-de-uso/motivo-sin-consumos";
export type { BloqueoParaLaLista, EntradaDeLaListaDeBloqueos } from "./consultas/bloqueos";
export type {
  EntradaDeLaFichaDeEstadia,
  EntradaDeLaListaDeEstadias,
  EstadiaParaLaLista,
  FichaDeEstadia,
} from "./consultas/estadias";
export type {
  EntradaDeLaListaDeHabitaciones,
  EntradaDeLaListaDeTipos,
  HabitacionParaLaLista,
  TipoParaLaLista,
} from "./consultas/listas";
export type {
  DisponibilidadParaLaPantalla,
  EntradaDeLaDisponibilidad,
  HabitacionDelTipo,
  TipoConCupo,
} from "./consultas/disponibilidad";
export {
  MAXIMO_DE_NOCHES_DE_LA_DISPONIBILIDAD,
  ocupacionEnPorcentaje,
  type CupoDeLaNoche,
  type EstadoDeLaNoche,
} from "./dominio/disponibilidad";
export type { Bloqueo, BloqueoDeLaLista } from "./persistencia/repositorio-de-bloqueos";
export type {
  Armado,
  ArmadoDeLaHabitacion,
  Cama,
  CamaDelArmado,
} from "./persistencia/repositorio-de-armados";
export type { ArmadoParaLaLista, EntradaDeLaListaDeArmados } from "./consultas/armados";
export type {
  Estadia,
  EstadiaDeLaLista,
  OcupacionDeEstadia,
} from "./persistencia/repositorio-de-estadias";
export type { Habitacion, TipoDeLaHabitacion } from "./persistencia/repositorio-de-habitaciones";
export type { CapacidadVigente, TipoDeHabitacion } from "./persistencia/repositorio-de-tipos";
export type { TipoDeEmpresa } from "./persistencia/repositorio-de-tipos-de-empresa";
export { ESTADOS_DE_ESTADIA, salidaAcortada, type EstadoDeEstadia } from "./dominio/estadias";
export { HABITACIONES_DE_UNA_RESERVA } from "./dominio/reservas";
export {
  ENCUADRES_DE_TIPO,
  HORA_DE_ENTRADA_POR_DEFECTO,
  HORA_DE_SALIDA_POR_DEFECTO,
  LIMITES_DE_LA_CAPACIDAD,
  type Capacidad,
  type EncuadreDeTipo,
} from "./dominio/habitaciones";
export {
  armarAnularCobroDeEstadia,
  type EntradaDeAnularCobro,
  type SalidaDeAnularCobro,
} from "./casos-de-uso/anulacion-del-cobro";
export type { AnulacionDeSenaParaReservas } from "./casos-de-uso/puertos-de-cobro";
export {
  armarDevolverCobroDeEstadia,
  type EntradaDeDevolverCobro,
  type SalidaDeDevolverCobro,
} from "./casos-de-uso/devolucion-del-cobro";
export {
  armarAnularResolucionDeSena,
  armarResolverSenaDeEstadia,
  type EntradaDeAnularResolucion,
  type EntradaDeResolverSena,
  type SalidaDeResolucion,
} from "./casos-de-uso/resolucion-de-sena";
export {
  armarCargarPoliticaDeCancelacion,
  type EntradaDeCargarPolitica,
  type SalidaDeCargarPolitica,
} from "./casos-de-uso/politica-de-cancelacion";
export type {
  DevolucionDeSena,
  DevolucionDeSenaParaReservas,
  RetencionDeSenaParaReservas,
} from "./casos-de-uso/puertos-de-cobro";
export { situacionDeLaSenaEnTx, type SituacionDeLaSena } from "./consultas/sena-para-facturar";
export {
  facturaDeRetencionEnTx,
  registrarFacturaDeRetencionEnTx,
  retencionesDeLaEstadiaEnTx,
} from "./casos-de-uso/facturacion-en-tx";
export type { PoliticaVigente } from "./consultas/politica-de-cancelacion";
export {
  LARGO_MAXIMO_DEL_TEXTO_DE_CANCELACION,
  MAXIMO_DE_HORAS_DE_UN_TRAMO,
  MAXIMO_DE_TRAMOS,
  POLITICA_DE_CANCELACION_DE_FABRICA,
  DESTINOS_DE_LO_NO_DEVUELTO,
  type DestinoDeLoNoDevuelto,
  type TramoDeCancelacion,
} from "./dominio/cancelacion";
export type { AvisoDeHorario } from "./dominio/aviso-de-horario";
export {
  armarDeshacerSentarReservaDeMesa,
  armarSentarReservaDeMesa,
  type EntradaDeDeshacerSentar,
  type EntradaDeSentarReservaDeMesa,
  type SalonParaReservas,
} from "./casos-de-uso/sentar-reserva-de-mesa";
export { DECLARACIONES_DE_SENTAR } from "./casos-de-uso/declaraciones-de-sentar";
