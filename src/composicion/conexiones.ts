import { crearAutenticacionDeBetterAuth } from "../adaptadores/autenticacion/autenticacion-de-better-auth";
import {
  leerClienteDeGoogle,
  leerSecretoDeAutenticacion,
} from "../adaptadores/autenticacion/configuracion";
import { PEDERNAL_CLAVE_CERTIFICADOS, crearCifradorAesGcm } from "../adaptadores/cifrado/aes-gcm";
import { crearCorreoResend } from "../adaptadores/correo/correo-resend";
import { crearAlmacenR2 } from "../adaptadores/r2/almacen-r2";
import { leerConfiguracionDeAlmacen } from "../adaptadores/r2/configuracion";
import type { AlmacenDeArchivos } from "../puertos/almacen-de-archivos";
import {
  leerConfiguracionDeCorreo,
  type ConfiguracionDeCorreo,
} from "../adaptadores/correo/configuracion";
import { crearAuditoriaDePostgres, type AuditoriaDb } from "../adaptadores/postgres/auditoria";
import {
  crearAutorizacionDeLecturaDePostgres,
  crearAutorizacionDePostgres,
  type AutorizacionDb,
} from "../adaptadores/postgres/autorizacion";
import { crearColaDePostgres, type ColaDb } from "../adaptadores/postgres/cola-de-trabajos";
import { crearConexionDeAutenticacion } from "../adaptadores/postgres/conexion-de-autenticacion";
import {
  crearLecturasDeSistema,
  type LecturasDeSistema,
} from "../adaptadores/postgres/lecturas-de-sistema";
import {
  crearNivelesDeControlDePostgres,
  type NivelesDeControlDb,
} from "../adaptadores/postgres/niveles-de-control";
import {
  PEDERNAL_CLAVE_CONTEXTO,
  leerClaveDeContexto,
} from "../adaptadores/postgres/contexto-firmado";
import { crearConfiguracionPublicaDeHost } from "../adaptadores/postgres/configuracion-publica-de-marca";
import { crearResolucionDeHost } from "../adaptadores/postgres/resolucion-de-host";
import { armarTxPublica, type TxPublicaCompleta } from "../adaptadores/postgres/vidriera-publica";
import { crearLecturasDeSesionDePostgres, type SesionDb } from "../adaptadores/postgres/sesion";
import { crearTrabajosDePostgres, type TrabajosDb } from "../adaptadores/postgres/trabajos";
import {
  crearTransaccionesPublicas,
  type TransaccionesPublicasDePostgres,
} from "../adaptadores/postgres/transacciones-publicas";
import {
  crearTransacciones,
  type ConfiguracionDeTransacciones,
  type TransaccionesDePostgres,
} from "../adaptadores/postgres/transacciones";
import {
  PEDERNAL_SECRETO_INVITACIONES,
  crearTokensHmac,
  leerSecretoDeInvitaciones,
} from "../adaptadores/tokens/tokens-hmac";
import type { TxDeCola } from "../adaptadores/trabajos/procesador";
import type { NivelesDeControl } from "../capacidades/controles/niveles";
import { crearRepositorioDeJornadas, type CierreDb } from "../modulos/cierre/publico";
import {
  crearLecturaDeSucursalBloqueada,
  crearRepositorioDeEmpresas,
  crearRepositorioDeSucursales,
  type EmpresasDb,
  type LecturaDeSucursalBloqueada,
  type RepositorioDeEmpresas,
  type RepositorioDeSucursales,
} from "../modulos/empresas/publico";
import {
  crearRepositorioDeAsignaciones,
  crearRepositorioDeInvitaciones,
  crearRepositorioDeMembresias,
  crearRepositorioDePersonas,
  crearRepositorioDeTraspasos,
  type IdentidadDb,
  type RepositorioDeAsignaciones,
  type RepositorioDeInvitaciones,
  type RepositorioDeMembresias,
  type RepositorioDePersonas,
  type RepositorioDeTraspasos,
} from "../modulos/identidad/publico";
import {
  crearLecturasDeCertificados,
  crearLecturasDeComprobantes,
  crearLecturasDeNotasDeCredito,
  type LecturasDeNotasDeCredito,
  crearRepositorioDeAccesos,
  crearRepositorioDeCertificados,
  crearRepositorioDeComprobantes,
  crearRepositorioDeDatosFiscales,
  crearRepositorioDeDomicilios,
  crearRepositorioDeEmisores,
  crearRepositorioDeIntentos,
  crearRepositorioDePuntosDeVenta,
  crearRepositorioDeReglasDeEmisor,
  crearRepositorioDeSeries,
  type FiscalDb,
  type LecturasDeComprobantes,
  type RepositorioDeAccesos,
  type RepositorioDeCertificados,
  type RepositorioDeComprobantes,
  type RepositorioDeDatosFiscales,
  type RepositorioDeDomicilios,
  type RepositorioDeEmisores,
  type RepositorioDeIntentos,
  type RepositorioDePuntosDeVenta,
  type RepositorioDeReglasDeEmisor,
  type RepositorioDeSeries,
} from "../modulos/fiscal/publico";
import {
  crearRepositorioDeTenants,
  type RepositorioDeTenants,
  type TenantsDb,
} from "../modulos/tenants/publico";
import type { Auditoria } from "../puertos/auditoria";
import type { Autenticacion, BarridoDeAutenticacion } from "../puertos/autenticacion";
import type {
  CargaDeAutorizacion,
  CargaDeAutorizacionDeLectura,
  CargaDeAutorizacionSinMemoria,
} from "../puertos/autorizacion";
import type { CifradorDeSecretos } from "../puertos/cifrado-de-secretos";
import type { Correo } from "../puertos/correo";
import type { RevocacionDeSesiones } from "../puertos/revocacion-de-sesiones";
import type { ConfiguracionPublicaDeHost, ResolucionDeHost } from "../puertos/marcas";
import type { LecturasDeSesion } from "../puertos/sesion";
import type { Tokens } from "../puertos/tokens";
import type { TrabajosReencolables } from "../puertos/trabajos";
import {
  entornoDelProceso,
  registrandoFallosDeEntorno,
  valoresDeLaPieza,
  type FuenteDeEntorno,
  type Pieza,
  type ValoresDeLaPieza,
} from "./entorno";
import { leerClaveDeCertificados } from "./clave-de-certificados";
import { perezoso } from "./perezoso";
import {
  crearRepositorioDeDevolucionesSinNota,
  type CajaDb,
  type FacturacionDeLaCobranza,
  type RepositorioDeDevolucionesSinNota,
} from "../modulos/caja/publico";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { armarFacturacionDeLaCobranza } from "./facturacion-de-la-cobranza";
import { armarPiezasDeCajaEnTx, type PiezasDeCajaEnTx } from "./tx-de-caja";
import { crearMarcaDeImpresion, type MarcaDeImpresion } from "./marca-de-impresion";
import { armarPiezasDeModulosEnTx, type PiezasDeModulosEnTx } from "./tx-de-modulos";

/**
 * Las piezas que necesitan entorno: transacciones por puerta, tokens y correo. Cada una se arma la
 * PRIMERA vez que se pide (`perezoso`) y entonces valida sus variables; importar este archivo o
 * llamar a `armarConexiones` no lee nada (P-12). Una sola instancia por pieza: la web y los trabajos
 * comparten las mismas conexiones.
 */

/**
 * Lo que recibe el trabajo de una transacción de la puerta de la aplicación (operación, invitación
 * y sesión, rol `pedernal_app`): todos los repositorios y puertos que piden los casos de uso y las
 * consultas de empresas e identidad. Cada caso de uso declara solo lo que usa (su `Tx` angosta), y este
 * tipo los contiene a todos.
 *
 * Es la `Tx` COMPUESTA (conciliación §3.3): los repositorios de varios módulos se arman sobre la MISMA transacción, así una operación que
 * cruza módulos (cobrar) es atómica con un solo `ejecutar`; un puerto `*EnTx` de otro módulo recibe esta misma `Tx`, nunca abre una propia. Cada módulo suma sus repositorios acá (los de caja, en `tx-de-caja.ts`, y los de catálogo, ventas y stock, en `tx-de-modulos.ts`, por el tope de líneas); `tipos-tx.test.ts` lo comprueba.
 */
export type TxDeApp = PiezasDeModulosEnTx &
  Readonly<{
    tenants: RepositorioDeTenants;
    empresas: RepositorioDeEmpresas;
    sucursales: RepositorioDeSucursales;
    jornadas: ReturnType<typeof crearRepositorioDeJornadas>;
    /** La sucursal leída con `FOR SHARE`: dar de alta un punto de venta exige que siga abierta (el cierre concurrente espera). */
    sucursalBloqueada: LecturaDeSucursalBloqueada;
    personas: RepositorioDePersonas;
    membresias: RepositorioDeMembresias;
    asignaciones: RepositorioDeAsignaciones;
    invitaciones: RepositorioDeInvitaciones;
    traspasos: RepositorioDeTraspasos;
    /** Encola, y mira lo encolado (la validación de un comprobante se reencola con su número de intento). */
    trabajos: TrabajosReencolables;
    auditoria: Auditoria;
    autorizacion: CargaDeAutorizacion;
    /** Fiscal (H7): emisores, domicilios, datos fiscales, puntos de venta y series, comprobantes e intentos de ARCA. */
    emisores: RepositorioDeEmisores;
    domicilios: RepositorioDeDomicilios;
    datosFiscales: RepositorioDeDatosFiscales;
    reglasDeEmisor: RepositorioDeReglasDeEmisor;
    puntosDeVenta: RepositorioDePuntosDeVenta;
    series: RepositorioDeSeries;
    comprobantes: RepositorioDeComprobantes;
    intentos: RepositorioDeIntentos;
    /** Las lecturas del listado y del detalle de comprobantes (solo `select`). */
    lecturas: LecturasDeComprobantes;
    /** C2 (dueño, 17/12/2026): las devoluciones hechas sin la nota de crédito de un ticket facturado (solo inserción). */
    devolucionesSinNota: RepositorioDeDevolucionesSinNota;
    /** C2/C1: si el ticket de una cobranza está facturado y cuánto tiene acreditado en firme sin lo ya asignado a la cuenta del cliente (ventas + fiscal + cuenta corriente). Vive acá y no en `tx-de-caja.ts` para que las pruebas de caja no carguen fiscal entero. */
    facturacionDeLaCobranza: (
      empresa: EmpresaId,
      cobranzaId: string,
    ) => Promise<FacturacionDeLaCobranza | null>;
    /** C1: las notas de crédito para aplicarlas a la cuenta del cliente (solo `select`). */
    lecturasDeNotasDeCredito: LecturasDeNotasDeCredito;
    /** Qué certificado cuenta hoy de un emisor en cada ambiente (D-42): solo `select`, sin columnas cifradas. */
    lecturasDeCertificados: ReturnType<typeof crearLecturasDeCertificados>;
    /** Certificados de ARCA y su ticket de acceso (columnas cifradas: solo las ve quien descifra, F7/F8). */
    certificados: RepositorioDeCertificados;
    accesos: RepositorioDeAccesos;
    /**
     * La marca con que se imprime un comprobante (solo la pide `modeloDeImpresion`): el logo de la carta de su sucursal y nada más (D-112, DEC-FIS-052);
     * ver `marca-de-impresion.ts`.
     */
    marca: MarcaDeImpresion;
    /** El nivel vigente de cada control (permitir, avisar, bloquear), leído en la misma transacción. */
    niveles: NivelesDeControl;
    /** Lo que lee la puerta `SESION` (la persona del usuario y sus empresas). */
    sesion: LecturasDeSesion;
  }> &
  PiezasDeCajaEnTx;

export type Conexiones = Readonly<{
  /** Puertas `OPERATIVO`, `INVITACION` y `SESION` (`PEDERNAL_DB_APP`). */
  transaccionesDeApp: () => TransaccionesDePostgres<TxDeApp>;
  /** Puerta `TRABAJOS` (`PEDERNAL_DB_TRABAJOS`): solo la cola. */
  transaccionesDeTrabajos: () => TransaccionesDePostgres<TxDeCola>;
  /** Puerta pública (`PEDERNAL_DB_PUBLICO`, rol `pedernal_publico`): solo lectura, sin sesión ni contexto. */
  transaccionesPublicas: () => TransaccionesPublicasDePostgres<TxPublicaCompleta>;
  /** Resolución de un host a su dueño y su marca, sobre la puerta pública. */
  resolucionDeHost: () => ResolucionDeHost;
  /** Cómo se pinta la marca de un host (nombre, tema y host canónico), sobre la misma puerta pública. */
  configuracionPublicaDeHost: () => ConfiguracionPublicaDeHost;
  /** Ingreso con Google y sesión por host (Better Auth, rol `pedernal_autenticacion`): `PEDERNAL_DB_AUTENTICACION`, el secreto de la app y el cliente de Google. */
  autenticacion: () => Autenticacion;
  /** Barrido de sesiones y verificaciones vencidas (lo llama el cron de trabajos): solo `PEDERNAL_DB_AUTENTICACION`. */
  barridoDeAutenticacion: () => BarridoDeAutenticacion;
  /** Revocar las sesiones de un usuario (el trabajo `revocar_sesiones`): solo `PEDERNAL_DB_AUTENTICACION`. */
  revocacionDeSesiones: () => RevocacionDeSesiones;
  tokens: () => Tokens;
  /**
   * Cifra y descifra las claves privadas de los certificados de ARCA y los tickets de acceso (AES-256-GCM con la
   * clave maestra `PEDERNAL_CLAVE_CERTIFICADOS`). Solo la pide lo fiscal: lanza `ErrorDeEntorno` si falta o no sirve.
   */
  cifradorDeCertificados: () => CifradorDeSecretos;
  /** Origen y marca del mail (el respaldo hasta que exista M7) y la clave del proveedor. */
  configuracionDeCorreo: () => ConfiguracionDeCorreo;
  correo: () => Correo;
  /** El almacén de archivos (R2) de los adjuntos de Compras: se arma la primera vez que se usa y falla cerrado si faltan sus variables. */
  almacenDeArchivos: () => AlmacenDeArchivos;
  /** `SELECT 1` y la última migración aplicada, con el rol de la aplicación (`PEDERNAL_DB_APP`), sin contexto firmado (W6). */
  lecturasDeSistema: () => LecturasDeSistema;
  /** El valor de `CRON_SECRET` (W6): lanza `ErrorDeEntorno` si falta o es demasiado corto. */
  secretoDeCron: () => string;
}>;

export type OpcionesDeConexiones = Readonly<{
  /** Solo la carga de la carta: el login efímero con el que entra la puerta de la aplicación. */
  rolDeSesionDeLaApp?: string;
  /** De dónde se leen las variables; por defecto, el entorno del proceso. Se evalúa en cada armado. */
  fuente?: () => FuenteDeEntorno;
  /** Registro del servidor: recibe el detalle (con NOMBRES, nunca valores) de un fallo de entorno. */
  registrar?: (detalle: string) => void;
  /** Registro del servidor para lo que cuenta la librería de ingreso (con detalle: nunca sale en una respuesta). */
  registrarDeIngreso?: (detalle: string) => void;
}>;

/**
 * Lo que recibe el trabajo de una transacción de la puerta de la aplicación, con la carga de autorización que le toca: la que lee cada vez
 * (escritura) o la que resuelve una vez lo que se repite (solo lectura). Es el ÚNICO lugar que arma `TxDeApp`.
 */
type ConexionDeTx = Parameters<ConfiguracionDeTransacciones<TxDeApp>["armar"]>[0];

/** Escritura: solo acepta la carga que lee cada vez; la que memoriza no entra acá (`tsc` falla). */
const armarTxDeEscritura = (db: ConexionDeTx, a: CargaDeAutorizacionSinMemoria): TxDeApp =>
  armarTx(db, a);
/** Lectura: solo acepta la carga que resuelve una vez lo que se repite. */
const armarTxDeLectura = (db: ConexionDeTx, a: CargaDeAutorizacionDeLectura): TxDeApp =>
  armarTx(db, a);

function armarTx(db: ConexionDeTx, autorizacion: CargaDeAutorizacion): TxDeApp {
  const piezasDeModulos = armarPiezasDeModulosEnTx(db);
  return {
    tenants: crearRepositorioDeTenants(db.withTables<TenantsDb>()),
    empresas: crearRepositorioDeEmpresas(db.withTables<EmpresasDb>()),
    sucursales: crearRepositorioDeSucursales(db.withTables<EmpresasDb>()),
    jornadas: crearRepositorioDeJornadas(db.withTables<CierreDb>()),
    sucursalBloqueada: crearLecturaDeSucursalBloqueada(db.withTables<EmpresasDb>()),
    ...armarPiezasDeCajaEnTx(db),
    personas: crearRepositorioDePersonas(db.withTables<IdentidadDb>()),
    membresias: crearRepositorioDeMembresias(db.withTables<IdentidadDb>()),
    asignaciones: crearRepositorioDeAsignaciones(db.withTables<IdentidadDb>()),
    invitaciones: crearRepositorioDeInvitaciones(db.withTables<IdentidadDb>()),
    traspasos: crearRepositorioDeTraspasos(db.withTables<IdentidadDb>()),
    trabajos: crearTrabajosDePostgres(db.withTables<TrabajosDb>()),
    auditoria: crearAuditoriaDePostgres(db.withTables<AuditoriaDb>()),
    autorizacion,
    // Fiscal sobre la MISMA conexión de la transacción (una operación que cruza módulos es atómica).
    emisores: crearRepositorioDeEmisores(db.withTables<FiscalDb>()),
    domicilios: crearRepositorioDeDomicilios(db.withTables<FiscalDb>()),
    datosFiscales: crearRepositorioDeDatosFiscales(db.withTables<FiscalDb>()),
    reglasDeEmisor: crearRepositorioDeReglasDeEmisor(db.withTables<FiscalDb>()),
    puntosDeVenta: crearRepositorioDePuntosDeVenta(db.withTables<FiscalDb>()),
    series: crearRepositorioDeSeries(db.withTables<FiscalDb>()),
    comprobantes: crearRepositorioDeComprobantes(db.withTables<FiscalDb>()),
    intentos: crearRepositorioDeIntentos(db.withTables<FiscalDb>()),
    lecturas: crearLecturasDeComprobantes(db.withTables<FiscalDb>()),
    lecturasDeNotasDeCredito: crearLecturasDeNotasDeCredito(db.withTables<FiscalDb>()),
    devolucionesSinNota: crearRepositorioDeDevolucionesSinNota(db.withTables<CajaDb>()),
    facturacionDeLaCobranza: armarFacturacionDeLaCobranza(db),
    lecturasDeCertificados: crearLecturasDeCertificados(db.withTables<FiscalDb>()),
    certificados: crearRepositorioDeCertificados(db.withTables<FiscalDb>()),
    accesos: crearRepositorioDeAccesos(db.withTables<FiscalDb>()),
    marca: crearMarcaDeImpresion(piezasDeModulos),
    ...piezasDeModulos,
    niveles: crearNivelesDeControlDePostgres(db.withTables<NivelesDeControlDb>()),
    sesion: crearLecturasDeSesionDePostgres(db.withTables<SesionDb>()),
  };
}

export function armarConexiones(opciones: OpcionesDeConexiones = {}): Conexiones {
  const fuente = opciones.fuente ?? entornoDelProceso;
  const registrar = opciones.registrar ?? (() => undefined);
  const registrarDeIngreso = opciones.registrarDeIngreso ?? registrar;

  /** Valida las variables de la pieza y arma; cualquier fallo de entorno se registra y falla cerrado. */
  const armarPieza = <P extends Pieza, T>(
    pieza: P,
    armar: (valores: ValoresDeLaPieza<P>) => T,
  ): (() => T) =>
    perezoso(() =>
      registrandoFallosDeEntorno(registrar, () => armar(valoresDeLaPieza(fuente(), pieza))),
    );

  const configuracionDeCorreo = armarPieza("correo", (valores) =>
    leerConfiguracionDeCorreo(valores),
  );
  const configuracionDeAlmacen = armarPieza("almacen-de-archivos", (valores) =>
    leerConfiguracionDeAlmacen(valores),
  );
  const transaccionesPublicas = armarPieza("transacciones-publicas", (valores) =>
    crearTransaccionesPublicas<TxPublicaCompleta>({
      url: valores.PEDERNAL_DB_PUBLICO,
      armar: armarTxPublica,
    }),
  );

  const conexionDeAutenticacion = armarPieza("conexion-de-autenticacion", (valores) =>
    crearConexionDeAutenticacion({
      url: valores.PEDERNAL_DB_AUTENTICACION,
      alCortarseUnaConexionOciosa: (error) =>
        registrarDeIngreso(`conexión ociosa de autenticación cortada: ${error.message}`),
    }),
  );

  return {
    transaccionesDeApp: armarPieza("transacciones-app", (valores) =>
      crearTransacciones<TxDeApp>({
        urls: { OPERATIVO: valores.PEDERNAL_DB_APP },
        clave: leerClaveDeContexto(valores[PEDERNAL_CLAVE_CONTEXTO]),
        rolDeSesion: opciones.rolDeSesionDeLaApp,
        armar: (db) =>
          armarTxDeEscritura(db, crearAutorizacionDePostgres(db.withTables<AutorizacionDb>())),
        // En lectura, los permisos se resuelven una vez por transacción (o por pedido, con `conLecturasCompartidas`); al escribir, la
        // fábrica no tiene cómo memorizar.
        armarDeLectura: (db) =>
          armarTxDeLectura(
            db,
            crearAutorizacionDeLecturaDePostgres(db.withTables<AutorizacionDb>()),
          ),
      }),
    ),
    transaccionesDeTrabajos: armarPieza("transacciones-trabajos", (valores) =>
      crearTransacciones<TxDeCola>({
        urls: { TRABAJOS: valores.PEDERNAL_DB_TRABAJOS },
        clave: leerClaveDeContexto(valores[PEDERNAL_CLAVE_CONTEXTO]),
        armar: (db) => ({ cola: crearColaDePostgres(db.withTables<ColaDb>()) }),
      }),
    ),
    transaccionesPublicas,
    resolucionDeHost: perezoso(() => crearResolucionDeHost(transaccionesPublicas())),
    configuracionPublicaDeHost: perezoso(() =>
      crearConfiguracionPublicaDeHost(transaccionesPublicas()),
    ),
    autenticacion: armarPieza("autenticacion", (valores) =>
      crearAutenticacionDeBetterAuth({
        db: conexionDeAutenticacion().db,
        secreto: leerSecretoDeAutenticacion(valores.PEDERNAL_AUTH_SECRETO_EMPRESA),
        google: leerClienteDeGoogle(valores.GOOGLE_CLIENT_ID, valores.GOOGLE_CLIENT_SECRET),
        registrar: registrarDeIngreso,
      }),
    ),
    barridoDeAutenticacion: () => conexionDeAutenticacion().barrido,
    revocacionDeSesiones: () => conexionDeAutenticacion().revocacion,
    tokens: armarPieza("tokens", (valores) =>
      crearTokensHmac(leerSecretoDeInvitaciones(valores[PEDERNAL_SECRETO_INVITACIONES])),
    ),
    cifradorDeCertificados: armarPieza("cifrador-de-certificados", (valores) =>
      crearCifradorAesGcm({
        activa: leerClaveDeCertificados(
          valores[PEDERNAL_CLAVE_CERTIFICADOS],
          valores[PEDERNAL_CLAVE_CONTEXTO],
        ),
      }),
    ),
    configuracionDeCorreo,
    correo: perezoso(() => crearCorreoResend({ configuracion: configuracionDeCorreo() })),
    almacenDeArchivos: perezoso(() =>
      crearAlmacenR2({
        configuracion: configuracionDeAlmacen(),
        reloj: () => new Date(),
      }),
    ),
    lecturasDeSistema: armarPieza("esquema", (valores) =>
      crearLecturasDeSistema({
        url: valores.PEDERNAL_DB_APP,
        alCortarseUnaConexionOciosa: (error) =>
          registrar(`conexión ociosa de la aplicación cortada: ${error.message}`),
      }),
    ),
    secretoDeCron: () =>
      registrandoFallosDeEntorno(registrar, () => valoresDeLaPieza(fuente(), "cron").CRON_SECRET),
  };
}
