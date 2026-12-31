import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import { exigirSucursal, type ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import {
  importeATexto,
  importeDesdeJson,
  type Importe,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { decidirPorHuella } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import {
  ERRORES_DEL_LIBRO,
  conSigno,
  detalleDesdeTexto,
  distribuirPorCentroDeCosto,
  imputarEnTx,
  registrarAsientoEnTx,
  traducirErroresDelLibro,
  type ErrorDelLibro,
  type Reparto,
  type Sentido,
  type TxDeSaldos,
} from "../../saldos_de_partes/publico";
import {
  CLASE_DE_LA_COMPENSACION,
  ORIGEN_DE_LA_COMPENSACION,
  claveDeLaImputacionDeLaCompensacion,
  claveDelAsientoDeLaCompensacion,
  huellaDeLaCompensacion,
  ordenDelLado,
  validarLaCompensacion,
  type ErrorDeCompensacion,
  type LadoDeLaCompensacion,
  type LineaDeCompensacion,
} from "../dominio/compensacion";
import type { RepositorioDeCompensaciones } from "../persistencia/repositorio-de-compensaciones";
import { ORIGEN_DEL_CARGO_DE_VENTA } from "../dominio/cargo-de-venta";
import { prepararCaso, repetirSiOtroGano } from "./comun";
import type { TxDeCuentaCorriente } from "./contrato";
import { DECLARACIONES_DE_COMPENSACION } from "./declaraciones-de-compensacion";
import type { VentaSinFactura, VentasDeLaCompensacion } from "./puertos-de-compensacion";

/** La transacción de la compensación: la de la cuenta corriente, el libro entero (escribe asientos e imputaciones) y las compensaciones. La arma la composición con la conexión de la app. */
export type TxDeCompensacion = TxDeCuentaCorriente &
  TxDeSaldos &
  Readonly<{
    compensaciones: RepositorioDeCompensaciones;
    ventasDeLaCompensacion: VentasDeLaCompensacion;
  }>;

export type DependenciasDeCompensacion<Tx extends TxDeCompensacion> = Readonly<{
  transacciones: Transacciones<Tx>;
  reglas: ReglasDeEmpresa;
}>;

export type LineaDelPedido = Readonly<{ cargoId: string; importe: ImporteJson }>;

export type EntradaDeCompensarCuentas = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido (doble clic, reintento) no compensa dos veces. Es un UUID. */
  claveDeIdempotencia: string;
  /** La parte que es cliente Y proveedor: las dos cuentas son de ella. */
  parteId: string;
  /** Lo que baja cada lado. Texto decimal exacto, en pesos. */
  importe: ImporteJson;
  /** Acta, expediente… en texto libre acotado (el mismo que el detalle del libro); opcional. */
  referencia: string | null;
  /** Las facturas que la parte le debe a la empresa y cuánto de cada una se compensa. */
  aCobrar: readonly LineaDelPedido[];
  /** Las facturas que la empresa le debe a la parte y cuánto de cada una se compensa. */
  aPagar: readonly LineaDelPedido[];
}>;

export type SalidaDeCompensarCuentas = Readonly<{ yaExistia: boolean }>;

type ErrorPropio =
  | ErrorDelLibro
  | ErrorDeCompensacion
  | ErrorDeAlcance
  | "CLAVE_DE_IDEMPOTENCIA_INVALIDA"
  | "PARTE_INVALIDA"
  | "REFERENCIA_INVALIDA"
  | "CLAVE_REUTILIZADA"
  | "CARGO_NO_ENCONTRADO"
  /** Un cargo es de otra parte: las dos cuentas que se compensan son de la MISMA parte. */
  | "PARTES_DISTINTAS"
  | "DISTRIBUCION_INVALIDA"
  | (Readonly<{
      error: "VENTA_SIN_FACTURA";
      /** El permiso que le falta a quien compensa para facturarla (no se le ofrece un acceso que rebota); `null` si la puede facturar. */
      permisoQueFalta: ClaveAccion | null;
      /** Si puede abrir el comprobante intentado. */
      puedeVerComprobantes: boolean;
    }> &
      VentaSinFactura);

export type ErrorAlCompensarCuentas =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDePersistencia;

/** Las únicas que dicen «otro pedido igual ya ganó»: el pedido, los asientos por clave u origen, la imputación y los asientos de la compensación. */
export const UNICAS_DE_LA_COMPENSACION = [
  "compensacion_clave_uk",
  "compensacion_asiento_a_cobrar_uk",
  "compensacion_asiento_a_pagar_uk",
  "asiento_de_saldo_clave_uk",
  "asiento_de_saldo_origen_uk",
  "imputacion_de_saldo_clave_uk",
] as const;

function importeDelPedido(json: ImporteJson): Importe | null {
  try {
    return importeDesdeJson(json);
  } catch {
    return null;
  }
}

function lineasDelPedido(lineas: readonly LineaDelPedido[]): LineaDeCompensacion[] | null {
  const salida: LineaDeCompensacion[] = [];
  for (const l of lineas) {
    const importe = importeDelPedido(l.importe);
    if (importe === null || !esUuidCanonico(l.cargoId)) return null;
    salida.push({ cargoId: l.cargoId, importe });
  }
  return salida;
}

/**
 * Compensar las dos cuentas de una parte (C; dueño, 18/12/2026; DEC-CCL-023): en UNA transacción serializable, el guard `cuenta_corriente.compensar`, la empresa opera, la clave y la huella (repetir el mismo pedido devuelve
 * lo hecho; otro contenido con la misma clave es `CLAVE_REUTILIZADA`), que el pedido cuadre (los dos lados suman EXACTAMENTE el importe), que cada factura sea un cargo de la MISMA parte y del lado que dice y que quien
 * compensa tenga las sucursales de esas facturas en su alcance, y entonces los DOS asientos COMPENSACION (A_COBRAR y A_PAGAR, negativos) con la distribución de las facturas, cada uno imputado a las suyas, y la fila que los
 * une con la auditoría. Los topes (no compensar más de lo pendiente de una factura, ni una anulada) los impone la base en la imputación: dos compensaciones a la vez sobre la misma factura, una falla. Todo o nada.
 * Los lados se escriben siempre en el mismo orden (A_COBRAR y después A_PAGAR) y las imputaciones por factura ascendente: dos pedidos que se cruzan toman los bloqueos igual.
 */
export function armarCompensarCuentas<Tx extends TxDeCompensacion>(
  d: DependenciasDeCompensacion<Tx>,
) {
  return async function compensarCuentas(
    contexto: ContextoOperativo,
    entrada: EntradaDeCompensarCuentas,
  ): Promise<Resultado<SalidaDeCompensarCuentas, ErrorAlCompensarCuentas>> {
    return traducirErroresDelLibro(
      await repetirSiOtroGano(
        () =>
          d.transacciones.ejecutar(
            { contexto },
            async (
              tx,
            ): Promise<
              Resultado<SalidaDeCompensarCuentas, ErrorPropio | MotivoDeRechazo | EmpresaNoOpera>
            > => {
              const previo = await prepararCaso(
                tx,
                contexto,
                d.reglas,
                DECLARACIONES_DE_COMPENSACION.compensarCuentas.accion,
              );
              if (!previo.ok) return previo;
              if (!esUuidCanonico(entrada.claveDeIdempotencia)) {
                return err("CLAVE_DE_IDEMPOTENCIA_INVALIDA");
              }
              if (!esUuidCanonico(entrada.parteId)) return err("PARTE_INVALIDA");
              const referencia = detalleDesdeTexto(entrada.referencia);
              if (!referencia.ok) return err("REFERENCIA_INVALIDA");
              const importe = importeDelPedido(entrada.importe);
              const aCobrar = lineasDelPedido(entrada.aCobrar);
              const aPagar = lineasDelPedido(entrada.aPagar);
              if (importe === null) return err("IMPORTE_INVALIDO");
              if (aCobrar === null || aPagar === null) return err("LINEAS_INVALIDAS");
              const pedido = { importe, aCobrar, aPagar };
              const cuadra = validarLaCompensacion(pedido);
              if (!cuadra.ok) return cuadra;

              const huella = huellaDeLaCompensacion(entrada.parteId, referencia.valor, pedido);
              const clave = entrada.claveDeIdempotencia;
              const existente = await tx.compensaciones.deLaClave(contexto.empresaId, clave);
              if (existente !== null) {
                return decidirPorHuella(existente.huella, huella) === "REPETIDA"
                  ? ok({ yaExistia: true })
                  : err("CLAVE_REUTILIZADA");
              }

              // Cada factura: existe, es un cargo original del lado y de la parte, y su sucursal está en el alcance de quien compensa.
              const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
              const distribucionDeLado = new Map<LadoDeLaCompensacion, Reparto[]>();
              const ventasACompensar: string[] = [];
              for (const [lado, lineas] of [
                ["A_COBRAR", aCobrar],
                ["A_PAGAR", aPagar],
              ] as const) {
                const renglones: Reparto[] = [];
                for (const linea of lineas) {
                  const cargo = await tx.asientos.obtener(contexto.empresaId, linea.cargoId);
                  if (
                    cargo === null ||
                    cargo.naturaleza !== "ORIGINAL" ||
                    cargo.sentido !== (lado satisfies Sentido) ||
                    cargo.importe.unidades <= 0n
                  ) {
                    return err("CARGO_NO_ENCONTRADO");
                  }
                  if (cargo.parteId !== entrada.parteId) return err("PARTES_DISTINTAS");
                  if (cargo.origenTipo === ORIGEN_DEL_CARGO_DE_VENTA) {
                    ventasACompensar.push(cargo.origenId);
                  }
                  const distribucion = await tx.asientos.distribucionDe(
                    contexto.empresaId,
                    cargo.id,
                  );
                  for (const r of distribucion) {
                    if (r.centroDeCosto !== null) {
                      const dentro = exigirSucursal(alcance, sucursalId(r.centroDeCosto));
                      if (!dentro.ok) return dentro;
                    }
                  }
                  // La compensación de este renglón se reparte entre los centros de la factura en proporción a lo que cada uno tenía.
                  const parte = distribuirPorCentroDeCosto({
                    importe: linea.importe,
                    imputaciones: [],
                    pendientePorCentro: distribucion.map((r) => ({
                      centroDeCosto: r.centroDeCosto,
                      pendiente: r.importe,
                    })),
                  });
                  if (!parte.ok) return err("DISTRIBUCION_INVALIDA");
                  renglones.push(...parte.valor);
                }
                const juntos = distribuirPorCentroDeCosto({
                  importe,
                  imputaciones: renglones,
                  pendientePorCentro: [],
                });
                if (!juntos.ok) return err("DISTRIBUCION_INVALIDA");
                distribucionDeLado.set(lado, juntos.valor);
              }

              // Una venta a cuenta se compensa con su factura ya autorizada (A-78). Solo si la empresa factura: sin Facturación, «facturá primero» no tendría salida.
              if (ventasACompensar.length > 0) {
                const puede = (accion: ClaveAccion) =>
                  exigirAccion(d.reglas, accion, () => tx.autorizacion.delActor(contexto));
                const factura = await puede("comprobantes.emitir");
                if (factura.ok || factura.error === "SIN_PERMISO") {
                  const falta = await tx.ventasDeLaCompensacion.primeraSinFactura(
                    contexto.empresaId,
                    ventasACompensar,
                  );
                  if (falta !== null) {
                    // En el orden en que rebotaría: facturar, abrir la venta y la venta a cuenta impaga.
                    let permisoQueFalta: ClaveAccion | null = null;
                    for (const accion of [
                      "comprobantes.emitir",
                      tx.ventasDeLaCompensacion.accionParaAbrirLaVenta,
                      "comprobantes.emitir_ventas_impagas",
                    ] as const) {
                      if (!(await puede(accion)).ok) {
                        permisoQueFalta = accion;
                        break;
                      }
                    }
                    return err({
                      error: "VENTA_SIN_FACTURA",
                      ...falta,
                      permisoQueFalta,
                      puedeVerComprobantes: (await puede("comprobantes.ver")).ok,
                    });
                  }
                }
              }

              // Los dos lados, siempre en el mismo orden. Cada uno: el asiento COMPENSACION (negativo) y su imputación a las facturas elegidas.
              const asientos = new Map<LadoDeLaCompensacion, string>();
              for (const [lado, lineas] of [
                ["A_COBRAR", aCobrar],
                ["A_PAGAR", aPagar],
              ] as const) {
                const asiento = await registrarAsientoEnTx(tx, contexto, {
                  parteId: entrada.parteId,
                  sentido: lado,
                  clase: CLASE_DE_LA_COMPENSACION,
                  importe: negativo(importe),
                  origen: {
                    tipo: ORIGEN_DE_LA_COMPENSACION,
                    id: clave,
                    orden: ordenDelLado(lado),
                  },
                  clave: claveDelAsientoDeLaCompensacion(clave, lado),
                  hechoEn: contexto.ahora,
                  distribucion: conSigno(distribucionDeLado.get(lado) ?? [], "-"),
                });
                if (!asiento.ok) return asiento;
                const imputada = await imputarEnTx(tx, contexto, {
                  saldanteId: asiento.valor.asientoId,
                  repartos: lineas.map((l) => ({ saldadoId: l.cargoId, importe: l.importe })),
                  clave: claveDeLaImputacionDeLaCompensacion(clave, lado),
                });
                if (!imputada.ok) return imputada;
                asientos.set(lado, asiento.valor.asientoId);
              }

              await tx.compensaciones.insertar({
                empresa: contexto.empresaId,
                clave,
                parteId: entrada.parteId,
                importe,
                referencia: referencia.valor,
                huella,
                asientoACobrarId: asientos.get("A_COBRAR") as string,
                asientoAPagarId: asientos.get("A_PAGAR") as string,
                registradaPor: previo.valor.persona,
                registradaEn: contexto.ahora,
              });
              await tx.auditoria.registrar({
                empresaId: contexto.empresaId,
                actorPersonaId: previo.valor.persona,
                entidad: "compensacion_de_saldo",
                entidadId: clave,
                accion: "cuenta_corriente.compensacion_registrada",
                despues: {
                  parteId: entrada.parteId,
                  importe: importeATexto(importe),
                  referencia: referencia.valor,
                  facturasACobrar: aCobrar.length,
                  facturasAPagar: aPagar.length,
                },
              });
              return ok({ yaExistia: false });
            },
          ),
        UNICAS_DE_LA_COMPENSACION,
      ),
      ERRORES_DEL_LIBRO,
    );
  };
}

const negativo = (importe: Importe): Importe => ({ ...importe, unidades: -importe.unidades });
