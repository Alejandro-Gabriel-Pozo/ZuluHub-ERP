import { pantallaDeOperacion, conTitulo } from "../../../../../../../pantallas/operacion";
import { cargarLaFichaDelProveedor } from "../../../../../../../servidor/ficha-de-proveedor";
import { accionesDeLaFichaDelProveedor } from "../../../../../../../servidor/acciones-de-la-ficha-del-proveedor";
import {
  cargarLoDeLaCuenta,
  nuevaClaveDeCuenta,
} from "../../../../../../../servidor/cuenta-del-proveedor";
import { cargarLaCuentaParaLaFicha } from "../../../../../../../servidor/saldos-de-proveedores";
import { cargarLaCuentaBancariaDeLaFicha } from "../../../../../../../servidor/cuenta-bancaria";
import { SeccionDeCuentaBancaria } from "../../../../../../../ui/plantillas/compras/proveedor/SeccionDeCuentaBancaria";
import { textosDeCuentas } from "../../../../../../../ui/plantillas/compras/proveedor/textos-de-cuentas";
import { ofrecePedirElPago } from "../../../../../../../servidor/pedir-pago";
import { texto } from "../../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { EnlaceDeAccion } from "../../../../../../../ui/componentes/EnlaceDeAccion";
import { rutaDePedirElPago } from "../../../../../../../ui/plantillas/compras/rutas-de-compras";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { PantallaDeFichaDeProveedor } from "../../../../../../../ui/plantillas/compras/proveedor/PantallaDeFichaDeProveedor";
import { textosDeProveedor } from "../../../../../../../ui/plantillas/compras/proveedor/textos-de-proveedor";
import { HojaDeRecuperarSaldo } from "../../../../../../../ui/plantillas/compras/cuenta/HojaDeRecuperarSaldo.cliente";
import { SeccionDeCuenta } from "../../../../../../../ui/plantillas/compras/cuenta/SeccionDeCuenta";
import {
  SeccionDeEstadoDeCuenta,
  SeccionDeSaldoDelProveedor,
} from "../../../../../../../ui/plantillas/compras/cuenta/SeccionDeSaldoDelProveedor";
import { textosDeSaldos } from "../../../../../../../ui/plantillas/compras/cuenta/textos-de-saldos";
import { facturasParaElegir } from "../../../../../../../ui/plantillas/compras/cuenta/modelo-de-pagos";
import { textosDeCuenta } from "../../../../../../../ui/plantillas/compras/cuenta/textos-de-cuenta";
import { rutaDeLaFichaDelProveedor } from "../../../../../../../ui/plantillas/compras/proveedor/modelo-de-ficha-de-proveedor";
import {
  anularElPagoACuentaAccion,
  anularLaRetencionAccion,
  aplicarDesdeElAnticipoAccion,
  pagarACuentaAccion,
  registrarElAnticipoAccion,
} from "../../../../acciones-de-cuenta-del-proveedor";
import {
  cargarCuentaBancariaAccion,
  confirmarCuentaBancariaAccion,
  marcarCuentaConProblemaAccion,
} from "../../../../acciones-de-cuenta-bancaria";
import {
  ajustarElSaldoAccion,
  anularElAjusteAccion,
  anularElReintegroAccion,
  recuperarSaldoAccion,
} from "../../../../acciones-de-saldos-de-proveedores";
import {
  agregarComprobanteAccion,
  agregarPuntoDeVentaAccion,
  dejarDeUsarComprobanteAccion,
  dejarDeUsarPuntoDeVentaAccion,
  pedirComprobanteAccion,
  pedirPuntoDeVentaAccion,
  resolverPedidoAccion,
} from "../../../../acciones-de-ficha-de-proveedor";

// `/compras/proveedores/[id]`: la ficha del proveedor de compras (maqueta `compra.html`, estado `proveedor`). El id es lo único que viene de la dirección: la empresa, la persona y los permisos los decide el
// servidor. Un id mal escrito, de otra empresa o de una parte que no es proveedor sale igual (no se distingue). Mirar no escribe. Los botones de editar o de pedir se ofrecen según el permiso y cada
// acción vuelve a verificarlo en el servidor; el proveedor, el número, el tipo y el pedido se ligan con `.bind` (Next los cifra): no viajan en un campo.
export default async function PaginaDeLaFichaDelProveedor({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return pantallaDeOperacion(
    { titulo: "compras.compra.compras", actual: "proveedores" },
    async ({ contexto }) => {
      const respuesta = await cargarLaFichaDelProveedor(contexto, id);
      if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
      const ficha = respuesta.dato;
      const cuenta = await cargarLoDeLaCuenta(contexto, ficha.parteId);
      // Los saldos (Compras CP-5b): solo gerente y administrador, con alcance sobre todas las sucursales; sin eso `null` y la ficha sigue como estaba.
      const saldos = await cargarLaCuentaParaLaFicha(contexto, ficha.parteId);
      const textosDelSaldo = textosDeSaldos();
      const ruta = rutaDeLaFichaDelProveedor(ficha.parteId);
      const pedirElPago = await ofrecePedirElPago(contexto);
      const bancaria = await cargarLaCuentaBancariaDeLaFicha(contexto, ficha.parteId);
      const seccionDelCbu =
        bancaria === null ? null : (
          <SeccionDeCuentaBancaria
            textos={textosDeCuentas()}
            cuenta={
              bancaria.tipo === "SOLO_ESTADO"
                ? bancaria
                : {
                    tipo: "COMPLETA",
                    datos: bancaria.datos,
                    acciones: {
                      cargar: cargarCuentaBancariaAccion.bind(
                        null,
                        ficha.parteId,
                        bancaria.datos.version,
                      ),
                      // Confirmar: solo la vigente sin confirmar y sin problema. Marcar: la vigente sin problema.
                      confirmar:
                        bancaria.datos.cuentaId === null ||
                        bancaria.datos.estado !== "SIN_CONFIRMAR"
                          ? null
                          : confirmarCuentaBancariaAccion.bind(
                              null,
                              ficha.parteId,
                              bancaria.datos.cuentaId,
                            ),
                      marcar:
                        bancaria.datos.cuentaId === null || bancaria.datos.estado === "CON_PROBLEMA"
                          ? null
                          : marcarCuentaConProblemaAccion.bind(
                              null,
                              ficha.parteId,
                              bancaria.datos.cuentaId,
                            ),
                    },
                  }
            }
          />
        );
      return conTitulo(
        ficha.nombre ?? "—",
        <PantallaDeFichaDeProveedor
          ficha={ficha}
          permisos={await accionesDeLaFichaDelProveedor(contexto)}
          textos={textosDeProveedor()}
          cuenta={
            cuenta === null &&
            saldos === null &&
            !pedirElPago &&
            seccionDelCbu === null ? undefined : (
              <>
                {seccionDelCbu}
                {pedirElPago ? (
                  <EnlaceDeAccion href={rutaDePedirElPago(ficha.parteId)}>
                    {texto({}, "roles.accion.pedidos_de_pago.enviar")}
                  </EnlaceDeAccion>
                ) : null}
                {saldos === null ? null : (
                  <SeccionDeSaldoDelProveedor
                    cuenta={saldos.cuenta}
                    textos={textosDelSaldo}
                    ajustar={
                      saldos.acciones.ajustar
                        ? {
                            accion: ajustarElSaldoAccion.bind(
                              null,
                              ficha.parteId,
                              nuevaClaveDeCuenta(),
                              ruta,
                            ),
                            sucursales: saldos.sucursales,
                          }
                        : null
                    }
                  />
                )}
                {cuenta === null ? null : (
                  <SeccionDeCuenta
                    permisos={cuenta.permisos}
                    pagos={cuenta.pagos}
                    anticipos={cuenta.anticipos}
                    facturas={facturasParaElegir(cuenta.facturas).map((factura) => ({
                      ...factura,
                      conDiferencias: cuenta.conDiferencias.has(factura.comprobanteId),
                    }))}
                    pedidos={cuenta.pedidos}
                    sucursales={cuenta.sucursales}
                    cajas={cuenta.cajas}
                    admiteEfectivo={cuenta.admiteEfectivo}
                    hoy={cuenta.hoy}
                    acciones={{
                      pagar: pagarACuentaAccion.bind(
                        null,
                        ficha.parteId,
                        nuevaClaveDeCuenta(),
                        ruta,
                      ),
                      anticipar: registrarElAnticipoAccion.bind(
                        null,
                        ficha.parteId,
                        nuevaClaveDeCuenta(),
                        ruta,
                      ),
                      anularPago: (pagoId) =>
                        anularElPagoACuentaAccion.bind(null, pagoId, nuevaClaveDeCuenta(), ruta),
                      aplicarDesdeElAnticipo: (pagoId) =>
                        aplicarDesdeElAnticipoAccion.bind(null, pagoId, nuevaClaveDeCuenta(), ruta),
                      anularRetencion: (retencionId) =>
                        anularLaRetencionAccion.bind(null, retencionId, nuevaClaveDeCuenta(), ruta),
                    }}
                    textos={textosDeCuenta()}
                    recuperar={
                      // Queda montada aunque no quede saldo: con la hoja abierta tras un rechazo, desmontarla parecería que se registró.
                      saldos !== null && saldos.acciones.recuperar ? (
                        <HojaDeRecuperarSaldo
                          ofrecida={saldos.cuenta.creditosReintegrables.length > 0}
                          accion={recuperarSaldoAccion.bind(
                            null,
                            ficha.parteId,
                            nuevaClaveDeCuenta(),
                            ruta,
                          )}
                          creditos={saldos.cuenta.creditosReintegrables}
                          cajas={cuenta.cajas}
                          hoy={saldos.cuenta.alDia}
                          textos={textosDelSaldo}
                        />
                      ) : null
                    }
                  />
                )}
                {saldos === null ? null : (
                  <SeccionDeEstadoDeCuenta
                    cuenta={saldos.cuenta}
                    textos={textosDelSaldo}
                    nombresDeSucursales={saldos.nombresDeSucursales}
                    anularAjuste={
                      saldos.acciones.ajustar
                        ? (ajusteId) =>
                            anularElAjusteAccion.bind(null, ajusteId, nuevaClaveDeCuenta(), ruta)
                        : null
                    }
                    anularReintegro={
                      saldos.acciones.anularReintegro
                        ? (reintegroId) =>
                            anularElReintegroAccion.bind(
                              null,
                              reintegroId,
                              nuevaClaveDeCuenta(),
                              ruta,
                            )
                        : null
                    }
                  />
                )}
              </>
            )
          }
          acciones={{
            agregarPuntoDeVenta: agregarPuntoDeVentaAccion.bind(null, ficha.parteId),
            pedirPuntoDeVenta: pedirPuntoDeVentaAccion.bind(null, ficha.parteId),
            agregarComprobante: agregarComprobanteAccion.bind(null, ficha.parteId),
            pedirComprobante: pedirComprobanteAccion.bind(null, ficha.parteId),
            dejarDeUsarPuntoDeVenta: (numero) =>
              dejarDeUsarPuntoDeVentaAccion.bind(null, ficha.parteId, numero),
            dejarDeUsarComprobante: (tipo) =>
              dejarDeUsarComprobanteAccion.bind(null, ficha.parteId, tipo),
            resolverPedido: (pedidoId, decision) =>
              resolverPedidoAccion.bind(null, pedidoId, decision),
          }}
        />,
      );
    },
  );
}
