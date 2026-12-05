import type { ContextoOperativo } from "../../../contexto/contexto";
import type { CondicionDeIvaDeLaEmpresa } from "../dominio/comprobante";
import type { SalidaParaMarcar } from "../dominio/marca-de-salida";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { Transacciones } from "../../../puertos/transacciones";
import type { RepositorioDePresentaciones, RepositorioDeProductos } from "../../catalogo/publico";
import type { RepositoriosDeClientes } from "../../clientes/publico";
import type { PuertosDeStock, TxDeStock } from "../../stock/publico";
import type { RepositoriosDeCompras } from "../persistencia/repositorios-de-compras";

/**
 * Lo que recibe el trabajo de una transacción de compras (ADR-004): los repositorios de compras, el directorio de partes (los proveedores son partes) y todo lo de
 * stock (sucursal, auditoría, autorización, estado de la empresa y los repositorios con que stock registra la entrada: la compra y su entrada de stock son UNA
 * transacción). La composición lo arma sobre la conexión de la transacción.
 */
export type TxDeCompras = TxDeStock &
  RepositoriosDeCompras &
  RepositoriosDeClientes &
  /** Las presentaciones son del catálogo (X5): compras las lee por su repositorio, nunca por SQL a la tabla. */
  Readonly<{ presentacionesDeProducto: RepositorioDePresentaciones }>;

/** Los motivos por los que caja no deja sacar o devolver el efectivo de un pago (los que caja distingue, traducidos a los códigos de compras). */
export type CodigoDeEgresoDeCaja =
  | "CAJA_NO_ENCONTRADA"
  | "CAJA_INACTIVA"
  | "CAJA_DE_OTRA_SUCURSAL"
  | "SIN_SESION_ABIERTA"
  | "CAJA_EN_CIERRE"
  | "JORNADA_DE_CAJA_NO_ABIERTA"
  | "EGRESO_DE_CAJA_RECHAZADO"
  | "EGRESO_DE_CAJA_NO_ANULABLE"
  | "CLAVE_REUTILIZADA"
  | "SIN_PERMISO";

export type CodigoDelLibroDeProveedores =
  | "LIBRO_DE_SALDOS_RECHAZADO"
  | "ASIENTO_DE_LA_FACTURA_NO_ENCONTRADO"
  | "ASIENTO_DEL_PAGO_NO_ENCONTRADO"
  | "ASIENTO_DE_LA_NOTA_NO_ENCONTRADO"
  | "CLAVE_REUTILIZADA"
  | "SIN_PERMISO"
  | "IMPUTACIONES_EXCEDEN_LO_CANCELADO"
  | "ANTICIPO_APLICADO"
  | "APLICACION_EXCEDE_LO_DISPONIBLE"
  | "IMPORTE_DE_APLICACION_INVALIDO"
  | "MOTIVO_REQUERIDO"
  | "AJUSTE_NO_ENCONTRADO"
  | "AJUSTE_YA_ANULADO";

/**
 * El puerto del libro de saldos que declara compras y IMPLEMENTA la composición con `saldos_de_partes` (L1: compras no importa el libro). Corre en la transacción de la factura y NO autoriza
 * (el permiso es el de la acción de compras). `registrarCargo` deja el asiento de la factura (el proveedor es la parte; `total` y los importes del reparto son texto decimal en pesos y el reparto suma el
 * total); repetido con el mismo comprobante devuelve el asiento hecho. `anularCargo` lo espeja: sin asiento falla cerrado (`ASIENTO_DE_LA_FACTURA_NO_ENCONTRADO`).
 */
export type LibroDeProveedores = Readonly<{
  registrarCargo(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      comprobanteId: string;
      proveedorId: string;
      total: string;
      venceEl: string | null;
      reparto: readonly Readonly<{ sucursalId: string | null; importe: string }>[];
      hechoEn: Date;
    }>,
  ): Promise<
    Resultado<Readonly<{ asientoId: string; yaExistia: boolean }>, CodigoDelLibroDeProveedores>
  >;
  anularCargo(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ comprobanteId: string }>,
  ): Promise<
    Resultado<Readonly<{ asientoId: string; yaExistia: boolean }>, CodigoDelLibroDeProveedores>
  >;
  /**
   * El pago de la factura (L2): un asiento de pago por `importe` (texto decimal en pesos: el que se guardó en el pago, nunca recalculado) con la parte y la distribución por centro de costo del cargo de la factura,
   * imputado contra ese cargo. Sin cargo (una factura anterior al libro) o con un importe que no es el del cargo, falla cerrado. Repetido con el mismo pago devuelve lo hecho.
   */
  registrarPago(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ pagoId: string; comprobanteId: string; importe: string; hechoEn: Date }>,
  ): Promise<
    Resultado<Readonly<{ asientoId: string; yaExistia: boolean }>, CodigoDelLibroDeProveedores>
  >;
  /**
   * La nota de crédito (L3a): un asiento de nota (resta) por `importe` a nombre del proveedor de la factura, repartido por centro de costo contra lo PENDIENTE del cargo, imputado contra el cargo hasta lo que quede
   * pendiente (lo que sobre queda como saldo a favor de la empresa). Sin cargo (factura anterior al libro) falla cerrado. Repetido con la misma nota devuelve lo hecho.
   */
  registrarNotaDeCredito(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ notaId: string; facturaId: string; importe: string; hechoEn: Date }>,
  ): Promise<
    Resultado<Readonly<{ asientoId: string; yaExistia: boolean }>, CodigoDelLibroDeProveedores>
  >;
  /** El espejo de la nota de crédito (deshace su imputación): sin asiento (una nota anterior al libro) falla cerrado (`ASIENTO_DE_LA_NOTA_NO_ENCONTRADO`). */
  anularNotaDeCredito(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ notaId: string }>,
  ): Promise<
    Resultado<Readonly<{ asientoId: string; yaExistia: boolean }>, CodigoDelLibroDeProveedores>
  >;
  /**
   * La nota de débito (L3a, la usa NOTAS-1): un cargo SUELTO del proveedor (suma, sin imputar: se paga aparte), con la distribución por sucursal de la factura vinculada si hay y tiene cargo, o «sin centro de costo».
   * Repetido con la misma nota devuelve lo hecho.
   */
  registrarNotaDeDebito(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      notaId: string;
      proveedorId: string;
      facturaId: string | null;
      importe: string;
      hechoEn: Date;
    }>,
  ): Promise<
    Resultado<Readonly<{ asientoId: string; yaExistia: boolean }>, CodigoDelLibroDeProveedores>
  >;
  anularNotaDeDebito(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ notaId: string }>,
  ): Promise<
    Resultado<Readonly<{ asientoId: string; yaExistia: boolean }>, CodigoDelLibroDeProveedores>
  >;
  /**
   * Los cargos de comprobantes (facturas, gastos y notas de débito) del proveedor con algo pendiente, en el orden de «lo más antiguo» (vencimiento, antigüedad, id). Es una LECTURA sin bloqueo: sirve para saber QUÉ comprobantes
   * bloquear antes de escribir (el pago a cuenta los bloquea por id ascendente); lo pendiente que cuenta se vuelve a leer bajo bloqueo dentro de `registrarPagoACuenta`.
   */
  cargosAbiertosDelProveedor(
    tx: TxDeCompras | TxDeConsultasDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ proveedorId: string }>,
  ): Promise<
    Resultado<
      readonly Readonly<{ comprobanteId: string; pendiente: string }>[],
      CodigoDelLibroDeProveedores
    >
  >;
  /**
   * El pago a cuenta o el anticipo (CP-2a): deja los asientos del pago (ver `pago-a-cuenta.ts`) a nombre del proveedor y los imputa contra los cargos de las facturas, hasta lo pendiente de cada una LEÍDO BAJO BLOQUEO (el tope lo
   * impone la base): `imputaciones` son las facturas pedidas con su importe; `null` es «lo más antiguo» y lo calcula el servidor entre `comprobantesBloqueados` (los que el caso de uso ya bloqueó). Lo que no se imputa queda como
   * saldo a favor. Un anticipo no imputa a nada. Las claves salen del pago: repetir devuelve lo hecho. Falla cerrado sin cargo (`ASIENTO_DE_LA_FACTURA_NO_ENCONTRADO`) o si se pide imputar más de lo cancelado.
   */
  registrarPagoACuenta(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      pagoId: string;
      proveedorId: string;
      tipo: "PAGO" | "ANTICIPO";
      /** Texto decimal en pesos: lo transferido (la suma de los medios). */
      transferido: string;
      /** Los importes de las retenciones, en el orden de su número (1, 2, 3…). */
      retenciones: readonly string[];
      imputaciones: readonly Readonly<{ comprobanteId: string; importe: string }>[] | null;
      comprobantesBloqueados: readonly string[];
      /** Las sucursales de un anticipo (D3): sin ninguna, «sin sucursal». */
      sucursalIds: readonly string[];
      /** El reparto a mano del anticipo (porcentaje por sucursal); `null` = partes iguales entre `sucursalIds`. */
      porcentajes: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[] | null;
      hechoEn: Date;
    }>,
  ): Promise<
    Resultado<
      Readonly<{
        imputado: readonly Readonly<{ comprobanteId: string; importe: string }>[];
        excedente: string;
      }>,
      CodigoDelLibroDeProveedores
    >
  >;
  /**
   * El espejo de todos los asientos de un pago a cuenta (el pago, su excedente y cada retención), con lo que habían imputado al pagar deshecho. Un asiento con una aplicación posterior (un saldo a favor ya aplicado a otra
   * factura) frena con `ANTICIPO_APLICADO`: primero se deshace esa aplicación. Sin los asientos falla cerrado (`ASIENTO_DEL_PAGO_NO_ENCONTRADO`).
   */
  anularPagoACuenta(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ pagoId: string; retenciones: readonly number[] }>,
  ): Promise<Resultado<null, CodigoDelLibroDeProveedores>>;
  /** Los centros de costo (sucursales; `null` = «sin sucursal») de los asientos de un pago a cuenta: de ellos sale el alcance que hace falta para operarlo. */
  centrosDeCostoDelPagoACuenta(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    /** Con `soloRetencion`, solo el asiento de esa retención (anular una retención sola no mira el resto del pago). */
    entrada: Readonly<{ pagoId: string; retenciones: readonly number[]; soloRetencion?: boolean }>,
  ): Promise<Resultado<readonly (string | null)[], CodigoDelLibroDeProveedores>>;
  /** Los pagos a cuenta VIGENTES (con algo imputado) contra el cargo del comprobante: lo que impide pagarlo por el atajo de la factura completa o anularlo. Vacío si ninguno. */
  pagosACuentaImputadosAlComprobante(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ comprobanteId: string }>,
  ): Promise<Resultado<readonly string[], CodigoDelLibroDeProveedores>>;
  /** Los comprobantes contra los que el pago a cuenta imputó lo que pagó (por id ascendente): para bloquearlos antes de anularlo. */
  comprobantesImputadosPorElPagoACuenta(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ pagoId: string; retenciones: readonly number[]; soloRetencion?: boolean }>,
  ): Promise<Resultado<readonly string[], CodigoDelLibroDeProveedores>>;
  /**
   * Aplicar un saldo a favor del pago (su crédito, el excedente o una retención abierta) contra el cargo de una factura o un gasto (CP-2a-2; D6: lo elige una persona). Toma `importe` de los asientos abiertos del pago en orden;
   * no pasa de lo que queda abierto ni de lo pendiente del cargo (la base lo impone igual). Las claves salen de `clave`: repetir devuelve lo hecho (`yaExistia`), y la misma clave con otra cosa es `CLAVE_REUTILIZADA`.
   */
  aplicarAnticipo(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      clave: string;
      pagoId: string;
      retenciones: readonly number[];
      comprobanteId: string;
      importe: string;
      /** Solo mira si la clave ya hizo algo (`yaExistia`) o es reutilizada, sin escribir: el caso de uso lo pregunta ANTES de mirar el estado actual, para que repetir devuelva siempre lo hecho. */
      soloRepeticion?: boolean;
    }>,
  ): Promise<Resultado<Readonly<{ yaExistia: boolean }>, CodigoDelLibroDeProveedores>>;
  /** Deshace lo aplicado de ese pago contra ese cargo (`importe: null` es todo lo aplicado); lo que el pago imputó AL PAGAR no se toca (se deshace anulando el pago). Repetir devuelve lo hecho. */
  deshacerAplicacion(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      clave: string;
      pagoId: string;
      retenciones: readonly number[];
      comprobanteId: string;
      importe: string | null;
      /** Lo mismo que en `aplicarAnticipo`. */
      soloRepeticion?: boolean;
    }>,
  ): Promise<Resultado<Readonly<{ yaExistia: boolean }>, CodigoDelLibroDeProveedores>>;
  /** El espejo del asiento de UNA retención (deshace antes lo que había imputado: la deuda sube); con una aplicación posterior frena con `ANTICIPO_APLICADO`. Repetir devuelve lo hecho. */
  anularRetencionDelPago(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ clave: string; pagoId: string; numero: number; soloRepeticion?: boolean }>,
  ): Promise<Resultado<Readonly<{ yaExistia: boolean }>, CodigoDelLibroDeProveedores>>;
  /** Lo que quedó como saldo a favor cuando se hizo el pago (lo no imputado al pagar de sus asientos de crédito y de retención, en pesos): el «excedente» original, para devolverlo igual al repetir el pedido. */
  excedenteDelPagoACuenta(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ pagoId: string; retenciones: readonly number[] }>,
  ): Promise<Resultado<string, CodigoDelLibroDeProveedores>>;
  /** Lo aplicado de cada pago a cuenta pedido contra el cargo de UN comprobante, en pesos (lectura; solo sale lo que tiene algo aplicado). Lo que el pago imputó AL PAGAR no cuenta. */
  aplicacionesAlComprobante(
    tx: TxDeCompras | TxDeConsultasDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      comprobanteId: string;
      pagos: readonly Readonly<{ pagoId: string; retenciones: readonly number[] }>[];
    }>,
  ): Promise<
    Resultado<
      readonly Readonly<{ pagoId: string; aplicado: string }>[],
      CodigoDelLibroDeProveedores
    >
  >;
  /** Los saldos a favor ABIERTOS del proveedor que salen de un pago a cuenta (lectura; sirve también a las consultas). */
  creditosAbiertosDelProveedor(
    tx: TxDeCompras | TxDeConsultasDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ proveedorId: string }>,
  ): Promise<
    Resultado<
      readonly Readonly<{
        pagoId: string;
        orden: number;
        clase: string;
        /** Texto decimal en pesos (positivo). */
        importe: string;
        aplicado: string;
        pendiente: string;
      }>[],
      CodigoDelLibroDeProveedores
    >
  >;
  /**
   * El ajuste manual del saldo (CP-5): un asiento `AJUSTE_DE_SALDO` a nombre del proveedor, «Debemos más» (+) o «Debemos menos» (−) por `importe` (texto decimal en pesos, positivo), con el motivo en el detalle, sin imputar a ninguna
   * factura y repartido por sucursal con `porcentajes` (la regla del gasto; `null` = «sin sucursal»). El asiento y la clave salen de `clave`: repetir el mismo pedido devuelve lo hecho (`yaExistia`) y la misma clave con otro contenido es
   * `CLAVE_REUTILIZADA`. Con `soloRepeticion` solo mira si la clave ya hizo algo (`asientoId` y `yaExistia`) o es reutilizada, sin escribir: el caso de uso lo pregunta ANTES de mirar el estado de hoy, para que repetir devuelva siempre lo hecho.
   */
  registrarAjusteDeSaldo(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      clave: string;
      proveedorId: string;
      direccion: "DEBEMOS_MAS" | "DEBEMOS_MENOS";
      importe: string;
      motivo: string;
      porcentajes: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[] | null;
      hechoEn: Date;
      soloRepeticion?: boolean;
    }>,
  ): Promise<
    Resultado<
      Readonly<{ asientoId: string | null; yaExistia: boolean }>,
      CodigoDelLibroDeProveedores
    >
  >;
  /**
   * El espejo de un ajuste (nada se borra): el asiento nuevo que lo anula, con el motivo en su detalle. Un asiento que no es un ajuste de saldo de proveedor de la empresa es `AJUSTE_NO_ENCONTRADO`; uno ya anulado, `AJUSTE_YA_ANULADO`
   * (y, a la vez, uno solo: lo impone la base). La clave del espejo sale de `clave`: repetir el mismo pedido devuelve lo hecho (`yaExistia`) y la misma clave con otro contenido es `CLAVE_REUTILIZADA`.
   */
  anularAjusteDeSaldo(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ clave: string; ajusteId: string; motivo: string }>,
  ): Promise<
    Resultado<
      Readonly<{ asientoId: string; proveedorId: string; yaExistia: boolean }>,
      CodigoDelLibroDeProveedores
    >
  >;
  /** El espejo del asiento del pago (deshace su imputación): sin asiento (un pago anterior al libro) falla cerrado (`ASIENTO_DEL_PAGO_NO_ENCONTRADO`). */
  anularPago(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ pagoId: string }>,
  ): Promise<
    Resultado<Readonly<{ asientoId: string; yaExistia: boolean }>, CodigoDelLibroDeProveedores>
  >;
}>;

/**
 * El puerto de egreso de efectivo que declara compras y IMPLEMENTA la composición con caja (E9 T10b, D-E9-7: compras no importa caja). Corre en la transacción del
 * pago y NO autoriza (el permiso es el de la acción de compras que paga o anula el pago). `registrar` saca el importe de la caja abierta indicada; `anular` devuelve
 * lo sacado con un registro nuevo (`anulacionId: null` si el pago no había salido de la caja). Sin sesión abierta falla cerrado con su código: se puede pagar por otro medio.
 */
export type EgresoDeCaja = Readonly<{
  registrar(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      cajaId: string;
      /**
       * La sucursal en la que se espera la caja (una caja de otra se rechaza). `null` SOLO para un GASTO (GS-3): no tiene una sucursal única, la plata sale de una caja de una sucursal dentro del alcance de quien
       * paga (no necesariamente una de las imputadas) y la composición toma la sucursal de la propia caja y la exige dentro de ese alcance.
       */
      sucursalId: string | null;
      pagoId: string;
      /** Texto decimal en pesos (`"2420.00"`). */
      importe: string;
      motivo: string;
    }>,
  ): Promise<
    Resultado<Readonly<{ movimientoId: string; yaExistia: boolean }>, CodigoDeEgresoDeCaja>
  >;
  anular(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
    /** Con `cajaId` (la del pago a cuenta) se exige que esa caja esté dentro del alcance de quien anula, como al sacar el efectivo; sin él (el atajo de la factura completa), como siempre. */
    entrada: Readonly<{ pagoId: string; motivo: string; cajaId?: string }>,
  ): Promise<Resultado<Readonly<{ anulacionId: string | null }>, CodigoDeEgresoDeCaja>>;
}>;

/** Las salidas de Caja con rubro que compras lee para marcarlas contra un gasto (GS-MARCA): la composición lo implementa con caja. Solo lecturas, sin nombres de terceros y sin autorizar. */
export type SalidasParaCompras = Readonly<{
  /** Las NO anuladas de ese importe exacto, de esas sucursales y a lo sumo `dias` de `fecha`, las más recientes primero (hasta `limite`). */
  candidatas(
    tx: TxDeCompras | TxDeConsultasDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{
      importe: string;
      sucursalIds: readonly string[];
      fecha: string;
      dias: number;
      limite: number;
    }>,
  ): Promise<readonly SalidaParaMarcar[]>;
  /** Una salida con rubro por su id, anulada o no; `null` si no existe en la empresa. */
  obtener(
    tx: TxDeCompras | TxDeConsultasDeCompras,
    contexto: ContextoOperativo,
    entrada: Readonly<{ salidaId: string }>,
  ): Promise<SalidaParaMarcar | null>;
}>;

/**
 * La condición de la EMPRESA frente al IVA, que declara compras y IMPLEMENTA la composición con fiscal (compras no importa fiscal): de ella depende si el IVA
 * discriminado de una Factura A es crédito fiscal o costo (DEC-0322). `null` si no se puede leer (la empresa no tiene datos fiscales confirmados): con IVA
 * discriminado la compra no se registra (cierra, no supone).
 */
export type IvaDeLaEmpresa = Readonly<{
  condicion(
    tx: TxDeCompras,
    contexto: ContextoOperativo,
  ): Promise<CondicionDeIvaDeLaEmpresa | null>;
}>;

export type DependenciasDeCompras = Readonly<{
  transacciones: Transacciones<TxDeCompras>;
  /** El catálogo de módulos y la matriz rol → acciones con los que el guard autoriza (los pasa la composición). */
  reglas: ReglasDeEmpresa;
  /** Los puertos de stock que usa «Comprar y recibir»: qué productos se controlan, la entrada por origen y la existencia (la composición los arma). */
  stock: Pick<
    PuertosDeStock,
    | "articulosDeVenta"
    | "entradaPorOrigen"
    | "salidaPorOrigen"
    | "correccionDeRecepcion"
    | "existenciaParaMostrar"
    | "ajusteDeCostoPorOrigen"
  >;
  /** El egreso de efectivo de caja para el pago en efectivo (la composición lo implementa con caja). */
  egresoDeCaja: EgresoDeCaja;
  /** Salidas de caja que se marcan contra un gasto (GS-MARCA). Sin él no se marca nada (cierra: `SALIDA_NO_ENCONTRADA`). */
  salidasDeCaja?: SalidasParaCompras | undefined;
  libroDeProveedores: LibroDeProveedores;
  /** La condición de la empresa frente al IVA (la composición la lee de los datos fiscales). */
  ivaDeLaEmpresa: IvaDeLaEmpresa;
}>;

/** Lo que reciben las consultas: transacciones de solo lectura con la autorización y los repositorios (que solo leen). */
export type TxDeConsultasDeCompras = Pick<TxDeStock, "autorizacion"> &
  RepositoriosDeCompras &
  RepositoriosDeClientes &
  Readonly<{
    presentacionesDeProducto: RepositorioDePresentaciones;
    /** Solo la lista del catálogo: «productos para comprar» busca con la MISMA regla de nombre que el catálogo (una regla, un lugar). */
    productos: Pick<RepositorioDeProductos, "listar">;
  }>;

/**
 * Qué productos de una compra ENTRAN al stock (E1-01): la misma pregunta que hace «Comprar y recibir» al guardar (`articulosDeVenta.controla`: artículo controlado y activo, con el módulo de stock
 * operando), hecha antes de guardar para que «Nueva compra» diga «Entra a tu stock» solo cuando de verdad entra. La composición lo arma con el puerto de stock; sin él nada entra (cierra, no supone).
 */
export interface ControlDeStockParaComprar {
  controla(
    tx: TxDeConsultasDeCompras,
    contexto: ContextoOperativo,
    productoIds: readonly string[],
  ): Promise<ReadonlySet<string>>;
}

export type DependenciasDeConsultasDeCompras = Readonly<{
  transacciones: Transacciones<TxDeConsultasDeCompras>;
  reglas: ReglasDeEmpresa;
  /** Qué productos controlan stock, para la cotización de «Nueva compra» (E1-01). Sin él ningún renglón se cotiza como «entra al stock». */
  controlDeStock?: ControlDeStockParaComprar | undefined;
  /** La lectura de los saldos a favor del libro (CP-2a-2): la composición la arma con `saldos_de_partes`. */
  libroDeProveedores: Pick<
    LibroDeProveedores,
    "creditosAbiertosDelProveedor" | "cargosAbiertosDelProveedor" | "aplicacionesAlComprobante"
  >;
  /** Las salidas de caja candidatas a marcarse contra un gasto (GS-MARCA): la composición lo arma con caja. Sin él no se ofrece ninguna. */
  salidasDeCaja?: Pick<SalidasParaCompras, "candidatas" | "obtener"> | undefined;
}>;
