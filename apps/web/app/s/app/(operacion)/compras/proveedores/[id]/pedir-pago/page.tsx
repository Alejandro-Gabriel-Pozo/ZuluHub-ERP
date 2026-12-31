import { pantallaDeOperacion, conTitulo } from "../../../../../../../../pantallas/operacion";
import { nuevaClaveDeCuenta } from "../../../../../../../../servidor/cuenta-del-proveedor";
import {
  cargarLoPedible,
  puedeElegirElDestinatario,
} from "../../../../../../../../servidor/pedir-pago";
import { texto } from "../../../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { EnlaceDeAccion } from "../../../../../../../../ui/componentes/EnlaceDeAccion";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { facturasParaElegir } from "../../../../../../../../ui/plantillas/compras/cuenta/modelo-de-pagos";
import { FormularioDePedirPago } from "../../../../../../../../ui/plantillas/compras/pedidos-de-pago/FormularioDePedirPago.cliente";
import { textosDePedirPago } from "../../../../../../../../ui/plantillas/compras/pedidos-de-pago/textos-de-pedir-pago";
import { rutaDeLaFichaDelProveedor } from "../../../../../../../../ui/plantillas/compras/proveedor/modelo-de-ficha-de-proveedor";
import { textosDePedidos } from "../../../../../../../../ui/plantillas/compras/pedidos-de-pago/textos-de-pedidos";
import {
  RUTA_DEL_DESTINATARIO_DE_PEDIDOS,
  rutaDelPedidoDePago,
} from "../../../../../../../../ui/plantillas/compras/rutas-de-compras";
import { Pila } from "../../../../../../../../ui/primitivas/Pila";
import { Texto } from "../../../../../../../../ui/primitivas/Texto";
import { actualizarPedidoAccion, pedirPagoAccion } from "../../../../../acciones-de-pedir-pago";

// `/compras/proveedores/[id]/pedir-pago`: elegir las facturas de un proveedor y mandarle el pedido de pago a Administración. El id es lo único que viene de la dirección. Sin permiso o sin alcance sale el genérico; sin correo, recepción o destinatario el pedido se arma sin mandarlo. La clave del intento la fija la página y viaja ligada a la acción: un doble toque o un reintento es un solo pedido. Leer no escribe.
export default async function PaginaDePedirElPago({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ actualiza?: string | string[] }>;
}) {
  const { id } = await params;
  // `?actualiza=<pedido>`: el mismo formulario, con las facturas de ese pedido; lo que se puede lo decide el servidor.
  const { actualiza } = await searchParams;
  const reemplaza = typeof actualiza === "string" ? actualiza : undefined;
  return pantallaDeOperacion(
    { titulo: "compras.compra.compras", actual: "proveedores" },
    async ({ contexto }) => {
      const pedible = await cargarLoPedible(contexto, id, reemplaza);
      if (!pedible.ok) return <ErrorDelDetalle error={pedible.error} />;
      const textos = textosDePedirPago();
      const { proveedorNombre, porCorreo, hayDestinatario, facturas, cuentaBancaria } =
        pedible.dato;
      // Se avisa y se puede pedir igual: sin una cuenta confirmada el mail dice «CBU pendiente», sin número.
      const avisoDelCbu = {
        SIN_CUENTA: "compras.cuentas.falta",
        SIN_CONFIRMAR: "compras.cuentas.sin_chequear",
        CONFIRMADA: null,
        CON_PROBLEMA: "compras.cuentas.con_problema_bloquea",
      } as const;
      const aviso = avisoDelCbu[cuentaBancaria];
      return conTitulo(
        textos.titulo,
        <Pila separacion={3}>
          <Texto>{proveedorNombre ?? "—"}</Texto>
          {aviso === null ? null : <Texto>{texto({}, aviso)}</Texto>}
          {aviso === null ? null : (
            <EnlaceDeAccion href={rutaDeLaFichaDelProveedor(id)} variante="secundaria">
              {/* Solo se puede confirmar lo que está sin confirmar; si no, lo que sigue es cargar el número. */}
              {cuentaBancaria === "SIN_CONFIRMAR"
                ? texto({}, "compras.cuentas.chequear_ahora")
                : texto({}, "compras.cuentas.cargar")}
            </EnlaceDeAccion>
          )}
          {porCorreo ? null : (
            <Texto>
              {texto(
                {},
                hayDestinatario
                  ? "compras.pedidos_de_pago.no_va_por_correo"
                  : "compras.pedidos_de_pago.falta_destinatario",
              )}
            </Texto>
          )}
          {!hayDestinatario && (await puedeElegirElDestinatario(contexto)) ? (
            <EnlaceDeAccion href={RUTA_DEL_DESTINATARIO_DE_PEDIDOS} variante="secundaria">
              {textos.elegirDestinatario}
            </EnlaceDeAccion>
          ) : null}
          {facturas.length === 0 && reemplaza !== undefined ? (
            // Otra persona ya actuó sobre ese pedido o sus facturas: se dice y se vuelve a él.
            <>
              <Texto>{texto({}, "error.fiscal_version_desactualizada")}</Texto>
              <EnlaceDeAccion href={rutaDelPedidoDePago(reemplaza)} variante="secundaria">
                {textosDePedidos().titulo}
              </EnlaceDeAccion>
            </>
          ) : facturas.length === 0 ? (
            <Texto variante="suave">{textos.sinResultados}</Texto>
          ) : (
            <FormularioDePedirPago
              proveedor={proveedorNombre ?? "—"}
              accion={
                reemplaza === undefined
                  ? pedirPagoAccion.bind(null, id, nuevaClaveDeCuenta())
                  : actualizarPedidoAccion.bind(null, id, reemplaza, nuevaClaveDeCuenta())
              }
              facturas={facturasParaElegir(facturas)}
              notaInicial={pedible.dato.nota}
              rutaDeVuelta={rutaDeLaFichaDelProveedor(id)}
              textos={
                // Sin correo no se envía nada: el botón solo guarda el pedido.
                !porCorreo
                  ? { ...textos, guardar: texto({}, "catalogo.accion.guardar") }
                  : aviso === null
                    ? textos
                    : { ...textos, guardar: texto({}, "compras.cuentas.enviar_con_pendiente") }
              }
            />
          )}
        </Pila>,
      );
    },
  );
}
