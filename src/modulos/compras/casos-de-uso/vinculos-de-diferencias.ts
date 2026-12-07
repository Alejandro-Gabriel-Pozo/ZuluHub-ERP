import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  cubrirConUnaDevolucion,
  importeComparable,
  importeQueCubreUnComprobante,
  topeDeLaDiferencia,
} from "../dominio/cobertura-de-diferencias";
import { textoDeCantidad, textoDeImporte } from "../dominio/decimal";
import { leerResolucion, pideUnDocumento } from "../dominio/diferencias";
import { decidirPorHuella, huellaDeComando } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import type { ReferenciaDeDocumento } from "../persistencia/repositorio-de-vinculos";
import { autorizar, traducir } from "./comun";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeVincularDocumento = Readonly<{
  /** La clave del gesto (un UUID): repetir el mismo pedido con la misma clave no vincula dos veces. */
  clave: string;
  diferenciaId: string;
  /** Una nota de crédito, una nota de débito o una factura complementaria… */
  comprobanteId?: string | undefined;
  /** …o una línea de una devolución confirmada. Se manda uno solo de los dos. */
  devolucionId?: string | undefined;
  lineaDeDevolucion?: number | undefined;
}>;

export type SalidaDeVincularDocumento = Readonly<{
  vinculoId: string;
  /** `true`: el mismo pedido ya estaba hecho (misma clave y mismo contenido): no se escribió ni se auditó nada. */
  yaEstaba: boolean;
  /** Lo que cubrió este documento, en pesos (texto decimal). */
  importeCubierto: string;
  /** Lo que falta cubrir de la diferencia después de este vínculo, en pesos; «0.00» cuando quedó resuelta. */
  falta: string;
  /** `true`: con este vínculo la diferencia quedó resuelta (la regla la aplica la base). */
  resuelta: boolean;
}>;

function leerReferencia(entrada: EntradaDeVincularDocumento): ReferenciaDeDocumento | null {
  if (entrada.comprobanteId !== undefined) {
    if (entrada.devolucionId !== undefined || entrada.lineaDeDevolucion !== undefined) return null;
    return esUuid(entrada.comprobanteId)
      ? { tipo: "COMPROBANTE", comprobanteId: entrada.comprobanteId }
      : null;
  }
  const linea = entrada.lineaDeDevolucion;
  if (entrada.devolucionId === undefined || !esUuid(entrada.devolucionId)) return null;
  if (linea === undefined || !Number.isInteger(linea) || linea < 1) return null;
  return { tipo: "DEVOLUCION", devolucionId: entrada.devolucionId, linea };
}

const huellaDelVinculo = (diferenciaId: string, referencia: ReferenciaDeDocumento): string =>
  huellaDeComando(
    "VINCULAR_DOCUMENTO_DE_DIFERENCIA",
    referencia.tipo === "COMPROBANTE"
      ? [diferenciaId, "COMPROBANTE", referencia.comprobanteId, null]
      : [diferenciaId, "DEVOLUCION", referencia.devolucionId, referencia.linea],
    [],
  );

/** La diferencia tiene que estar en el alcance de quien pide (el de la FACTURA de origen, como el resto de Compras): fuera de él no existe. Falla cerrado. */
export async function enElAlcance(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  comprobanteDeOrigen: string,
): Promise<boolean> {
  const sucursales = await tx.autorizacion.sucursalesDelActor(contexto);
  return tx.comprobantesDeProveedor.enElAlcance(
    contexto.empresaId,
    comprobanteDeOrigen,
    sucursales,
    contexto.personaId,
  );
}

/**
 * Vincular un documento a una diferencia que espera uno (DIF-1b; DEC-COM-172): una nota de crédito, una nota de débito, una factura complementaria o una línea de una devolución cubre TODO o PARTE
 * de lo que falta. La persona no escribe el importe: lo calcula el servidor (lo que falta de la diferencia o lo que le queda al documento, el menor; la devolución, por cantidad al precio unitario de
 * la diferencia). Guard `diferencias_de_compra.resolver` (gerente y administrador) y el alcance de la factura de origen. Completa lo iniciado: no pide la perilla.
 *
 * Cerraduras, siempre en este orden (el de la base): el documento (FOR SHARE: una anulación a la vez espera), la diferencia (FOR UPDATE) y la cobertura del documento (FOR UPDATE, leída
 * después de la espera: dos diferencias que piden el mismo documento a la vez se reparten lo que hay). Lo que valida la base (proveedor, clase, sentido, artículo, tope de la diferencia y del
 * documento) lo devuelve tipado; la anulación del documento y la de la diferencia deshacen el vínculo con rastro. Repetir (misma clave y mismo contenido) devuelve `yaEstaba` sin escribir ni
 * auditar; la misma clave con otro contenido, `CLAVE_REUTILIZADA`; el mismo documento ya vinculado con otra clave, `DOCUMENTO_YA_VINCULADO`.
 */
export function armarVincularDocumentoDeDiferencia(dependencias: DependenciasDeCompras) {
  return async function vincularDocumentoDeDiferencia(
    contexto: ContextoOperativo,
    entrada: EntradaDeVincularDocumento,
  ): Promise<R<SalidaDeVincularDocumento>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.clave)) return err("IDENTIFICADOR_INVALIDO");
    if (!esUuid(entrada.diferenciaId)) return err("DIFERENCIA_NO_ENCONTRADA");
    const referencia = leerReferencia(entrada);
    if (referencia === null) return err("IDENTIFICADOR_INVALIDO");
    const huella = huellaDelVinculo(entrada.diferenciaId, referencia);
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeVincularDocumento>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "diferencias_de_compra.resolver",
          ]);
          if (!permiso.ok) return permiso;
          // 1) el documento, 2) la diferencia, 3) la cobertura: el orden único de cerraduras.
          const documento = await tx.vinculosDeDiferencia.tomarDocumento(empresaId, referencia);
          if (documento === null || (documento.tipo === "DEVOLUCION" && documento.linea === null)) {
            return err("DOCUMENTO_NO_ENCONTRADO");
          }
          const diferencia = await tx.diferenciasDeCompra.bloquear(empresaId, entrada.diferenciaId);
          if (diferencia === null || !(await enElAlcance(tx, contexto, diferencia.comprobanteId))) {
            return err("DIFERENCIA_NO_ENCONTRADA");
          }
          // El documento también tiene que estar en el alcance de quien pide (uno sin sucursal solo con alcance sobre TODAS): fuera de él no existe.
          const sucursales = await tx.autorizacion.sucursalesDelActor(contexto);
          if (
            !(await tx.vinculosDeDiferencia.documentoEnElAlcance(empresaId, referencia, sucursales))
          ) {
            return err("DOCUMENTO_NO_ENCONTRADO");
          }
          const guardada = await tx.vinculosDeDiferencia.vinculoPorClave(empresaId, entrada.clave);
          const decision = decidirPorHuella(guardada?.huella ?? null, huella);
          if (decision === "CLAVE_REUTILIZADA") return err("CLAVE_REUTILIZADA");
          if (decision === "REPETIDA" && guardada !== null) {
            const cubierto = await tx.vinculosDeDiferencia.cubiertoPorDiferencia(empresaId, [
              diferencia.id,
            ]);
            const falta =
              (topeDeLaDiferencia(diferencia.importeDeDiferencia) ?? 0n) -
              (cubierto.get(diferencia.id) ?? 0n);
            return ok({
              vinculoId: guardada.id,
              yaEstaba: true,
              importeCubierto: textoDeImporte(guardada.importeCubierto),
              falta: textoDeImporte(falta > 0n ? falta : 0n),
              resuelta: diferencia.estado === "RESUELTA",
            });
          }
          if (diferencia.estado === "ANULADA") return err("DIFERENCIA_ANULADA");
          if (diferencia.estado !== "ESPERANDO_DOCUMENTO") {
            return err("DIFERENCIA_NO_ESPERA_DOCUMENTO");
          }
          if (
            (await tx.vinculosDeDiferencia.vinculoVivo(empresaId, diferencia.id, referencia)) !==
            null
          ) {
            return err("DOCUMENTO_YA_VINCULADO");
          }
          const tope = topeDeLaDiferencia(diferencia.importeDeDiferencia);
          if (tope === null)
            throw new Error("el importe de la diferencia guardada no es un decimal");
          // Una diferencia sin importe no tiene con qué cubrirse (no debería esperar un documento: la base lo impide): nunca se vincula nada.
          if (tope === 0n) return err("DIFERENCIA_SIN_IMPORTE");
          const cubiertoAntes =
            (await tx.vinculosDeDiferencia.cubiertoPorDiferencia(empresaId, [diferencia.id])).get(
              diferencia.id,
            ) ?? 0n;
          const falta = tope - cubiertoAntes;

          let importe: bigint;
          let cantidad: string | null = null;
          if (documento.tipo === "COMPROBANTE") {
            const capacidad = importeComparable(documento, diferencia.baseDeComparacion);
            if (capacidad === null)
              throw new Error("el comprobante guardado no tiene importes válidos");
            const cobertura = await tx.vinculosDeDiferencia.tomarCobertura(empresaId, referencia, {
              base: diferencia.baseDeComparacion,
              capacidad,
              capacidadDeCantidad: null,
            });
            // Un documento queda medido con la base del primer vínculo: no se mezclan dos bases en el mismo documento.
            if (cobertura.base !== diferencia.baseDeComparacion) return err("DOCUMENTO_SIN_SALDO");
            const cubre = importeQueCubreUnComprobante({
              tope,
              falta,
              capacidad: cobertura.capacidad as bigint,
              cubierto: cobertura.cubierto as bigint,
            });
            if (!cubre.ok) return cubre;
            importe = cubre.valor;
          } else {
            const linea = documento.linea as NonNullable<typeof documento.linea>;
            const cobertura = await tx.vinculosDeDiferencia.tomarCobertura(empresaId, referencia, {
              base: null,
              capacidad: null,
              capacidadDeCantidad: linea.cantidad,
            });
            const cubre = cubrirConUnaDevolucion({
              importeDeLaDiferencia: diferencia.importeDeDiferencia,
              cantidadDeLaDiferencia: diferencia.cantidadDeDiferencia,
              falta,
              cantidadQueQueda:
                (cobertura.capacidadDeCantidad as bigint) -
                (cobertura.cubiertaDeCantidad as bigint),
            });
            if (!cubre.ok) return cubre;
            importe = cubre.valor.importe;
            cantidad = textoDeCantidad(cubre.valor.cantidad);
          }

          const vinculoId = await tx.vinculosDeDiferencia.insertar(empresaId, {
            diferenciaId: diferencia.id,
            referencia,
            importeCubierto: importe,
            cantidadCubierta: cantidad,
            por: persona,
            clave: entrada.clave,
            huella,
          });
          const despues = await tx.diferenciasDeCompra.obtener(empresaId, diferencia.id);
          if (despues === null) throw new Error("la diferencia vinculada desapareció");
          const faltaDespues = falta - importe;
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "DIFERENCIA_DE_COMPRA_DOCUMENTO_VINCULADO",
            entidad: "diferencia_de_compra",
            entidadId: diferencia.id,
            antes: { estado: "ESPERANDO_DOCUMENTO", cubierto: textoDeImporte(cubiertoAntes) },
            despues: {
              estado: despues.estado,
              vinculoId,
              documento:
                referencia.tipo === "COMPROBANTE"
                  ? referencia.comprobanteId
                  : referencia.devolucionId,
              ...(referencia.tipo === "DEVOLUCION" ? { linea: referencia.linea, cantidad } : {}),
              importeCubierto: textoDeImporte(importe),
              falta: textoDeImporte(faltaDespues > 0n ? faltaDespues : 0n),
            },
          });
          return ok({
            vinculoId,
            yaEstaba: false,
            importeCubierto: textoDeImporte(importe),
            falta: textoDeImporte(faltaDespues > 0n ? faltaDespues : 0n),
            resuelta: despues.estado === "RESUELTA",
          });
        },
      ),
    );
  };
}

export type EntradaDeCambiarLoPedido = Readonly<{
  diferenciaId: string;
  /** Una de las cuatro resoluciones con documento (`NOTA_DE_CREDITO`, `NOTA_DE_DEBITO`, `DEVOLUCION` o `FACTURA_COMPLEMENTARIA`). */
  resolucion: string;
  motivo: string;
}>;

/**
 * Cambiar lo que se pidió de una diferencia que espera un documento (p. ej. de nota de crédito a devolución), con motivo obligatorio, quién y cuándo (auditoría antes y después). Solo mientras
 * espera y SIN ningún documento vinculado, ni parcial (`DIFERENCIA_CON_DOCUMENTO_VINCULADO`); una vez resuelta no se reabre (`DIFERENCIA_YA_RESUELTA`). Guard `diferencias_de_compra.resolver`
 * y el alcance de la factura de origen. Repetir el mismo cambio devuelve `yaEstaba` sin escribir ni auditar. La diferencia se bloquea: cambiar y vincular a la vez dejan a uno solo ganando
 * (si gana el vínculo, el cambio se rechaza; si gana el cambio, el vínculo se valida contra lo nuevo).
 */
export function armarCambiarLoPedidoDeUnaDiferencia(dependencias: DependenciasDeCompras) {
  return async function cambiarLoPedidoDeUnaDiferencia(
    contexto: ContextoOperativo,
    entrada: EntradaDeCambiarLoPedido,
  ): Promise<R<Readonly<{ yaEstaba: boolean }>>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.diferenciaId)) return err("DIFERENCIA_NO_ENCONTRADA");
    const pedida = leerResolucion(entrada.resolucion, entrada.motivo);
    if (!pedida.ok) return pedida;
    if (!pideUnDocumento(pedida.valor.resolucion)) return err("RESOLUCION_INVALIDA");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<Readonly<{ yaEstaba: boolean }>>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "diferencias_de_compra.resolver",
          ]);
          if (!permiso.ok) return permiso;
          const diferencia = await tx.diferenciasDeCompra.bloquear(empresaId, entrada.diferenciaId);
          if (diferencia === null || !(await enElAlcance(tx, contexto, diferencia.comprobanteId))) {
            return err("DIFERENCIA_NO_ENCONTRADA");
          }
          if (diferencia.estado === "ANULADA") return err("DIFERENCIA_ANULADA");
          if (diferencia.estado === "RESUELTA") return err("DIFERENCIA_YA_RESUELTA");
          if (diferencia.estado !== "ESPERANDO_DOCUMENTO") {
            return err("DIFERENCIA_NO_ESPERA_DOCUMENTO");
          }
          if (
            diferencia.resolucion === pedida.valor.resolucion &&
            diferencia.motivo === pedida.valor.motivo
          ) {
            return ok({ yaEstaba: true });
          }
          if ((await tx.vinculosDeDiferencia.contarVivos(empresaId, diferencia.id)) > 0) {
            return err("DIFERENCIA_CON_DOCUMENTO_VINCULADO");
          }
          await tx.diferenciasDeCompra.cambiarLoPedido(empresaId, diferencia.id, {
            por: persona,
            resolucion: pedida.valor.resolucion,
            motivo: pedida.valor.motivo,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "DIFERENCIA_DE_COMPRA_DECISION_CAMBIADA",
            entidad: "diferencia_de_compra",
            entidadId: diferencia.id,
            antes: {
              estado: "ESPERANDO_DOCUMENTO",
              resolucion: diferencia.resolucion,
              motivo: diferencia.motivo,
            },
            despues: {
              estado: "ESPERANDO_DOCUMENTO",
              resolucion: pedida.valor.resolucion,
              motivo: pedida.valor.motivo,
            },
          });
          return ok({ yaEstaba: false });
        },
      ),
    );
  };
}
