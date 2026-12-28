import { texto } from "../../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { errorDeCodigo } from "../../../../../../../../../src/capacidades/experiencia/respuesta";
import { conTitulo, pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import { cargarLaFichaDeCompra } from "../../../../../../../servidor/compras";
import { accionesDeLaCompra } from "../../../../../../../servidor/ofertas-de-compras";
import {
  cargarLaPreguntaDelPedido,
  cargarLasCajasParaPagar,
  facturasConDiferenciasSinResolver,
  hayModuloDeCaja,
  hoyParaElPago,
  nuevaClaveDePago,
} from "../../../../../../../servidor/pago-de-factura";
import { Aviso } from "../../../../../../../ui/componentes/Aviso";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { formatearImporte } from "../../../../../../../ui/patrones/formato-fiscal";
import { FormularioDeDeclararPago } from "../../../../../../../ui/plantillas/compras/pago/FormularioDeDeclararPago.cliente";
import { textosDeCompras } from "../../../../../../../ui/plantillas/compras/textos-de-compras";
import { Pila } from "../../../../../../../ui/primitivas/Pila";
import { declararElPagoAccion } from "../../../../acciones-de-pago-de-factura";

type PropsDePagina = Readonly<{ params: Promise<{ id: string }> }>;

// `/compras/[id]/pago`: «Declarar pago» de la factura de una compra (maqueta `compra-pago.html`, estado «Declarar pago»; Compras PR 8). El id es lo único que viene de la dirección: la empresa, la persona y el alcance de
// sucursal los decide el servidor. Una compra que no existe, de otra empresa o de otra sucursal, sin factura, anulada o con un pago vigente sale igual (el genérico). Nace cerrada: sin `comprobantes_de_proveedor.pagar` no
// hay formulario (y el servidor lo vuelve a verificar al pagar). El importe es el neto de la factura (total menos notas de crédito) y NO es un campo: lo calcula el servidor. Las cajas abiertas se leen solo con permiso. La clave de este intento la fija la
// página al abrirse; la factura y la compra se ligan con `.bind`: no viajan en un campo del formulario.
export default async function PaginaDeDeclararElPago({ params }: PropsDePagina) {
  const { id } = await params;
  return pantallaDeOperacion(
    { titulo: "compras.compra.compras", actual: "compras" },
    async ({ contexto }) => {
      const textos = textosDeCompras();
      const ficha = await cargarLaFichaDeCompra(contexto, id);
      if (!ficha.ok) return <ErrorDelDetalle error={ficha.error} />;
      const acciones = await accionesDeLaCompra(contexto);
      const factura = ficha.dato.factura;
      const hoy = hoyParaElPago(new Date());
      if (
        !acciones.pagar ||
        factura === null ||
        hoy === null ||
        ficha.dato.estado === "ANULADA" ||
        ficha.dato.pagos.some((p) => p.estado === "VIGENTE")
      ) {
        return <ErrorDelDetalle error={errorDeCodigo("COMPRAS_ACCION_NO_PERMITIDA")} />;
      }
      // Sin el módulo Caja se puede declarar lo que no pasa por caja (dueño, «10 A»): no se piden las cajas y «Efectivo» no se ofrece.
      const admiteEfectivo = await hayModuloDeCaja(contexto);
      const cajas = admiteEfectivo ? await cargarLasCajasParaPagar(contexto) : null;
      if (cajas !== null && !cajas.ok) return <ErrorDelDetalle error={cajas.error} />;
      const conDiferencias = await facturasConDiferenciasSinResolver(contexto, [
        factura.comprobanteId,
      ]);
      const pregunta = await cargarLaPreguntaDelPedido(contexto, factura.comprobanteId);
      if (!pregunta.ok) return <ErrorDelDetalle error={pregunta.error} />;
      return conTitulo(
        `${textos.declararPago} · ${textos.compra} ${String(ficha.dato.numero)}`,
        <Pila separacion={3}>
          {conDiferencias.has(factura.comprobanteId) ? (
            <Aviso tono="aviso">{textos.facturaConDiferencias}</Aviso>
          ) : null}
          <FormularioDeDeclararPago
            accion={declararElPagoAccion.bind(
              null,
              ficha.dato.recepcionId,
              factura.comprobanteId,
              nuevaClaveDePago(),
            )}
            importe={formatearImporte(factura.netoAPagar.monto)}
            hoy={hoy}
            pedido={
              pregunta.dato === null
                ? null
                : {
                    pedidoId: pregunta.dato.pedidoId,
                    pregunta: texto({}, "compras.pagos.es_el_del_pedido").replace(
                      "{pedido}",
                      pregunta.dato.etiqueta,
                    ),
                    si: texto({}, "compras.pagos.si"),
                    no: texto({}, "compras.pagos.no"),
                  }
            }
            cajas={cajas === null ? [] : cajas.dato.cajas}
            admiteEfectivo={admiteEfectivo}
            textos={{
              importe: textos.importe,
              fecha: textos.fecha,
              medio: textos.medio,
              caja: textos.caja,
              motivo: textos.motivo,
              sinElegir: textos.sinElegir,
              declararPago: textos.declararPago,
              agregarMedio: textos.agregarMedio,
              quitar: textos.quitar,
              medios: {
                EFECTIVO: textos.medioDePago("EFECTIVO"),
                TARJETA_DEBITO: textos.medioDePago("TARJETA_DEBITO"),
                TARJETA_CREDITO: textos.medioDePago("TARJETA_CREDITO"),
                TRANSFERENCIA: textos.medioDePago("TRANSFERENCIA"),
                QR: textos.medioDePago("QR"),
                OTRO: textos.medioDePago("OTRO"),
              },
            }}
          />
        </Pila>,
      );
    },
  );
}
