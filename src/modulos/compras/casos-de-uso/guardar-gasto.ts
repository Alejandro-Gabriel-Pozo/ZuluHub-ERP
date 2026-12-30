import { REGLA_VIGENTE } from "../dominio/reparto-del-gasto";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import { claseDeComprobante, SELLO_DE_NIVEL_DEL_GASTO } from "../dominio/niveles";
import type { GastoPedido } from "../dominio/gasto";
import { periodoDelGasto } from "../dominio/gasto";
import { columnasDeLosControles } from "./tope-de-la-diferencia";
import type { TxDeCompras } from "./contrato";
import type { FacturaPreparada } from "./registrar-compra-tipos";

/** La unidad de un renglón de gasto: un servicio se factura «por uno» (cantidad 1, precio = neto). */
const UNIDAD_DEL_RENGLON_DE_GASTO = "UNIDAD";

/**
 * Escribe un GASTO: el comprobante (naturaleza `GASTO`, sello de nivel `GASTO`, período), un renglón por rubro (con el nombre del rubro congelado como descripción; sin producto ni recepción), los importes por alícuota,
 * los tributos y la imputación por sucursal. Es la contraparte de `guardarFactura` (la de mercadería): el comprobante, sus importes y sus tributos se guardan igual (las cuentas son las de `calcularComprobante`).
 * Devuelve el id del comprobante. Los porcentajes se guardan con sus dos decimales. No toca el libro: el cargo lo asienta el caso de uso al final de su transacción.
 */
export async function guardarGasto(
  tx: TxDeCompras,
  datos: Readonly<{
    empresaId: EmpresaId;
    persona: PersonaId;
    proveedorId: string;
    clave: string;
    huella: string;
    gasto: GastoPedido;
    preparada: FacturaPreparada;
    /** El nombre de cada rubro, por su id (el que se congela como descripción del renglón). */
    nombresDeLosRubros: ReadonlyMap<string, string>;
    /** Las filas de la imputación, ya con su porcentaje normalizado a dos decimales y en el orden fijo. */
    imputaciones: readonly Readonly<{ sucursalId: string | null; porcentaje: string }>[];
  }>,
): Promise<string> {
  const { empresaId, gasto, preparada } = datos;
  const { factura } = gasto;
  const c = preparada.calculado;
  const comprobanteId = await tx.comprobantesDeProveedor.insertar(empresaId, {
    proveedorId: datos.proveedorId,
    clase: claseDeComprobante(factura.tipo),
    reemplazaAId: null,
    tipo: factura.tipo,
    puntoDeVenta: factura.puntoDeVenta,
    numero: factura.numero,
    fechaDelComprobante: factura.fecha,
    fechaDeVencimientoDePago: factura.vencimientoDePago,
    netoGravado: c.netoGravado,
    noGravado: c.noGravado,
    exento: c.exento,
    iva: c.iva,
    tributosTotal: c.tributosTotal,
    creditoFiscalComputable: c.creditoFiscalComputable,
    totalCalculado: c.totalCalculado,
    totalSegunFactura: c.totalSegunFactura,
    proveedorCuit: preparada.cuit,
    proveedorRazonSocial: preparada.razonSocial,
    letraNoEsperada: preparada.letraNoEsperada,
    nivel: SELLO_DE_NIVEL_DEL_GASTO,
    naturaleza: "GASTO",
    periodo: periodoDelGasto(gasto),
    ...(gasto.periodoDeInformes === undefined
      ? {}
      : { periodoDeInformes: gasto.periodoDeInformes }),
    ...(gasto.factura.enDolares === undefined ? {} : { enDolares: gasto.factura.enDolares }),
    reglaDeReparto: REGLA_VIGENTE,
    ...columnasDeLosControles(preparada),
    esAtajo: false,
    clave: datos.clave,
    huella: datos.huella,
    registradoPor: datos.persona,
  });
  if (comprobanteId === undefined) {
    throw new Error("el gasto chocó con una restricción única que no es la clave ni el duplicado");
  }
  await tx.detalleDeComprobantes.insertarLineas(
    empresaId,
    comprobanteId,
    factura.lineas.map((l, i) => {
      const calculada = c.lineas[i];
      const rubro = gasto.rubros[i];
      const nombre = rubro === undefined ? undefined : datos.nombresDeLosRubros.get(rubro);
      if (calculada === undefined || rubro === undefined || nombre === undefined) {
        throw new Error("el gasto calculado no tiene todas las líneas o un rubro sin nombre");
      }
      return {
        numero: i + 1,
        descripcion: nombre,
        unidad: UNIDAD_DEL_RENGLON_DE_GASTO,
        cantidadFacturada: l.cantidadFacturada,
        precioNeto: l.precioNeto,
        alicuota: calculada.alicuota,
        netoDeLinea: calculada.netoDeLinea,
        ivaDeLinea: calculada.ivaDeLinea,
        recepcionId: null,
        lineaDeRecepcion: null,
        conceptoId: rubro,
      };
    }),
  );
  await tx.detalleDeComprobantes.insertarImportes(empresaId, comprobanteId, c.importesPorAlicuota);
  await tx.detalleDeComprobantes.insertarTributos(
    empresaId,
    comprobanteId,
    c.tributos.map((t, i) => ({
      numero: i + 1,
      tipo: t.tipo,
      descripcion: t.descripcion,
      baseImponible: t.baseImponible,
      alicuota: t.alicuota,
      importe: t.importe,
    })),
  );
  await tx.gastos.insertarImputaciones(
    empresaId,
    comprobanteId,
    datos.imputaciones.map((f, i) => ({
      numero: i + 1,
      sucursalId: f.sucursalId,
      porcentaje: f.porcentaje,
    })),
  );
  return comprobanteId;
}
