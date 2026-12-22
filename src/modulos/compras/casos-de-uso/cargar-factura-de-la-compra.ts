import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { auditoriaDeLosControles } from "./tope-de-la-diferencia";
import { camposDeHuellaDeFactura, leerFactura } from "../dominio/factura";
import { decidirPorHuella, huellaDeComando } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import { claveDeLaConciliacionDelCambioDeComprobante } from "../dominio/registrar-compra";
import { NIVELES_DE_RECEPCION_INMEDIATA } from "../persistencia/repositorio-de-recepciones";
import { asentarElCargoDeLaFactura } from "./cargo-de-la-factura";
import { autorizar, exigirAlcanceDeSucursal, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { exigirFacturaNueva, guardarFactura, prepararFactura } from "./registrar-compra-apoyo";
import type { AvisoDeCompra } from "./registrar-compra-tipos";

type R<S> = Resultado<S, ErrorDeCompras>;

const directorio = crearDirectorioDePartes();

export type EntradaDeCargarLaFacturaDeLaCompra = Readonly<{
  /** Un UUID que genera la pantalla al abrir: es la idempotencia de la carga. */
  clave: string;
  /** La compra recibida sin facturar. */
  recepcionId: string;
  /** La factura, como la de `registrarCompraConFactura`: cada línea dice a qué renglón de la compra corresponde. */
  factura: unknown;
}>;

export type SalidaDeCargarLaFacturaDeLaCompra = Readonly<{
  comprobanteId: string;
  /** `true`: la misma carga ya estaba hecha (misma clave y mismo contenido): no se escribió ni se auditó nada. */
  yaExistia: boolean;
  avisos: readonly AvisoDeCompra[];
}>;

/**
 * La factura que llega DESPUÉS de la compra (N1/N2; «Recibida sin facturar»). UNA transacción: el comprobante contra los MISMOS renglones recibidos, su conciliación atajo, su cargo en el libro y la auditoría. La recepción, el stock,
 * el costo congelado y las ofertas NO se tocan: lo que entró ya entró. Una compra tiene a lo sumo una factura vigente (`COMPROBANTE_YA_REGISTRADO` con su id); anulada la compra, `RECEPCION_YA_ANULADA`. La empresa tiene que
 * comprar «con factura», como al cargarla en la compra. Guard `comprobantes_de_proveedor.registrar` (el mismo de cargarla en la compra) y alcance sobre la sucursal de la compra.
 * Orden de bloqueo: recepción → comprobante → parte del libro, el mismo de anular y de cambiar el comprobante: cargar y anular la compra a la vez se serializan por la recepción. Repetición: misma clave y mismo contenido devuelve la
 * misma factura (`yaExistia`) sin escribir ni auditar; otro contenido, `CLAVE_REUTILIZADA`.
 * SUPUESTO (DEC-COM-212): el costo del stock queda como se recibió aunque la factura diga otro precio, y una factura por más cantidad que la recibida se acepta (se concilia lo recibido; la deuda es el total de la factura).
 */
export function armarCargarLaFacturaDeLaCompra(dependencias: DependenciasDeCompras) {
  return async function cargarLaFacturaDeLaCompra(
    contexto: ContextoOperativo,
    entrada: EntradaDeCargarLaFacturaDeLaCompra,
  ): Promise<R<SalidaDeCargarLaFacturaDeLaCompra>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.clave) || !esUuid(entrada.recepcionId))
      return err("IDENTIFICADOR_INVALIDO");
    const leida = leerFactura(entrada.factura);
    if (!leida.ok) return leida;
    const factura = leida.valor;
    const huella = huellaDeComando(
      "cargar_la_factura_de_la_compra",
      [entrada.recepcionId, ...camposDeHuellaDeFactura(factura)],
      [],
    );
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCargarLaFacturaDeLaCompra>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.registrar",
          ]);
          if (!permiso.ok) return permiso;
          const recepcion = await tx.recepciones.bloquear(empresaId, entrada.recepcionId);
          if (
            recepcion === null ||
            !recepcion.esAtajo ||
            !(NIVELES_DE_RECEPCION_INMEDIATA as readonly string[]).includes(recepcion.nivel)
          ) {
            return err("RECEPCION_NO_ENCONTRADA");
          }
          const alcance = await exigirAlcanceDeSucursal(
            tx,
            contexto,
            sucursalId(recepcion.sucursalId),
          );
          if (!alcance.ok) return alcance;
          const previa = await tx.comprobantesDeProveedor.porClave(empresaId, entrada.clave);
          if (previa !== null) {
            return (await tx.comprobantesDeProveedor.recepcionIdDe(empresaId, previa.id)) ===
              recepcion.id && decidirPorHuella(previa.huella, huella) === "REPETIDA"
              ? ok({ comprobanteId: previa.id, yaExistia: true, avisos: [] })
              : err("CLAVE_REUTILIZADA");
          }
          if (recepcion.estado === "ANULADA") return err("RECEPCION_YA_ANULADA");
          const configuracion = await tx.configuracionDeCompras.leer(empresaId);
          if (configuracion.nivel !== "CON_COMPROBANTE") {
            return err("FACTURA_NO_CORRESPONDE_AL_NIVEL");
          }
          const vigente = await tx.comprobantesDeProveedor.delaRecepcion(empresaId, recepcion.id);
          if (vigente !== null && vigente.estado !== "ANULADO") {
            return err({ error: "COMPROBANTE_YA_REGISTRADO", comprobanteId: vigente.id });
          }
          const proveedor = await directorio.parteParaOperacion(
            tx,
            empresaId,
            recepcion.proveedorId,
            "PROVEEDOR",
          );
          if (!proveedor.ok) return err("PROVEEDOR_NO_ENCONTRADO");
          const nueva = await exigirFacturaNueva(tx, empresaId, proveedor.valor.id, factura);
          if (!nueva.ok) return nueva;
          const lineas = [];
          for (const l of await tx.recepciones.lineasDe(empresaId, recepcion.id)) {
            const producto = await tx.productosParaCompras.obtener(empresaId, l.productoId);
            if (producto === null) throw new Error("el producto de la compra ya no existe");
            lineas.push({
              cantidadEnStock: l.cantidadEnStock,
              producto: {
                id: producto.id,
                nombre: producto.nombre,
                unidadBaseId: producto.unidadBaseId,
              },
            });
          }
          const preparada = await prepararFactura(
            tx,
            contexto,
            dependencias,
            proveedor.valor,
            factura,
            lineas,
            factura.periodo ?? null,
          );
          if (!preparada.ok) return preparada;
          const comprobanteId = await guardarFactura(tx, {
            empresaId,
            persona,
            recepcionId: recepcion.id,
            proveedorId: proveedor.valor.id,
            nivel: recepcion.nivel,
            clave: entrada.clave,
            huella,
            factura,
            lineas,
            preparada: preparada.valor,
            // Propia de este envío: la de la compra ya puede estar usada por una factura anterior anulada.
            claveDeLaConciliacion: claveDeLaConciliacionDelCambioDeComprobante(
              recepcion.id,
              entrada.clave,
            ),
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "FACTURA_REGISTRADA",
            entidad: "comprobante_de_proveedor",
            entidadId: comprobanteId,
            despues: {
              proveedorId: proveedor.valor.id,
              nivel: recepcion.nivel,
              fechaDelComprobante: factura.fecha,
              lineas: factura.lineas.length,
              totalSegunFactura: preparada.valor.calculado.totalSegunFactura,
              compra: recepcion.id,
              ...auditoriaDeLosControles(preparada.valor),
            },
          });
          // Al final: el libro toma el saldo del proveedor después del comprobante.
          const cargo = await asentarElCargoDeLaFactura(tx, contexto, dependencias, {
            comprobanteId,
            proveedorId: proveedor.valor.id,
            total: preparada.valor.calculado.totalSegunFactura,
            venceEl: factura.vencimientoDePago,
            sucursalId: recepcion.sucursalId,
          });
          if (!cargo.ok) return cargo;
          return ok({ comprobanteId, yaExistia: false, avisos: preparada.valor.avisos });
        },
      ),
    );
  };
}
