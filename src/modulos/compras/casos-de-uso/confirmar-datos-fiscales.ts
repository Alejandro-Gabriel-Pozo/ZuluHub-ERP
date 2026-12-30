import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { finDelDiaEnArgentina } from "../dominio/condicion-del-periodo";
import { creditoAlConfirmar } from "../dominio/credito-al-confirmar";
import { huellaDeComando } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import { autorizar, traducir } from "./comun";
import { errorDeCondicionNoDisponible } from "./condicion-del-credito";
import type { DependenciasDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { enElAlcance } from "./vinculos-de-diferencias";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeConfirmarDatosFiscales = Readonly<{
  /** Un UUID que genera la pantalla al abrir: la idempotencia del intento. */
  clave: string;
  comprobanteId: string;
}>;

export type SalidaDeConfirmarDatosFiscales = Readonly<{
  comprobanteId: string;
  creditoFiscal: string;
  /** El mes en que entra el crédito (`AAAA-MM-01`). */
  periodo: string;
  yaExistia: boolean;
}>;

/**
 * «Confirmar» una factura cargada con los datos fiscales sin confirmar (DEC-COM-272): con los datos ya cargados para la fecha del comprobante, queda registrado quién, cuándo, la condición y el crédito que se toma. La factura NO se toca
 * y el costo del stock no se recalcula (se corrige con «Corregir»). El crédito entra en el mes de la confirmación (SUPUESTO, DEC-COM-292). Gerente o administrador (`compras.corregir`) y la factura dentro de su alcance de sucursales.
 * Todo en UNA transacción con su auditoría. Confirmar de nuevo (aunque sea con otra clave) devuelve la misma confirmación sin escribir; dos personas a la vez dejan una.
 */
export function armarConfirmarDatosFiscales(dependencias: DependenciasDeCompras) {
  return async function confirmarDatosFiscales(
    contexto: ContextoOperativo,
    entrada: EntradaDeConfirmarDatosFiscales,
  ): Promise<R<SalidaDeConfirmarDatosFiscales>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.clave) || !esUuid(entrada.comprobanteId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const huella = huellaDeComando("confirmar_datos_fiscales", [entrada.comprobanteId], []);

    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeConfirmarDatosFiscales>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, ["compras.corregir"]);
          if (!permiso.ok) return permiso;
          const factura = await tx.comprobantesDeProveedor.obtener(
            empresaId,
            entrada.comprobanteId,
          );
          if (factura === null || !(await enElAlcance(tx, contexto, factura.id))) {
            return err("COMPROBANTE_NO_ENCONTRADO");
          }
          const previa = await tx.confirmacionesFiscales.de(empresaId, factura.id);
          if (previa !== null) {
            return ok({
              comprobanteId: factura.id,
              creditoFiscal: previa.creditoFiscal,
              periodo: previa.periodo,
              yaExistia: true,
            });
          }
          if (factura.estado === "ANULADO") return err("COMPROBANTE_ANULADO");
          const fecha = factura.fechaDelComprobante;
          if (!factura.datosFiscalesSinConfirmar || fecha === null) return err("SIN_CAMBIOS");
          const condicion = await dependencias.ivaDeLaEmpresa.condicionEn(
            tx,
            contexto,
            finDelDiaEnArgentina(fecha),
          );
          if (condicion === null) {
            return err(await errorDeCondicionNoDisponible(tx, contexto, dependencias, fecha));
          }
          const importes = await tx.detalleDeComprobantes.importesDe(empresaId, factura.id);
          const credito = creditoAlConfirmar(condicion, importes);
          const guardada = await tx.confirmacionesFiscales.insertar(empresaId, {
            comprobanteId: factura.id,
            condicionDeIva: condicion,
            creditoFiscal: credito,
            confirmadoPor: persona,
            clave: entrada.clave,
            huella,
          });
          const hecha = await tx.confirmacionesFiscales.de(empresaId, factura.id);
          if (!guardada || hecha === null) return err("CLAVE_REUTILIZADA");
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "COMPRA_CORREGIDA",
            entidad: "comprobante_de_proveedor",
            entidadId: factura.id,
            antes: { datosFiscales: "SIN_CONFIRMAR" },
            despues: {
              tipo: "DATOS_FISCALES_CONFIRMADOS",
              condicionDeIva: condicion,
              creditoFiscal: credito,
              periodo: hecha.periodo,
            },
          });
          return ok({
            comprobanteId: factura.id,
            creditoFiscal: hecha.creditoFiscal,
            periodo: hecha.periodo,
            yaExistia: false,
          });
        },
      ),
    );
  };
}
