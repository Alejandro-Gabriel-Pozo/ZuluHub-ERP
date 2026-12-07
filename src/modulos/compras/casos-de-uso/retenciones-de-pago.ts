import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { combinarLosDatos } from "../dominio/datos-de-retencion";
import { decidirPorHuella, huellaDeComando } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import { leerDatosDelCertificado, type DatosDelCertificado } from "../dominio/retencion";
import { autorizar, exigirAlcanceDelComprobante, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { exigirAlcanceDeLosCentros } from "./pago-a-cuenta-comun";

type R<S> = Resultado<S, ErrorDeCompras>;

export type EntradaDeAnularRetencion = Readonly<{
  /** Un UUID que genera la pantalla al abrir: es la idempotencia de la anulación. */
  clave: string;
  retencionId: string;
  motivo: string;
}>;
export type SalidaDeAnularRetencion = Readonly<{ anulada: true; yaExistia: boolean }>;

/**
 * Anular UNA retención de un pago sin anular el pago (Compras CP-2a-2; D7 del dueño): queda su espejo con quién, cuándo y por qué (nada se borra); lo que esa retención había imputado a las facturas se deshace en la misma
 * transacción y la deuda de las facturas sube por ese importe. Cancelado = transferido + Σ retenciones vigentes sigue valiendo. Anular una retención no deja sin efecto el certificado ante ARCA (eso es manual). Guard
 * `comprobantes_de_proveedor.anular_pago` y alcance sobre las facturas que imputó y sobre el centro de costo de la retención. Una retención con un saldo ya aplicado frena con `ANTICIPO_APLICADO`. Repetición
 * (`RECHAZA_LA_REPETICION`): anular dos veces es `RETENCION_YA_ANULADA` y no escribe; dos a la vez dejan UNA (la única del espejo). ORDEN DE BLOQUEO: las facturas que imputó por id ascendente y después el libro.
 */
export function armarAnularRetencionDePago(dependencias: DependenciasDeCompras) {
  return async function anularRetencionDePago(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularRetencion,
  ): Promise<R<SalidaDeAnularRetencion>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    if (!esUuid(entrada.clave)) return err("IDENTIFICADOR_INVALIDO");
    if (!esUuid(entrada.retencionId)) return err("RETENCION_NO_ENCONTRADA");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAnularRetencion>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.anular_pago",
          ]);
          if (!permiso.ok) return permiso;
          const hallada = await tx.retencionesDePago.retencionPorId(empresaId, entrada.retencionId);
          if (hallada === null) return err("RETENCION_NO_ENCONTRADA");
          const { retencion } = hallada;
          // Repetir el mismo pedido (misma clave) devuelve lo hecho aunque el estado haya cambiado; la misma clave con otra cosa es `CLAVE_REUTILIZADA`. Otra clave sobre algo ya anulado sigue siendo `RETENCION_YA_ANULADA`.
          const previa = await dependencias.libroDeProveedores.anularRetencionDelPago(
            tx,
            contexto,
            {
              clave: entrada.clave,
              pagoId: retencion.pagoId,
              numero: retencion.numero,
              soloRepeticion: true,
            },
          );
          if (!previa.ok && previa.error === "CLAVE_REUTILIZADA") return err("CLAVE_REUTILIZADA");
          if (previa.ok && previa.valor.yaExistia) {
            const centros = await dependencias.libroDeProveedores.centrosDeCostoDelPagoACuenta(
              tx,
              contexto,
              { pagoId: retencion.pagoId, retenciones: [retencion.numero], soloRetencion: true },
            );
            if (!centros.ok) return err(centros.error);
            const dentro = await exigirAlcanceDeLosCentros(tx, contexto, centros.valor);
            return dentro.ok ? ok({ anulada: true, yaExistia: true }) : dentro;
          }
          if (hallada.pagoAnulado) return err("PAGO_YA_ANULADO");
          if (retencion.anulada) return err("RETENCION_YA_ANULADA");
          const solo = {
            pagoId: retencion.pagoId,
            retenciones: [retencion.numero],
            soloRetencion: true,
          };
          const imputados =
            await dependencias.libroDeProveedores.comprobantesImputadosPorElPagoACuenta(
              tx,
              contexto,
              solo,
            );
          if (!imputados.ok) return err(imputados.error);
          for (const id of imputados.valor) {
            const comprobante = await tx.comprobantesDeProveedor.bloquear(empresaId, id);
            if (comprobante === null) return err("COMPROBANTE_NO_ENCONTRADO");
            const alcance = await exigirAlcanceDelComprobante(tx, contexto, comprobante.id);
            if (!alcance.ok) return alcance;
          }
          const centros = await dependencias.libroDeProveedores.centrosDeCostoDelPagoACuenta(
            tx,
            contexto,
            solo,
          );
          if (!centros.ok) return err(centros.error);
          const alcance = await exigirAlcanceDeLosCentros(tx, contexto, centros.valor);
          if (!alcance.ok) return alcance;
          const enElLibro = await dependencias.libroDeProveedores.anularRetencionDelPago(
            tx,
            contexto,
            {
              clave: entrada.clave,
              pagoId: retencion.pagoId,
              numero: retencion.numero,
            },
          );
          if (!enElLibro.ok) return err(enElLibro.error);
          await tx.retencionesDePago.anularRetencion(empresaId, retencion, {
            por: persona,
            motivo: motivo.valor,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "RETENCION_ANULADA",
            entidad: "retencion_de_pago",
            entidadId: retencion.id,
            antes: { estado: "VIGENTE", tipo: retencion.tipo, importe: retencion.importe },
            despues: { estado: "ANULADA", motivo: motivo.valor },
          });
          return ok({ anulada: true, yaExistia: false });
        },
      ),
    );
  };
}

export type EntradaDeCompletarDatos = Readonly<{
  /** Un UUID que genera la pantalla al abrir: es la idempotencia del pedido. */
  clave: string;
  retencionId: string;
  /** La versión de los datos que vio quien completa (0 = los de la fila original): si alguien completó antes, `DATOS_DE_RETENCION_CAMBIARON`. */
  versionVista: number;
  numeroDeCertificado?: string | null;
  fechaDelCertificado?: string | null;
  regimen?: string | null;
  base?: string | null;
  alicuota?: string | null;
  referencia?: string | null;
  /** Obligatorio solo si pisa un dato que ya estaba informado. */
  motivo?: string;
}>;
export type SalidaDeCompletarDatos = Readonly<{
  version: number;
  yaExistia: boolean;
  yaEstaba: boolean;
}>;

const camposDeHuella = (d: DatosDelCertificado) => [
  d.numeroDeCertificado,
  d.fechaDelCertificado,
  d.regimenOCodigo,
  d.base,
  d.alicuota,
  d.referencia,
];

/**
 * Completar los datos del certificado de una retención (Compras CP-2a-2; S4 del dueño): agrega una VERSIÓN nueva en `dato_de_retencion` con lo que se informó sobre lo vigente; nunca cambia el tipo ni el importe. El motivo es
 * obligatorio SOLO si pisa un dato ya informado (`MOTIVO_REQUERIDO`); completar uno que faltaba no lo pide. El sistema solo guarda: no calcula ni valida contra ARCA. Guard `comprobantes_de_proveedor.pagar` y alcance sobre
 * el centro de costo de la retención. Una retención anulada, o de un pago anulado, no se completa. Repetición (`CLAVE_DE_IDEMPOTENCIA`): misma clave y mismo pedido, `yaExistia`; otro pedido, `CLAVE_REUTILIZADA`. Dos a la vez:
 * gana uno por la única `(retención, número)` de la base y el otro recibe `DATOS_DE_RETENCION_CAMBIARON`.
 */
export function armarCompletarDatosDeRetencion(dependencias: DependenciasDeCompras) {
  return async function completarDatosDeRetencion(
    contexto: ContextoOperativo,
    entrada: EntradaDeCompletarDatos,
  ): Promise<R<SalidaDeCompletarDatos>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.clave) || !esUuid(entrada.retencionId))
      return err("IDENTIFICADOR_INVALIDO");
    if (!Number.isInteger(entrada.versionVista) || entrada.versionVista < 0) {
      return err("RETENCION_INVALIDA");
    }
    const datos = leerDatosDelCertificado(entrada, contexto.ahora);
    if (!datos.ok) return datos;
    let motivo: string | null = null;
    if (entrada.motivo !== undefined) {
      const m = motivoDeAnulacionDesdeTexto(entrada.motivo);
      if (!m.ok) return m;
      motivo = m.valor;
    }
    const huella = huellaDeComando(
      "completar_datos_de_retencion",
      [entrada.retencionId, entrada.versionVista, ...camposDeHuella(datos.valor), motivo],
      [],
    );
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCompletarDatos>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "comprobantes_de_proveedor.pagar",
          ]);
          if (!permiso.ok) return permiso;
          const previa = await tx.retencionesDePago.versionPorClave(empresaId, entrada.clave);
          if (previa !== null) {
            return decidirPorHuella(previa.huella, huella) === "REPETIDA"
              ? ok({ version: previa.numero, yaExistia: true, yaEstaba: false })
              : err("CLAVE_REUTILIZADA");
          }
          const hallada = await tx.retencionesDePago.retencionPorId(empresaId, entrada.retencionId);
          if (hallada === null) return err("RETENCION_NO_ENCONTRADA");
          if (hallada.pagoAnulado) return err("PAGO_YA_ANULADO");
          const { retencion } = hallada;
          if (retencion.anulada) return err("RETENCION_YA_ANULADA");
          const centros = await dependencias.libroDeProveedores.centrosDeCostoDelPagoACuenta(
            tx,
            contexto,
            {
              pagoId: retencion.pagoId,
              retenciones: [retencion.numero],
              soloRetencion: true,
            },
          );
          if (!centros.ok) return err(centros.error);
          const alcance = await exigirAlcanceDeLosCentros(tx, contexto, centros.valor);
          if (!alcance.ok) return alcance;
          const vigente = await tx.retencionesDePago.datosVigentesDe(empresaId, retencion.id);
          if (vigente.version !== entrada.versionVista) return err("DATOS_DE_RETENCION_CAMBIARON");
          const combinacion = combinarLosDatos(vigente.datos, datos.valor);
          if (!combinacion.cambia)
            return ok({ version: vigente.version, yaExistia: false, yaEstaba: true });
          if (combinacion.pisaUnoInformado && motivo === null) return err("MOTIVO_REQUERIDO");
          const numero = vigente.version + 1;
          await tx.retencionesDePago.insertarVersion(empresaId, {
            retencionId: retencion.id,
            numero,
            datos: combinacion.datos,
            motivo,
            clave: entrada.clave,
            huella,
            por: persona,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "RETENCION_DATOS_COMPLETADOS",
            entidad: "retencion_de_pago",
            entidadId: retencion.id,
            antes: { version: vigente.version, ...vigente.datos },
            despues: { version: numero, ...combinacion.datos, motivo },
          });
          return ok({ version: numero, yaExistia: false, yaEstaba: false });
        },
      ),
    );
  };
}
