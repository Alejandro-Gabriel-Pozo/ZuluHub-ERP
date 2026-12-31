import "server-only";
import { rutaDelPedidoDePago } from "../ui/plantillas/compras/rutas-de-compras";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  leerLoPedible,
  pedirElPago,
  actualizarElPedido,
  type DependenciasDePedirPagoWeb,
  type LoPedibleParaLaPantalla,
} from "../../../src/composicion/pedir-pago-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDePedirPago } from "../ui/plantillas/compras/pedidos-de-pago/FormularioDePedirPago.cliente";
import { rutaDeLaFichaDelProveedor } from "../ui/plantillas/compras/proveedor/modelo-de-ficha-de-proveedor";
import { envioDePedidosDisponibleAhora, web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";
import {
  diciendoElPermiso,
  errorConElPermisoQueFalta,
  permisosDeLaPersona,
} from "./permisos-de-la-persona";

/**
 * «Pedir el pago de facturas a Administración»: fina (ADR-015). La empresa y quién actúa salen de la SESIÓN; el proveedor y la clave del intento se ligan con `.bind`; del formulario salen solo la nota y las facturas
 * elegidas con su importe (`factura:<id>`). Permiso, alcance, lo pedible, importes y repetición los decide el servidor. Leer NO escribe.
 */
const dependencias: DependenciasDePedirPagoWeb = {
  casosDeUso: web.casosDeUsoDeCompras,
  consultas: web.consultasDeCompras,
  envioConfigurado: envioDePedidosDisponibleAhora,
  respuesta: dependenciasDeSesion.respuesta,
};

export async function cargarLoPedible(
  contexto: ContextoOperativo,
  proveedorId: string,
  reemplaza?: string,
): Promise<Respuesta<LoPedibleParaLaPantalla>> {
  // También al releer la pantalla después de un rechazo: el mensaje nombra el permiso que falta (DEC-PAN-138).
  return diciendoElPermiso(
    contexto,
    await leerLoPedible(dependencias, contexto, proveedorId, reemplaza),
    "pedidos_de_pago.enviar",
  );
}

/** Si se ofrece pedir el pago: el permiso, haya o no correo (DEC-COM-276). Solo ayuda para mostrar: el servidor vuelve a decidir al leer y al enviar. */
export async function ofrecePedirElPago(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("pedidos_de_pago.enviar");
}

/** Si puede elegir el destinatario (para ofrecer el enlace cuando no hay ninguno). */
export async function puedeElegirElDestinatario(contexto: ContextoOperativo): Promise<boolean> {
  const permisos = await permisosDeLaPersona(contexto);
  return permisos !== null && permisos.acciones.includes("pedidos_de_pago.configurar");
}

const CAMPO_DE_FACTURA = "factura:";

function delFormulario(proveedorId: string, clave: string, datos: FormData) {
  const facturas: { comprobanteId: string; importe: string }[] = [];
  for (const [campo, valor] of datos.entries()) {
    if (!campo.startsWith(CAMPO_DE_FACTURA) || typeof valor !== "string") continue;
    facturas.push({ comprobanteId: campo.slice(CAMPO_DE_FACTURA.length), importe: valor });
  }
  // Del navegador sale solo el «sí»: el proveedor es el ligado a la acción.
  const sinArchivosDe = textoDe(datos, "sinArchivos") === "si" ? [proveedorId] : [];
  return { clave, nota: textoDe(datos, "nota"), facturas, sinArchivosDe };
}

export async function enviarElPedidoDelFormulario(
  proveedorId: string,
  clave: string,
  datos: FormData,
): Promise<ResultadoDePedirPago> {
  const r = await conLaEmpresa(async (contexto) =>
    diciendoElPermiso(
      contexto,
      await pedirElPago(dependencias, contexto, delFormulario(proveedorId, clave, datos)),
      "pedidos_de_pago.enviar",
    ),
  );
  return r.ok
    ? {
        estado: "HECHO",
        ruta:
          r.dato.pedidoSinCorreo === null
            ? rutaDeLaFichaDelProveedor(proveedorId)
            : rutaDelPedidoDePago(r.dato.pedidoSinCorreo),
      }
    : { estado: "ERROR", error: r.error };
}

/** El pedido que se reemplaza viaja ligado a la acción; al terminar se va al pedido nuevo. */
export async function actualizarElPedidoDelFormulario(
  proveedorId: string,
  pedidoId: string,
  clave: string,
  datos: FormData,
): Promise<ResultadoDePedirPago> {
  const r = await conLaEmpresa((contexto) =>
    actualizarElPedido(dependencias, contexto, {
      ...delFormulario(proveedorId, clave, datos),
      pedidoId,
    }),
  );
  if (r.ok) return { estado: "HECHO", ruta: rutaDelPedidoDePago(r.dato.pedidoId) };
  // Sin permiso, el mensaje nombra cuál falta (DEC-PAN-138), también si se perdió con la pantalla abierta.
  const error = await conLaEmpresa(async (contexto) => ({
    ok: true as const,
    dato: await errorConElPermisoQueFalta(contexto, r.error, [
      "pedidos_de_pago.enviar",
      "pedidos_de_pago.anular",
    ]),
  }));
  return { estado: "ERROR", error: error.ok ? error.dato : r.error };
}
