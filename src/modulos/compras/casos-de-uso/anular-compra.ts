import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import {
  cantidadConSignoDesdeTexto,
  compararConSigno,
  negarConSigno,
  sumarConSigno,
  type CantidadConSigno,
} from "../../../primitivas/cantidad/con-signo";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { CONTROL_DE_NEGATIVO, registrarMovimientoEnTx } from "../../stock/publico";
import { huellaDeComando } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import {
  claveDeLaAnulacionDeLaEntrada,
  motivoDeAnulacionDesdeTexto,
  origenDeLaEntradaDeStock,
} from "../dominio/registrar-compra";
import { anularElCargoDeLaFactura } from "./cargo-de-la-factura";
import { espejarLasConciliacionesDelAtajo } from "./espejo-del-atajo";
import { autorizar, exigirAlcanceDeSucursal, traducir } from "./comun";
import { rehacerOfertasDeLaCompraAnulada } from "./oferta-del-proveedor";
import type { DependenciasDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { dejarRastroDeLosVinculosDeshechos } from "./rastro-de-vinculos-deshechos";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeAnularCompra = Readonly<{
  recepcionId: string;
  motivo: string;
  /** La persona ya leyó que el stock va a quedar en negativo y confirma igual. */
  confirmaStockNegativo?: boolean | undefined;
}>;
export type SalidaDeAnularCompra = Readonly<{ anulada: true }>;

/**
 * Anular una compra (E9 §3.5): una anulación ESPEJO de su entrada de stock (mismo depósito y renglones con la cantidad opuesta, y el mismo costo congelado), del espejo de la conciliación atajo, de su factura (queda `ANULADO`: libera el número), y la
 * recepción queda `ANULADA` con quién, cuándo y por qué; nada se borra. Una compra con pago vigente no se anula (`COMPROBANTE_YA_PAGADO`, con el id del pago): primero se anula el pago, que devuelve el efectivo a la caja (DEC-0410, SUPUESTO). Una compra con devoluciones vigentes tampoco (`COMPRA_CON_DEVOLUCIONES`, con sus números; DEC-COM-190): primero se anulan las devoluciones, que no se anulan solas. Guard `recepciones.anular` (gerente y administrador) y, si hubo entrada, también
 * `stock.anular`. Si lo que entró ya se consumió (la existencia actual del depósito es menor que lo que entró) avisa con `COMPRA_CONSUMIDA` y no escribe nada; confirmado, anula y el stock queda en negativo
 * (dueño, 29/12/2026, DEC-COM-272). El nivel de control de stock de la empresa sigue mandando: si bloquea los negativos, el movimiento se rechaza. Todo o nada: si el espejo falla, la compra sigue como estaba. Repetición (`RECHAZA_LA_REPETICION`): anular una compra ya anulada es
 * `RECEPCION_YA_ANULADA` y no escribe nada; el estado de la recepción bajo bloqueo es lo que decide, así que dos anulaciones a la vez dejan un solo espejo.
 */
export function armarAnularCompra(dependencias: DependenciasDeCompras) {
  return async function anularCompra(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularCompra,
  ): Promise<R<SalidaDeAnularCompra>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    if (!esUuid(entrada.recepcionId)) return err("RECEPCION_NO_ENCONTRADA");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAnularCompra>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "recepciones.anular",
          ]);
          if (!permiso.ok) return permiso;
          const recepcion = await tx.recepciones.bloquear(empresaId, entrada.recepcionId);
          if (recepcion === null) return err("RECEPCION_NO_ENCONTRADA");
          const alcance = await exigirAlcanceDeSucursal(
            tx,
            contexto,
            sucursalId(recepcion.sucursalId),
          );
          if (!alcance.ok) return alcance;
          if (recepcion.estado === "ANULADA") return err("RECEPCION_YA_ANULADA");

          // Una compra con devoluciones vigentes no se anula: la mercadería ya salió por la devolución y la anulación la descontaría otra vez. Primero se anula cada devolución (`anularDevolucion`,
          // que espeja su salida). La recepción ya está bloqueada: una devolución que se carga a la vez la toma `FOR SHARE` y espera, así que acá se ve o la ve la base (0194).
          const devoluciones = await tx.devolucionesAProveedor.vigentesDeLaCompra(
            empresaId,
            recepcion.id,
          );
          if (devoluciones.length > 0)
            return err({ error: "COMPRA_CON_DEVOLUCIONES", devoluciones });

          // Una compra con pago vigente no se anula: primero se anula el pago (`anularPago`, que devuelve el efectivo a la caja). El comprobante se bloquea
          // antes de mirar el pago: `declararPago` bloquea el mismo comprobante, así que no puede quedar una compra anulada con un pago vigente.
          const comprobanteDeLaCompra = await tx.comprobantesDeProveedor.delaRecepcion(
            empresaId,
            recepcion.id,
          );
          if (comprobanteDeLaCompra !== null) {
            const bloqueadoPorElPago = await tx.comprobantesDeProveedor.bloquear(
              empresaId,
              comprobanteDeLaCompra.id,
            );
            if (bloqueadoPorElPago !== null) {
              const vigente = await tx.pagosDeProveedor.vigenteDe(empresaId, bloqueadoPorElPago.id);
              if (vigente !== null)
                return err({ error: "COMPROBANTE_YA_PAGADO", pagoId: vigente.id });
              // Un pago a cuenta con algo imputado a esta factura tampoco deja anularla (la base no deja anular un cargo con imputaciones): primero se anula ese pago.
              const aCuenta =
                await dependencias.libroDeProveedores.pagosACuentaImputadosAlComprobante(
                  tx,
                  contexto,
                  { comprobanteId: bloqueadoPorElPago.id },
                );
              if (!aCuenta.ok) return err(aCuenta.error);
              if (aCuenta.valor[0] !== undefined) {
                return err({ error: "COMPROBANTE_CON_PAGOS", pagoId: aCuenta.valor[0] });
              }
            }
          }

          const lineas = await tx.recepciones.lineasDe(empresaId, recepcion.id);
          const entradas = lineas.filter((l) => l.movimientoId !== null && l.depositoId !== null);
          const movimientos = [...new Set(entradas.map((l) => l.movimientoId as string))];
          if (movimientos.length > 0) {
            const stock = await autorizar(tx, contexto, dependencias.reglas, ["stock.anular"]);
            if (!stock.ok) return stock;
          }
          for (const movimientoId of movimientos) {
            const delMovimiento = entradas.filter((l) => l.movimientoId === movimientoId);
            const depositoId = delMovimiento[0]?.depositoId as string;
            const original = await tx.movimientosDeStock.obtener(empresaId, movimientoId);
            if (original === null) throw new Error("la entrada de stock de la compra no existe");
            // Si stock ya la anuló por su lado, no hay nada que revertir.
            if ((await tx.movimientosDeStock.anulacionDe(empresaId, movimientoId)) !== null)
              continue;

            // ¿Sigue estando lo que entró? Existencia actual por producto contra lo que entró en esta compra.
            const entro = new Map<string, CantidadConSigno>();
            for (const l of delMovimiento) {
              const cantidad = cantidadConSignoDesdeTexto(l.cantidadEnStock);
              if (!cantidad.ok)
                throw new RangeError("compras: la cantidad guardada no es una cantidad");
              const previa = entro.get(l.productoId);
              const suma =
                previa === undefined ? ok(cantidad.valor) : sumarConSigno(previa, cantidad.valor);
              if (!suma.ok) throw new RangeError("compras: la suma de cantidades se pasó de rango");
              entro.set(l.productoId, suma.valor);
            }
            const existencias = await dependencias.stock.existenciaParaMostrar.existencias(
              tx,
              contexto,
              [...entro.keys()],
              depositoId,
            );
            for (const [productoId, cantidad] of entro) {
              const hay = existencias.find((e) => e.productoId === productoId);
              const existencia = cantidadConSignoDesdeTexto(hay?.existencia ?? "0");
              if (!existencia.ok) throw new RangeError("stock: la existencia no es una cantidad");
              if (
                compararConSigno(existencia.valor, cantidad) < 0 &&
                entrada.confirmaStockNegativo !== true
              ) {
                return err("COMPRA_CONSUMIDA");
              }
            }

            const guardados = await tx.movimientosDeStock.renglonesDe(empresaId, movimientoId);
            const espejo = guardados.map((r) => {
              const cantidad = cantidadConSignoDesdeTexto(r.cantidad);
              if (!cantidad.ok)
                throw new RangeError("stock: el renglón guardado no es una cantidad");
              return {
                depositoId: r.depositoId,
                articuloId: r.articuloId,
                composicionId: r.composicionId,
                cantidad: negarConSigno(cantidad.valor),
              };
            });
            const registrado = await registrarMovimientoEnTx(tx, contexto, {
              clase: "ANULACION",
              motivo: "ANULACION",
              detalle: motivo.valor,
              origen: { tipo: "RECEPCION", id: origenDeLaEntradaDeStock(recepcion.id, depositoId) },
              depositoId,
              accion: "stock.anular",
              anulaA: movimientoId,
              conteoId: null,
              clave: claveDeLaAnulacionDeLaEntrada(recepcion.id, depositoId),
              huella: huellaDeComando("anular_compra", [recepcion.id, movimientoId], []),
              hechoEn: contexto.ahora,
              fechaDeNegocio: null,
              renglones: espejo,
              confirmaciones: entrada.confirmaStockNegativo === true ? [CONTROL_DE_NEGATIVO] : [],
            });
            if (!registrado.ok) return registrado;
          }

          // La factura de la compra y su conciliación atajo: espejo de la conciliación (cantidades opuestas, una sola vez) y comprobante ANULADO.
          const comprobante = await tx.comprobantesDeProveedor.delaRecepcion(
            empresaId,
            recepcion.id,
          );
          let comprobanteAnuladoId: string | null = null;
          if (comprobante !== null) {
            const bloqueado = await tx.comprobantesDeProveedor.bloquear(empresaId, comprobante.id);
            if (bloqueado !== null && bloqueado.estado === "REGISTRADO") {
              await espejarLasConciliacionesDelAtajo(tx, empresaId, persona, bloqueado);
              const comprobanteAnulado = await tx.comprobantesDeProveedor.anular(
                empresaId,
                bloqueado.id,
                {
                  por: persona,
                  en: contexto.ahora,
                  motivo: motivo.valor,
                },
              );
              if (!comprobanteAnulado)
                throw new Error("el comprobante ya no estaba registrado bajo bloqueo");
              await dejarRastroDeLosVinculosDeshechos(tx, empresaId, persona, {
                tipo: "COMPROBANTE",
                comprobanteId: bloqueado.id,
              });
              comprobanteAnuladoId = bloqueado.id;
            }
          }

          const hecho = await tx.recepciones.anular(empresaId, recepcion.id, {
            por: persona,
            en: contexto.ahora,
            motivo: motivo.valor,
          });
          if (!hecho) throw new Error("la recepción ya no estaba confirmada bajo bloqueo");
          // Lo que el proveedor cobró (la oferta) vuelve a lo de la última compra vigente, o queda no vigente si no hay otra (D11b, 0058).
          const ofertas = await rehacerOfertasDeLaCompraAnulada(
            tx,
            contexto,
            dependencias,
            { id: recepcion.id, proveedorId: recepcion.proveedorId },
            lineas,
          );
          if (!ofertas.ok) return ofertas;
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "COMPRA_ANULADA",
            entidad: "recepcion",
            entidadId: recepcion.id,
            antes: { estado: "CONFIRMADA" },
            despues: {
              estado: "ANULADA",
              motivo: motivo.valor,
              ofertasRehechas: ofertas.valor.rehechas,
              ofertasNoVigentes: ofertas.valor.noVigentes,
            },
          });
          // Al final: el espejo del cargo (el libro toma el saldo del proveedor después del comprobante).
          if (comprobanteAnuladoId !== null) {
            const cargo = await anularElCargoDeLaFactura(
              tx,
              contexto,
              dependencias,
              comprobanteAnuladoId,
            );
            if (!cargo.ok) return cargo;
          }
          return ok({ anulada: true });
        },
      ),
    );
  };
}
