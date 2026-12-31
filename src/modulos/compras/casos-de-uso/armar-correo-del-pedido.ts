import { importeDesdeTexto, importeATexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { sucursalId, type EmpresaId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  armarMensajeDelPedido,
  textoDelPedidoParaDescargar,
  nombreDelTipoDeComprobante,
  rotuloDeFactura,
  type DatosDelMensaje,
  type FacturaDelMensaje,
  type MensajeDelPedido,
} from "../dominio/mensaje-del-pedido";
import { nombresDeLosAdjuntos } from "../dominio/nombre-del-adjunto-del-pedido";
import { REGLA_VIGENTE, type ReglaDeReparto } from "../dominio/reparto-del-gasto";
import { repartoDelPedido } from "../dominio/reparto-del-pedido";
import type { TxDeCompras } from "./contrato";

/** Lo que se lee cuando una factura no tiene sucursal (va a la administración central): la palabra ya aprobada, sin textos nuevos. */
const SIN_SUCURSAL = "Administración";

export type ArchivoDelCorreo = Readonly<{
  clave: string;
  nombre: string;
  tipo: string;
  tamano: number;
}>;

type CuentaQueSale = Readonly<{
  titular: string;
  cuitDelTitular: string;
  banco: string;
  cbu: string;
  alias: string | null;
}>;

/**
 * Lee lo que lleva el correo de UN pedido (facturas, sucursales, archivos) y arma el mensaje y los nombres de los adjuntos. No escribe nada. `INCOMPLETO`: falta algo del pedido y no sale ningún correo.
 */
export async function armarCorreoDelPedido(
  tx: TxDeCompras,
  empresaId: EmpresaId,
  pedido: Readonly<{ id: string; numero: number; total: string; nota: string | null }>,
  lineas: readonly Readonly<{ comprobanteId: string; importe: string }>[],
  cuenta: CuentaQueSale | null,
): Promise<
  Resultado<
    Readonly<{
      mensaje: MensajeDelPedido;
      textoParaDescargar: string;
      archivos: readonly ArchivoDelCorreo[];
    }>,
    "INCOMPLETO"
  >
> {
  const nombres = new Map<string, string>();
  const nombreDe = async (id: string | null): Promise<string> => {
    if (id === null) return SIN_SUCURSAL;
    const conocido = nombres.get(id);
    if (conocido !== undefined) return conocido;
    const fila = await tx.sucursales.obtener(empresaId, sucursalId(id));
    const nombre = fila?.nombre ?? SIN_SUCURSAL;
    nombres.set(id, nombre);
    return nombre;
  };
  const facturasDelMensaje: (Omit<FacturaDelMensaje, "tieneArchivo"> & {
    comprobanteId: string;
  })[] = [];
  let proveedor: DatosDelMensaje["proveedor"] | null = null;
  for (const linea of lineas) {
    const c = await tx.comprobantesDeProveedor.obtener(empresaId, linea.comprobanteId);
    if (c === null) return err("INCOMPLETO");
    proveedor ??= { razonSocial: c.proveedorRazonSocial };
    let imputaciones: { sucursalId: string | null; porcentaje: string }[];
    // Solo un gasto reparte entre varias sucursales; el resto va al 100 % y la regla no cambia nada.
    let regla: ReglaDeReparto = REGLA_VIGENTE;
    if ((await tx.gastos.periodoDe(empresaId, c.id)) !== null) {
      const vigente = await tx.gastos.imputacionVigenteDe(empresaId, c.id);
      regla = vigente.regla;
      imputaciones = vigente.filas.map((f) => ({
        sucursalId: f.sucursalId,
        porcentaje: f.porcentaje,
      }));
    } else {
      const recepcionId = await tx.comprobantesDeProveedor.recepcionIdDe(empresaId, c.id);
      const recepcion =
        recepcionId === null ? null : await tx.recepciones.obtener(empresaId, recepcionId);
      imputaciones = [{ sucursalId: recepcion?.sucursalId ?? null, porcentaje: "100" }];
    }
    // Lo que de ESTE pedido le toca a cada sucursal de esta factura: el mismo reparto del gasto, con sus centavos.
    const partes = repartoDelPedido([
      {
        comprobanteId: c.id,
        pedido: importeDesdeTexto(ARS, linea.importe),
        imputaciones,
        regla,
      },
    ]);
    if (!partes.ok) return err("INCOMPLETO");
    facturasDelMensaje.push({
      comprobanteId: c.id,
      nombreDelTipo: nombreDelTipoDeComprobante(c.tipo),
      puntoDeVenta: c.puntoDeVenta,
      numero: c.numero,
      sucursales: await Promise.all(
        partes.valor.map(async (p) => ({
          sucursal: await nombreDe(p.sucursalId),
          importe: importeATexto(p.total),
        })),
      ),
      importe: linea.importe,
      totalDeLaFactura: c.totalSegunFactura,
    });
  }
  if (proveedor === null) return err("INCOMPLETO");
  const adjuntosDelPedido = [];
  for (const a of await tx.pedidosDePago.archivosDe(empresaId, pedido.id)) {
    const adjunto = await tx.adjuntosDeCompras.porId(empresaId, a.adjuntoId);
    if (adjunto === null) return err("INCOMPLETO");
    adjuntosDelPedido.push(adjunto);
  }
  // El nombre con que viaja sale de su factura (proveedor, número y sucursales).
  const facturaDe = new Map(facturasDelMensaje.map((f) => [f.comprobanteId, f]));
  const razonSocial = proveedor.razonSocial;
  const nombresEnElCorreo = nombresDeLosAdjuntos(
    adjuntosDelPedido.map((a) => {
      const f = facturaDe.get(a.objetivo.id);
      return {
        proveedor: razonSocial,
        factura: f === undefined ? "" : rotuloDeFactura(f).corto,
        sucursales: f?.sucursales.map((s) => s.sucursal) ?? [],
        tipo: f === undefined ? "" : a.tipo,
        original: a.nombre,
      };
    }),
  );
  const archivos = adjuntosDelPedido.map((a, n) => ({
    clave: a.claveDelObjeto,
    nombre: nombresEnElCorreo[n] ?? a.nombre,
    tipo: a.tipo,
    tamano: a.tamanoEnBytes,
  }));
  const conArchivo = new Set(adjuntosDelPedido.map((a) => a.objetivo.id));
  const datos: DatosDelMensaje = {
    numeroDelPedido: pedido.numero,
    proveedor,
    facturas: facturasDelMensaje.map((f) => ({
      ...f,
      tieneArchivo: conArchivo.has(f.comprobanteId),
    })),
    total: pedido.total,
    nota: pedido.nota,
    cuenta:
      cuenta === null
        ? null
        : {
            titular: cuenta.titular,
            cuit: cuenta.cuitDelTitular,
            banco: cuenta.banco,
            cbu: cuenta.cbu,
            alias: cuenta.alias,
          },
  };
  return ok({
    mensaje: armarMensajeDelPedido(datos),
    textoParaDescargar: textoDelPedidoParaDescargar(datos),
    archivos,
  });
}
