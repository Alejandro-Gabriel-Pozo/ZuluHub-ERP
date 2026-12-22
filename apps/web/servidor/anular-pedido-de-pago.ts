import "server-only";
import { anularElPedidoDePago } from "../../../src/composicion/anular-pedido-de-pago-web";
import type { ResultadoDeAnularPedido } from "../ui/plantillas/compras/pedidos-de-pago/HojaDeAnularPedido.cliente";
import { RUTA_DE_FACTURAS } from "../ui/plantillas/compras/rutas-de-compras";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/** «Anular» un pedido de pago desde la factura: fina (ADR-015): la empresa y quién actúa salen de la SESIÓN; el permiso y todo lo demás los decide el servidor. Si sale bien vuelve a la factura. */
export async function anularElPedidoDelFormulario(
  comprobanteId: string,
  pedidoId: string,
  datos: FormData,
): Promise<ResultadoDeAnularPedido> {
  const r = await conLaEmpresa((contexto) =>
    anularElPedidoDePago(
      { casosDeUso: web.casosDeUsoDeCompras, respuesta: dependenciasDeSesion.respuesta },
      contexto,
      { pedidoId, motivo: textoDe(datos, "motivo") },
    ),
  );
  return r.ok
    ? { estado: "HECHO", ruta: `${RUTA_DE_FACTURAS}/${encodeURIComponent(comprobanteId)}` }
    : { estado: "ERROR", error: r.error };
}
