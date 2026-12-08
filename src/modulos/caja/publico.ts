/**
 * Entrada pública del módulo de caja (ADR-001; e3 §3): el dominio puro, la configuración (cajas, medios de pago y cuentas de cobro), la operación (sesión, cierre, movimientos manuales,
 * ajustes y anulaciones), el puerto de cobrar para ventas (`CajaParaVentas`) y la contribución al cierre del día (`superficie/cierre-del-dia.ts`). La persistencia sale por
 * `superficie/persistencia.ts`: partido por tema para que ningún archivo pase de 400 líneas (como fiscal). El módulo sigue «en desarrollo» en el catálogo.
 */
export {
  ESTADOS_DE_SESION,
  CLASES_DE_MOVIMIENTO,
  TIPOS_DE_MEDIO,
  TIPOS_DE_CUENTA,
  DATOS_DEL_COBRO,
  ESTADOS_DE_CONTEO,
  type EstadoDeSesion,
  type ClaseDeMovimiento,
  type TipoDeMedio,
  type TipoDeCuenta,
  type DatoDelCobro,
  type EstadoDeConteo,
} from "./estados";
export {
  TRANSICIONES_DE_SESION,
  transicionDeSesionPermitida,
  decidirIniciarCierre,
  decidirCancelarCierre,
  exigirSesionAbierta,
  estadoDeCaja,
  exigirCajaAbiertaParaCobrar,
  type EstadoDeCaja,
  type ErrorDeEstadoDeSesion,
} from "./dominio/sesion";
export {
  TOPE_DE_IMPORTE_EN_CENTAVOS,
  importeDeEntrada,
  sumarImportes,
  negarImporte,
  type ErrorDeImporte,
  type ReglaDeImporte,
} from "./dominio/importes";
export { motivoObligatorio, observacionOpcional } from "./dominio/texto";
export {
  CATEGORIAS_DE_SALIDA,
  CATEGORIAS_ELEGIBLES_DE_SALIDA,
  LARGO_MAXIMO_DE_LA_REFERENCIA,
  LARGO_MAXIMO_DEL_CONCEPTO,
  ORIGEN_DEL_MOVIMIENTO_DE_DINERO,
  SENTIDOS_DE_MOVIMIENTO_DE_DINERO,
  conceptoDesdeTexto,
  huellaDelMovimientoDeDinero,
  referenciaDesdeTexto,
  reglaDeLaCategoria,
  type CamposDeLaHuellaDelMovimientoDeDinero,
  type CategoriaDeSalida,
  type ErrorDeImputacionDeLaSalida,
  type ReglaDeCategoria,
  type SentidoDeMovimientoDeDinero,
} from "./dominio/movimiento-de-dinero";
export {
  CUENTAS_ADMITIDAS,
  DATOS_ADMITIDOS_POR_MEDIO,
  cuentaAdmitidaPorMedio,
  cuentaDeCobroRequerida,
  validarParDeCobro,
  validarDatosQuePide,
  type CuentaVista,
  type DatosQuePideElMedio,
  type ErrorDeParDeCobro,
  type MedioVisto,
  type ParDeCobro,
} from "./dominio/medios";
export {
  datosCompletados,
  datosPendientesDe,
  datosEnFormaCompleta,
  validarDatosDelCobro,
  type DatosDelCobro,
  type DatosDelCobroValidos,
  type ErrorDeDatoDelCobro,
  type MotivoDeDatoInvalido,
} from "./dominio/datos-del-cobro";
export {
  claveDelCobro,
  huellaDelCobro,
  validarOrigen,
  ORDEN_MAXIMO_DE_COBRO,
  ORDEN_MINIMO_DE_COBRO,
  type EntradaDeCobro,
  type ReferenciaOpaca,
} from "./dominio/identidad-del-cobro";
export { decidirPorHuella, huellaDeCampos, type CampoDeHuella } from "./dominio/huella";
export {
  CLASES_ANULABLES,
  CLASES_CON_MOTIVO,
  decidirAjuste,
  decidirEgresoDeEfectivo,
  decidirFondoInicial,
  decidirMovimientoManual,
  esSoloDeEfectivo,
  motivoRequerido,
  signoValido,
  validarJornadaACorregir,
  type AjusteArmado,
  type ErrorDeJornadaACorregir,
  type MovimientoManualArmado,
} from "./dominio/movimiento";
export {
  exigirClave,
  huellaDeAjuste,
  huellaDeAnulacion,
  huellaDeApertura,
  huellaDeMovimientoManual,
  type ErrorDeClave,
} from "./dominio/idempotencia-de-operacion";
export {
  decidirAnulacion,
  motivoNoAnulable,
  movimientoAnulableDe,
  type EntradaDeAnulacion,
  type ErrorDeAnulacion,
  type EspejoDeAnulacion,
  type MotivoNoAnulable,
  type MovimientoAnulable,
} from "./dominio/anulacion";
export {
  CANTIDAD_MAXIMA_DE_BILLETES,
  DENOMINACIONES_DE_BILLETES,
  decidirArqueo,
  esperadoPorLinea,
  hayDiferenciaDeArqueo,
  repiteElCierre,
  type ArqueoCalculado,
  type ArqueoComparable,
  type BilleteContado,
  type ConteoDeEfectivo,
  type EntradaDeArqueo,
  type ErrorDeArqueo,
  type LineaDeArqueo,
  type LineaEsperada,
  type LineaFaltante,
  type MovimientoParaArqueo,
  type TotalDeclarado,
} from "./dominio/arqueo";
export {
  decidirCorreccionDeMedio,
  decidirDeclaracion,
  filaVigente,
  parVigenteDelCobro,
  secuenciaSiguiente,
  type CorreccionArmada,
  type CorreccionGuardada,
  type DeclaracionArmada,
} from "./dominio/correccion";
export {
  cantidadDeLineasPorExplicar,
  conciliarJornada,
  type CierreDeCajaDelPar,
  type CorreccionParaConciliacion,
  type DeclaracionVista,
  type EntradaDeConciliacion,
  type LineaDeConciliacion,
} from "./dominio/conciliacion";
export {
  ORIGEN_DE_COBRANZA_DE_TICKET,
  cobradoPorOrigen,
  compararContraTickets,
  type CobradoDeUnOrigen,
  type CobroDeUnOrigen,
  type DiferenciaDeTicket,
  type TicketDeCobranza,
} from "./dominio/cobrado-contra-ticket";
export { CONTROLES_DE_CAJA, type DefinicionDeControl } from "./dominio/controles";
export { jornadaVencida } from "./dominio/jornada-de-caja";
export {
  LARGO_MAXIMO_DEL_IDENTIFICADOR_EXTERNO,
  LARGO_MAXIMO_DEL_NOMBRE_DE_CAJA,
  LARGO_MAXIMO_DEL_NOMBRE_DE_CUENTA,
  LARGO_MAXIMO_DEL_NOMBRE_DE_MEDIO,
  decidirAltaDeCaja,
  decidirAltaDeCuenta,
  decidirAltaDeMedio,
  decidirCambioDeEstado,
  decidirDesactivacionDeMedio,
  decidirEdicionDeCaja,
  decidirEdicionDeCuenta,
  decidirEdicionDeMedio,
  identificadorExternoValido,
  nombreDeCajaValido,
  nombreDeCuentaValido,
  nombreDeMedioValido,
  tipoDeCuentaValido,
  tipoDeMedioValido,
  type Caja,
  type CuentaDeCobro,
  type DecisionDeAlta,
  type DecisionDeCambioDeEstado,
  type DecisionDeEdicion,
  type ErrorDeAltaDeMedio,
  type ErrorDeEdicionDeMedio,
  type MedioDePago,
} from "./dominio/configuracion";
export * from "./superficie/persistencia";
export * from "./superficie/cierre-del-dia";
export { DECLARACIONES as DECLARACIONES_DE_CAJA } from "./casos-de-uso/declaraciones";
export { DECLARACIONES_DE_CONSULTAS as DECLARACIONES_DE_CONSULTAS_DE_CAJA } from "./consultas/declaraciones";
export { crearCasosDeUsoDeCaja, type CasosDeUsoDeCaja } from "./casos-de-uso/casos-de-uso";
export type { DependenciasDeCaja, TxDeCaja } from "./casos-de-uso/contrato";
export type { RubrosParaCaja } from "./casos-de-uso/rubros-para-caja";
export {
  asegurarCajaPorDefectoEnTx,
  type EntradaDeAsegurarCajaPorDefecto,
  type ErrorAlAsegurarCajaPorDefecto,
  type SalidaDeAsegurarCaja,
  type SalidaDeAsegurarCajaPorDefecto,
  type TxParaCajaPorDefecto,
} from "./casos-de-uso/caja-por-defecto";
export { ganchoDeSucursalDeCaja } from "./gancho-de-sucursal";
export type {
  EntradaDeCrearCaja,
  ErrorAlCrearCaja,
  SalidaDeCrearCaja,
} from "./casos-de-uso/crear-caja";
export type {
  EntradaDeEditarCaja,
  ErrorAlEditarCaja,
  SalidaDeEditarCaja,
} from "./casos-de-uso/editar-caja";
export type {
  EntradaDeCambiarEstadoDeCaja,
  ErrorAlDesactivarCaja,
  ErrorAlReactivarCaja,
  SalidaDeDesactivarCaja,
  SalidaDeReactivarCaja,
} from "./casos-de-uso/cambiar-estado-de-caja";
export type {
  EntradaDeCrearMedioDePago,
  ErrorAlCrearMedioDePago,
  SalidaDeCrearMedioDePago,
} from "./casos-de-uso/crear-medio-de-pago";
export type {
  EntradaDeEditarMedioDePago,
  ErrorAlEditarMedioDePago,
  SalidaDeEditarMedioDePago,
} from "./casos-de-uso/editar-medio-de-pago";
export type {
  EntradaDeCambiarEstadoDeMedioDePago,
  ErrorAlDesactivarMedioDePago,
  ErrorAlReactivarMedioDePago,
  SalidaDeDesactivarMedioDePago,
  SalidaDeReactivarMedioDePago,
} from "./casos-de-uso/cambiar-estado-de-medio-de-pago";
export type {
  EntradaDeCrearCuentaDeCobro,
  ErrorAlCrearCuentaDeCobro,
  SalidaDeCrearCuentaDeCobro,
} from "./casos-de-uso/crear-cuenta-de-cobro";
export type {
  EntradaDeEditarCuentaDeCobro,
  ErrorAlEditarCuentaDeCobro,
  SalidaDeEditarCuentaDeCobro,
} from "./casos-de-uso/editar-cuenta-de-cobro";
export type {
  EntradaDeCambiarEstadoDeCuentaDeCobro,
  ErrorAlCambiarElEstadoDeUnaCuentaDeCobro,
  SalidaDeDesactivarCuentaDeCobro,
  SalidaDeReactivarCuentaDeCobro,
} from "./casos-de-uso/cambiar-estado-de-cuenta-de-cobro";
export type {
  EntradaDeAbrirSesion,
  ErrorAlAbrirSesion,
  SalidaDeAbrirSesion,
} from "./casos-de-uso/abrir-sesion";
export type {
  EntradaDeIniciarCierre,
  ErrorAlIniciarCierre,
  SalidaDeIniciarCierre,
} from "./casos-de-uso/iniciar-cierre";
export type {
  EntradaDeCancelarCierre,
  ErrorAlCancelarCierre,
  SalidaDeCancelarCierre,
} from "./casos-de-uso/cancelar-cierre";
export type {
  EntradaDeCerrarSesion,
  ErrorAlCerrarSesion,
  LineaDeArqueoDeSalida,
  SalidaDeCerrarSesion,
} from "./casos-de-uso/cerrar-sesion";
export type {
  EntradaDeRegistrarMovimientoManual,
  ErrorAlRegistrarMovimientoManual,
  SalidaDeRegistrarMovimientoManual,
} from "./casos-de-uso/registrar-movimiento-manual";
export type {
  EntradaDeRegistrarAjuste,
  ErrorAlRegistrarAjuste,
  SalidaDeRegistrarAjuste,
} from "./casos-de-uso/registrar-ajuste";
export type {
  EntradaDeAnularMovimientoDeCaja,
  ErrorAlAnularMovimientoDeCaja,
  SalidaDeAnularMovimientoDeCaja,
} from "./casos-de-uso/anular-movimiento";
export type {
  EntradaDeDevolverDinero,
  ErrorAlDevolverDinero,
  SalidaDeDevolverDinero,
} from "./casos-de-uso/devolver-dinero";
export type {
  EntradaDeAnularDevolucion,
  ErrorAlAnularDevolucion,
  SalidaDeAnularDevolucion,
} from "./casos-de-uso/anular-devolucion";
export type {
  EntradaDeRegistrarIngresoDeDinero,
  ErrorAlRegistrarIngresoDeDinero,
  SalidaDeRegistrarIngresoDeDinero,
} from "./casos-de-uso/registrar-ingreso-de-dinero";
export type {
  EntradaDeAnularIngresoDeDinero,
  ErrorAlAnularIngresoDeDinero,
  SalidaDeAnularIngresoDeDinero,
} from "./casos-de-uso/anular-ingreso-de-dinero";
export { cajaParaVentas } from "./cobrar/caja-para-ventas";
export { cajaParaCompras } from "./egreso/caja-para-compras";
export type {
  CajaParaCompras,
  EntradaDeAnularEgresoPorOrigen,
  EntradaDeEgresoPorOrigen,
  ErrorAlAnularEgreso,
  ErrorAlEgresar,
  OrigenDeEgreso,
  SalidaDeAnularEgresoPorOrigen,
  SalidaDeEgresoPorOrigen,
} from "./egreso/contrato";
export { traducirErroresDelCobro } from "./cobrar/traducir-errores-del-cobro";
export type {
  CajaParaVentas,
  CobrosDeUnOrigen,
  EntradaDeRegistrarCobro,
  ErrorAlCobrar,
  ErrorAlConsultarCajasParaCobrar,
  ErrorAlConsultarOpcionesDeCobro,
  EstadoDeCajasParaCobrar,
  OpcionesDeCobro,
  SalidaDeRegistrarCobro,
  TxDeLecturaDeCaja,
} from "./cobrar/contrato";
export { crearConsultasDeCaja, type ConsultasDeCaja } from "./consultas/consultas";
export type { DependenciasDeConsultasDeCaja, TxDeConsultasDeCaja } from "./consultas/contrato";
export type {
  CobrosDevolublesDeUnOrigen,
  EntradaDeCobrosDevolublesDeUnOrigen,
  ErrorAlConsultarCobrosDevolubles,
} from "./consultas/cobros-devolubles-de-un-origen";
export type {
  CajaDeLista,
  CajasDeLaSucursal,
  EntradaDeListarCajas,
  ErrorAlListarCajas,
} from "./consultas/listar-cajas";
export type {
  EntradaDeListarMediosDePago,
  ErrorAlListarMediosDePago,
  MedioDeLista,
  MediosDePagoDeLaEmpresa,
} from "./consultas/listar-medios-de-pago";
export type {
  CuentaDeLista,
  CuentasDeCobroDeLaEmpresa,
  EntradaDeListarCuentasDeCobro,
  ErrorAlListarCuentasDeCobro,
} from "./consultas/listar-cuentas-de-cobro";
export type {
  EntradaDeOpcionesDeApertura,
  ErrorAlConsultarOpcionesDeApertura,
  OpcionesDeApertura,
} from "./consultas/opciones-de-apertura";
export type {
  EntradaDeResumenDeSesion,
  ErrorAlResumirSesion,
  LineaEsperadaDeSesion,
  ResumenDeSesion,
} from "./consultas/resumen-de-sesion";
export {
  MAXIMO_DE_MOVIMIENTOS_POR_PAGINA,
  type CursorDeLaLista,
  type EntradaDeMovimientosDeSesion,
  type ErrorAlListarMovimientos,
  type MovimientoDeLaSesion,
  type PaginaDeMovimientos,
} from "./consultas/movimientos-de-sesion";
export type {
  CierrePreparado,
  EntradaDePrepararCierre,
  ErrorAlPrepararCierre,
  LineaParaCerrar,
} from "./consultas/preparar-cierre";
export {
  MAXIMO_DE_SESIONES_POR_PEDIDO,
  type EntradaDeListarSesiones,
  type ErrorAlListarSesiones,
} from "./consultas/listar-sesiones";
export type {
  EntradaDeFichaDeSesion,
  ErrorAlVerLaFicha,
  FichaDeSesion,
  LineaDeArqueoDeLaFicha,
} from "./consultas/ficha-de-sesion";
export type { SesionDeConsulta } from "./consultas/comun";
export type { ErrorAlConsultarElEstadoDeLaCaja } from "./consultas/estado-de-la-caja";
export type { ErrorAlVerLaUltimaSesion } from "./consultas/ultima-sesion-de-la-caja";
