import { crearGeneradorDeCredenciales } from "../adaptadores/certificados/generador-pkijs";
import { crearLectorDeCertificados } from "../adaptadores/certificados/lector-x509";
import {
  crearCasosDeUsoDeCertificados,
  crearCasosDeUsoDeConfiguracionFiscal,
  crearCasosDeUsoDeFacturacion,
  crearConsultasDeFacturacion,
} from "../modulos/fiscal/publico";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

/**
 * Fiscal (H7): `casosDeUsoDeFacturacion` (emitir factura, nota de crédito y de débito, descartar, reintentar,
 * resincronizar una serie y cambiar el ambiente de un punto de venta) y `consultasDeFacturacion` (listado y detalle de
 * comprobantes y los puntos de venta de la sucursal) y `casosDeUsoDeConfiguracionFiscal` (D-43: datos fiscales y puntos de venta
 * del gerente, con las consultas de esa pantalla dentro de `consultasDeFacturacion`). Cada uno exige SU acción al guard dentro de la transacción: acá no se decide ningún permiso. Quedan
 * AFUERA, a propósito: la regla de emisor (no es uno de los tres temas de la pantalla), los dos trabajos de sistema (`validarComprobante` y `reconciliarComprobantes`, sin guard: son
 * de la cola), la numeración suelta (`reservarNumeroDeComprobante`...: la web entra solo por emitir, h7 §C). El modelo
 * de impresión sale en `consultasDeFacturacion` (`comprobantes.ver`) con la marca vacía de la primera entrega
 * (`conexiones.ts`, `MARCA_DE_IMPRESION_VACIA`, D-112). Las acciones de certificados (generar el pedido y cargar el certificado que
 * devolvió ARCA, `certificados.gestionar`) salen en `casosDeUsoDeCertificados`; su ESTADO, en `consultasDeFacturacion`. Las cadenas de
 * confianza de ARCA con las que se valida un certificado cargado salen de `cadenas-de-confianza-de-arca.ts`: solo la de
 * HOMOLOGACIÓN (verificada por el dueño); la de PRODUCCIÓN está vacía y la carga falla cerrado (`CADENA_NO_CONFIABLE`).
 */
export function armarWebDeFiscal({
  conexiones,
  reglas,
  emision,
  reloj,
  cadenasDeConfianza,
}: BaseDeWeb) {
  return {
    /** Las nueve acciones de facturación que dispara una persona; los trabajos de sistema NO salen por acá. */
    casosDeUsoDeFacturacion: perezoso(() => {
      const casos = crearCasosDeUsoDeFacturacion({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        emision,
        reloj,
      });
      return {
        emitirComprobanteManual: casos.emitirComprobanteManual,
        emitirNotaDeCredito: casos.emitirNotaDeCredito,
        emitirNotaDeDebito: casos.emitirNotaDeDebito,
        descartarComprobante: casos.descartarComprobante,
        reintentarComprobante: casos.reintentarComprobante,
        resincronizarSerie: casos.resincronizarSerie,
        cambiarAmbienteDePuntoDeVenta: casos.cambiarAmbienteDePuntoDeVenta,
        diagnosticarActivacion: casos.diagnosticarActivacion,
        traerDesdeArca: casos.traerDesdeArca,
      };
    }),
    /**
     * La configuración fiscal del gerente (D-43): los datos fiscales (guardar a mano y confirmar) y los puntos de venta (crear, editar,
     * activar y desactivar), cada uno con su acción de `administracion`. La regla del emisor no sale: no es uno de los tres temas.
     */
    casosDeUsoDeConfiguracionFiscal: perezoso(() => {
      const casos = crearCasosDeUsoDeConfiguracionFiscal({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
      });
      return {
        guardarBorradorDeDatosFiscales: casos.guardarBorradorDeDatosFiscales,
        empezarCorreccionDeDatosFiscales: casos.empezarCorreccionDeDatosFiscales,
        confirmarDatosFiscales: casos.confirmarDatosFiscales,
        crearPuntoDeVenta: casos.crearPuntoDeVenta,
        editarPuntoDeVenta: casos.editarPuntoDeVenta,
        activarPuntoDeVenta: casos.activarPuntoDeVenta,
        desactivarPuntoDeVenta: casos.desactivarPuntoDeVenta,
      };
    }),
    /**
     * Las dos acciones del certificado de ARCA, solo del gerente (`certificados.gestionar`, cada una la exige al guard dentro de su
     * transacción): generar el pedido (la clave privada se genera y se guarda cifrada en el servidor, nunca sale) y cargar el
     * certificado que devolvió ARCA. Pide la clave de los certificados (`PEDERNAL_CLAVE_CERTIFICADOS`) recién al armarse, no antes.
     */
    casosDeUsoDeCertificados: perezoso(() => {
      const casos = crearCasosDeUsoDeCertificados({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        cifrador: conexiones.cifradorDeCertificados(),
        generador: crearGeneradorDeCredenciales(),
        lector: crearLectorDeCertificados(cadenasDeConfianza),
      });
      return {
        generarPedidoDeCertificado: casos.generarPedidoDeCertificado,
        cargarCertificado: casos.cargarCertificado,
      };
    }),
    /**
     * Listado y detalle de comprobantes, el modelo de impresión de uno autorizado y los puntos de venta de la sucursal para el filtro
     * (todos `comprobantes.ver`). Las dos de la pantalla de Emitir (si la empresa discrimina IVA y los puntos de venta activos de la
     * sucursal, D-86) son de `comprobantes.emitir_manual`. Y las de la pantalla de Configuración fiscal, solo del gerente: el estado de los
     * certificados de un emisor (`certificados.gestionar`), la lista de lo que falta, los datos fiscales y los puntos de venta de
     * un emisor (`datos_fiscales.editar` y `puntos_de_venta.editar`, de `administracion`).
     */
    consultasDeFacturacion: perezoso(() => {
      const consultas = crearConsultasDeFacturacion({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
      });
      return {
        listarComprobantes: consultas.listarComprobantes,
        listarComprobantesDeUnCliente: consultas.listarComprobantesDeUnCliente,
        listarPuntosDeVentaDeLaSucursal: consultas.listarPuntosDeVentaDeLaSucursal,
        discriminaIvaAlEmitir: consultas.discriminaIvaAlEmitir,
        listarPuntosDeVentaParaEmitir: consultas.listarPuntosDeVentaParaEmitir,
        verComprobante: consultas.verComprobante,
        modeloDeImpresion: consultas.modeloDeImpresion,
        estadoDeCertificados: consultas.estadoDeCertificados,
        estadoDeLaConfiguracionFiscal: consultas.estadoDeLaConfiguracionFiscal,
        datosFiscalesDelEmisor: consultas.datosFiscalesDelEmisor,
        puntosDeVentaDelEmisor: consultas.puntosDeVentaDelEmisor,
      };
    }),
  };
}
