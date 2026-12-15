import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { EmisorId } from "../dominio/identificadores";
import { empresaOpera } from "./comun";
import type { DependenciasDeFacturacion } from "./contrato-de-facturacion";
import { DECLARACIONES_DE_FACTURACION } from "./declaraciones-de-facturacion";
import {
  fallaDeAcceso,
  numerosHabilitadosEnArca,
  type PreguntarAArca,
} from "./puntos-de-venta-de-arca-con-tope";

// =================================================================================================
// Traer desde ARCA: los puntos de venta de ARCA que Pedernal todavía no tiene (DEC-FIS-050)
// =================================================================================================

export type EntradaDeTraerDesdeArca = Readonly<{ emisorId: EmisorId }>;

/** Por qué no se pudo preguntar a ARCA: solo nombres (ningún texto de ARCA, credencial de acceso ni certificado). */
export type MotivoDeNoPoderTraer =
  | "CERTIFICADO_FALTANTE"
  | "CERTIFICADO_VENCIDO"
  | "CERTIFICADO_NO_SIRVE"
  | "CUIT_NO_REPRESENTADA"
  | "SERVICIO_NO_AUTORIZADO"
  | "ARCA_NO_RESPONDE";

export type PuntosDeArcaParaTraer =
  | Readonly<{
      estado: "CONSULTADO";
      /** Los de ARCA (CAE, sin baja ni bloqueo) que Pedernal no tiene, por número: ascendentes y sin repetidos. */
      paraTraer: readonly number[];
      /** Los de ARCA (CAE, sin baja ni bloqueo) que el emisor ya tiene en Pedernal, activos o no. */
      yaEstan: readonly number[];
    }>
  | Readonly<{ estado: "SIN_CONSULTAR"; motivo: MotivoDeNoPoderTraer }>;

export type ErrorAlTraerDesdeArca =
  "EMISOR_NO_ENCONTRADO" | MotivoDeRechazo | EmpresaNoOpera | ErrorDePersistencia;

type Lectura = Readonly<{
  cuit: Parameters<PreguntarAArca>[2];
  certificado: "VIGENTE" | "FALTANTE" | "VENCIDO";
  numerosDePedernal: ReadonlySet<number>;
}>;

/**
 * «Traer desde ARCA» (DEC-FIS-050): lista, SIN escribir nada, los puntos de venta que ARCA tiene para facturar por web services (CAE, sin baja ni
 * bloqueo) y que el emisor todavía no tiene en Pedernal, comparados por número. Darlos de alta es otra cosa: lo hace «Agregar» con el caso de uso
 * existente de crear un punto de venta (mismo permiso, `puntos_de_venta.crear`, mismas reglas y auditoría), que los deja en pruebas y sin domicilio.
 * El permiso es el de «Nuevo punto de venta»: el que puede crear uno puede ver qué hay en ARCA para traer.
 *
 * Dos fases, como el pasaje a producción (ADR-007): una transacción de LECTURA con el guard primero (el emisor es de la empresa, el certificado de
 * producción vigente y los números que ya tiene), y afuera la pregunta a ARCA con tiempo límite y el tope de frecuencia compartido con «Activar
 * facturación». Sin certificado de producción vigente ni se le pregunta. Si ARCA no responde o no se entiende, nada se da por bueno (`SIN_CONSULTAR`).
 * La numeración se reconcilia sola: las series de un punto de venta se crean en su primera emisión desde el último autorizado de ARCA.
 * Previene: dar de alta a mano, con el número mal escrito, un punto de venta que ARCA no tiene; y mostrar uno que Pedernal ya tiene.
 * Chequeo: `traer-desde-arca.test.ts`.
 */
export function armarTraerDesdeArca(
  dependencias: DependenciasDeFacturacion,
  preguntarAArca: PreguntarAArca,
) {
  const { transacciones, reglas } = dependencias;

  return async function traerDesdeArca(
    contexto: ContextoOperativo,
    entrada: EntradaDeTraerDesdeArca,
  ): Promise<Resultado<PuntosDeArcaParaTraer, ErrorAlTraerDesdeArca>> {
    const { empresaId, ahora } = contexto;
    const lectura = await transacciones.ejecutar(
      { contexto, soloLectura: true },
      async (
        tx,
      ): Promise<Resultado<Lectura, MotivoDeRechazo | EmpresaNoOpera | "EMISOR_NO_ENCONTRADO">> => {
        const permiso = await exigirAccion(
          reglas,
          DECLARACIONES_DE_FACTURACION.traerDesdeArca.accion,
          () => tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        const opera = await empresaOpera(tx, empresaId);
        if (!opera.ok) return opera;
        const emisor = await tx.emisores.obtener(empresaId, entrada.emisorId);
        if (emisor === null) return err("EMISOR_NO_ENCONTRADO");
        const certificado = await tx.certificados.vigente(empresaId, emisor.id, "PRODUCCION");
        const propios = await tx.puntosDeVenta.listarDelEmisor(empresaId, emisor.id);
        return ok({
          cuit: emisor.cuit,
          certificado:
            certificado === null || certificado.venceEn === null
              ? "FALTANTE"
              : certificado.venceEn.getTime() <= ahora.getTime()
                ? "VENCIDO"
                : "VIGENTE",
          numerosDePedernal: new Set(propios.map((p) => p.numero)),
        });
      },
    );
    if (!lectura.ok) return lectura;
    const l = lectura.valor;

    if (l.certificado !== "VIGENTE") {
      return ok({
        estado: "SIN_CONSULTAR",
        motivo: l.certificado === "VENCIDO" ? "CERTIFICADO_VENCIDO" : "CERTIFICADO_FALTANTE",
      });
    }
    const informados = await preguntarAArca(empresaId, entrada.emisorId, l.cuit);
    if (!informados.ok) {
      const falla = fallaDeAcceso(informados.error);
      return ok({
        estado: "SIN_CONSULTAR",
        motivo: falla === null ? "ARCA_NO_RESPONDE" : falla.motivo,
      });
    }
    const habilitados = numerosHabilitadosEnArca(informados.valor);
    return ok({
      estado: "CONSULTADO",
      paraTraer: habilitados.filter((n) => !l.numerosDePedernal.has(n)),
      yaEstan: habilitados.filter((n) => l.numerosDePedernal.has(n)),
    });
  };
}
