import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { Cantidad } from "../../../primitivas/cantidad/cantidad";
import type { Importe } from "../../../primitivas/dinero/importe";
import type { PrecioUnitario } from "../../../primitivas/dinero/precio-unitario";
import type { SucursalId } from "../../../primitivas/identificadores/marca";
import { err, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  admiteServicioOpcional,
  TIPOS_DE_ORIGEN_DE_FACTURA_DE_ORIGEN,
  type TipoDeOrigenDeFacturaDeOrigen,
} from "../dominio/comprobante-emitido";
import type { CodigoDeAlicuota } from "../dominio/alicuota";
import type { PeriodoDeServicio } from "../dominio/comprobante-nuevo";
import { comprobanteId, esUuid, origenId, type PuntoDeVentaId } from "../dominio/identificadores";
import type { Receptor } from "../dominio/receptor";
import { traducirErroresDeFiscal } from "../persistencia/traducir";
import type { DependenciasDeFacturacion, TxDeFacturacion } from "./contrato-de-facturacion";
import { DECLARACIONES_DE_FACTURACION } from "./declaraciones-de-facturacion";
import {
  ADMITIDOS_AL_EMITIR,
  emitirEnTx,
  huellaDeLaFacturaDeOrigen,
  type EntradaDeComprobanteManual,
  type ErrorDeOrigen,
  type ErrorPropioAlEmitir,
  type SalidaDeEmitir,
} from "./emitir-comprobante";

/**
 * Facturar un documento que armó otro módulo (E1; decisiones 148, 149, 150 y 175): la factura de un documento ya cobrado, con sus renglones
 * congelados; solo se elige el receptor. Fiscal NO conoce de dónde viene: recibe un origen opaco (`origen.tipo` de una lista de permitidos y su
 * `id`) y renglones como datos. Quien llama (ventas, por la composición, que es el único lugar donde se tocan los dos módulos) la corre DENTRO
 * de su propia transacción: el comprobante, su trabajo de validación, su auditoría y lo que quien llama guarde del vínculo son todo o nada.
 *
 * Es el cuerpo de `emitirComprobanteManual` (`emitirEnTx`) con el origen como dato, y fijos por contrato, no por parámetro: la clase es FACTURA,
 * el precio lleva el IVA incluido (D-85) y sin descuento, y el concepto lo da el origen: los demás son PRODUCTOS sin período; una estadía (`RESERVA` o su reemisión) es SERVICIOS con su período, o PRODUCTOS_Y_SERVICIOS si además lleva consumos. Antes de escribir:
 *  1. Guard (`comprobantes.emitir`, COMPLETA_CIERRA: completa algo ya vendido y se puede aunque el plan haya bajado; la factura libre sigue con
 *     `comprobantes.emitir_manual`). Fiscal lo vuelve a verificar aunque quien llama ya lo haya hecho: un caso de uso no confía en quien lo llama.
 *  2. El origen es de la lista de permitidos y los dos ids (el del origen y el del comprobante) son un uuid.
 *  3. Repetición por origen: la misma huella da `yaExistia` sin escribir; otra, `CLAVE_REUTILIZADA`. Una factura autorizada y acreditada sigue
 *     «vigente» para su origen: reemitir exige otro origen (el de la reemisión, D-F-2), que elige quien llama con `vigenciaDeComprobantes`.
 *  4. El punto de venta es de la sucursal esperada (`PUNTO_DE_VENTA_DE_OTRA_SUCURSAL`) y lo demás de la emisión manual (alcance, sucursal abierta,
 *     emisor, datos fiscales con Ingresos Brutos y certificado vigente).
 *  5. Con letra C se descarta la alícuota de los renglones; el total calculado tiene que ser el esperado (`TOTAL_NO_COINCIDE`).
 * Todas las validaciones corren antes de escribir: un error devuelto no deja escrituras. El `id` del comprobante lo elige quien llama y tiene que ser
 * estable entre reintentos (una repetición lo encuentra por su origen, no por el id).
 */

/** Un renglón del documento: el cálculo y el redondeo son los de siempre (ADR-006), con la cantidad y el precio exactos. */
export type RenglonDeOrigen = Readonly<{
  descripcion: string;
  cantidad: Cantidad;
  /** El símbolo que se imprime junto a la cantidad, o `null` si no se imprime ninguno. */
  unidad: string | null;
  /** El código del producto, congelado en el renglón (0203); `null` si no hay. No entra a la huella: es dato informativo y no cambia lo que se factura (`entradas-de-emision.ts`). */
  codigo: string | null;
  precioUnitario: PrecioUnitario;
  /** La alícuota del documento; en letra C fiscal la descarta. */
  alicuota: CodigoDeAlicuota | null;
}>;

export type EntradaDeFacturaDeOrigen = Readonly<{
  origen: Readonly<{ tipo: TipoDeOrigenDeFacturaDeOrigen; id: string }>;
  /** El id del comprobante: un uuid que elige quien llama y que no cambia entre reintentos. */
  comprobanteId: string;
  puntoDeVentaId: PuntoDeVentaId;
  /** La sucursal del documento: la pone quien llama desde lo que guardó, nunca el navegador. */
  sucursalEsperadaId: SucursalId;
  receptor: Receptor;
  /** El cliente del directorio al que se le emite, si es uno (se valida que sea de la empresa). */
  receptorParteId?: string;
  /** Lo que va a la cuenta corriente si es menos que el total (solo estadía; `dominio/importe-a-cuenta.ts`). */
  importeACuenta?: Importe;
  renglones: readonly RenglonDeOrigen[];
  /** La que eligió quien factura el documento, al emitir (DEC-FIS-045): no se deduce del cobro. */
  condicionDeVenta: readonly string[];
  /** El total que se cobró (ARS); el cálculo de fiscal tiene que igualarlo al centavo. */
  totalEsperado: Importe;
  /**
   * El período del servicio (WSFE concepto 2 o 3). Obligatorio para los de estadía y de seña (`ORIGENES_DE_SERVICIO`), admitido para los de `admiteServicioOpcional` (0426) y prohibido para los demás (que son productos). Con letra C no cambia.
   * `vencimientoDePago` no puede quedar antes de la fecha del comprobante, que se fija al reservar el número (ARCA lo rechaza, error 10036): lo elige quien llama.
   */
  servicio?: PeriodoDeServicio;
  /** Con período de servicio: la factura lleva además productos y sale como «productos y servicios». */
  incluyeProductos?: boolean;
  /**
   * La operación entera cuando se factura de a partes: el tope de consumidor final sin identificar se mira sobre el mayor entre esto y el total de la factura (dueño, 29/12/2026). Sin esto, el de la factura.
   */
  totalDeLaOperacion?: Importe;
  /** El cliente de la operación es exento o no alcanzado: en letra B no se puede facturar sin identificarlo (dueño, 29/12/2026). */
  clienteExentoONoAlcanzado?: boolean;
}>;

/** Los orígenes que son un servicio con período. */
const ORIGENES_DE_SERVICIO: ReadonlySet<string> = new Set([
  "RESERVA",
  "REEMISION_DE_RESERVA",
  "SENA_DE_ESTADIA",
  "REEMISION_DE_SENA_DE_ESTADIA",
  "RETENCION_DE_SENA",
]);

/** Errores propios de esta puerta; el resto son los de emitir (`ErrorPropioAlEmitir`), el guard y la empresa que no opera. */
export type ErrorPropioDeFacturaDeOrigen = ErrorPropioAlEmitir | ErrorDeOrigen | "ORIGEN_INVALIDO";

export type ErrorAlEmitirFacturaDeOrigen =
  ErrorPropioDeFacturaDeOrigen | MotivoDeRechazo | EmpresaNoOpera;

/**
 * El cuerpo, dentro de la transacción de quien llama y con el guard primero. `contexto` lleva una persona: un trabajo de sistema no emite.
 * `reglas` es el catálogo y la matriz con los que el guard autoriza (los pasa la composición).
 */
export async function emitirFacturaDeOrigenEnTx(
  tx: TxDeFacturacion,
  contexto: ContextoOperativo &
    Readonly<{ personaId: NonNullable<ContextoOperativo["personaId"]> }>,
  entrada: EntradaDeFacturaDeOrigen,
  reglas: ReglasDeEmpresa,
): Promise<Resultado<SalidaDeEmitir, ErrorAlEmitirFacturaDeOrigen>> {
  const accion: ClaveAccion = DECLARACIONES_DE_FACTURACION.emitirFacturaDeOrigen.accion;
  const permiso = await exigirAccion(reglas, accion, () => tx.autorizacion.delActor(contexto));
  if (!permiso.ok) return permiso;
  // Lista de permitidos: el tipo de origen es uno de los de esta puerta y los ids tienen forma de uuid.
  const tipos: readonly string[] = TIPOS_DE_ORIGEN_DE_FACTURA_DE_ORIGEN;
  if (!tipos.includes(entrada.origen.tipo) || !esUuid(entrada.origen.id)) {
    return err("ORIGEN_INVALIDO");
  }
  if (!esUuid(entrada.comprobanteId)) return err("CLAVE_INVALIDA");
  // La estadía y la seña son siempre un servicio con período; los de `admiteServicioOpcional` lo son si quien llama trae el período; los demás
  // orígenes son productos sin período: la combinación cruzada no es un origen válido.
  const esServicio = entrada.servicio !== undefined;
  const tipo = entrada.origen.tipo;
  if (ORIGENES_DE_SERVICIO.has(tipo) ? !esServicio : esServicio && !admiteServicioOpcional(tipo)) {
    return err("ORIGEN_INVALIDO");
  }
  if (entrada.incluyeProductos === true && !esServicio) return err("ORIGEN_INVALIDO");
  const origen = { tipo: entrada.origen.tipo, id: origenId(entrada.origen.id) };
  const comoManual: EntradaDeComprobanteManual = {
    clave: entrada.comprobanteId,
    puntoDeVentaId: entrada.puntoDeVentaId,
    concepto: !esServicio
      ? "PRODUCTOS"
      : entrada.incluyeProductos === true
        ? "PRODUCTOS_Y_SERVICIOS"
        : "SERVICIOS",
    servicio: entrada.servicio ?? null,
    modoDePrecio: "IVA_INCLUIDO",
    receptor: entrada.receptor,
    ...(entrada.receptorParteId === undefined ? {} : { receptorParteId: entrada.receptorParteId }),
    ...(entrada.importeACuenta === undefined ? {} : { importeACuenta: entrada.importeACuenta }),
    renglones: entrada.renglones.map((r) => ({ ...r, descuento: null })),
    condicionDeVenta: entrada.condicionDeVenta,
  };
  return emitirEnTx(
    tx,
    contexto,
    { clase: "FACTURA", entrada: comoManual },
    {
      origen,
      comprobanteId: comprobanteId(entrada.comprobanteId),
      huella: huellaDeLaFacturaDeOrigen(origen, comoManual),
      huellaSinCondicion: huellaDeLaFacturaDeOrigen(origen, comoManual, false),
      sucursalEsperadaId: entrada.sucursalEsperadaId,
      totalEsperado: entrada.totalEsperado,
      totalDeLaOperacion: entrada.totalDeLaOperacion ?? entrada.totalEsperado,
      clienteExentoONoAlcanzado: entrada.clienteExentoONoAlcanzado === true,
    },
  );
}

/**
 * El mismo caso de uso con su propia transacción SERIALIZABLE, para quien factura un documento sin otra cosa que guardar a la vez (y para las
 * pruebas). Declarado en `DECLARACIONES_DE_FACTURACION` como los demás; ventas usa `emitirFacturaDeOrigenEnTx` dentro de la suya.
 */
export const armarEmitirFacturaDeOrigen = ({ transacciones, reglas }: DependenciasDeFacturacion) =>
  async function emitirFacturaDeOrigen(
    contexto: ContextoOperativo,
    entrada: EntradaDeFacturaDeOrigen,
  ): Promise<Resultado<SalidaDeEmitir, ErrorAlEmitirFacturaDeOrigen | ErrorDePersistencia>> {
    const { personaId } = contexto;
    if (personaId === null) {
      throw new RangeError(
        "facturar un documento exige una persona: un trabajo de sistema no emite",
      );
    }
    const resultado = await transacciones.ejecutar({ contexto }, (tx) =>
      emitirFacturaDeOrigenEnTx(tx, { ...contexto, personaId }, entrada, reglas),
    );
    return traducirErroresDeFiscal(resultado, ADMITIDOS_AL_EMITIR);
  };
