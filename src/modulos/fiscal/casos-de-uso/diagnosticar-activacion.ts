import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  motivoDeNoHabilitacion,
  type MotivoDeNoHabilitacion,
  type PuntoDeVentaDeArca,
} from "../dominio/habilitacion-en-arca";
import type { EmisorId, PuntoDeVentaId } from "../dominio/identificadores";
import { hayNumerosUsados } from "../dominio/numeracion";
import { empresaOpera } from "./comun";
import { type DependenciasDeFacturacion, type TxDeFacturacion } from "./contrato-de-facturacion";
import { DECLARACIONES_DE_FACTURACION } from "./declaraciones-de-facturacion";
import type { PuntoDeVentaParaEmision } from "./emision-electronica";
import {
  fallaDeAcceso,
  numerosHabilitadosEnArca,
  type PreguntarAArca,
} from "./puntos-de-venta-de-arca-con-tope";

// =================================================================================================
// Activar facturación: el diagnóstico de los tres pasos (DEC-FIS-049)
// =================================================================================================

export type EntradaDeDiagnosticarActivacion = Readonly<{ puntoDeVentaId: PuntoDeVentaId }>;

export type PasoDeActivacion = "CERTIFICADO" | "SERVICIO" | "PUNTO_DE_VENTA";

/**
 * Por qué falla un paso. Solo nombres: ningún texto de ARCA, credencial de acceso ni certificado sale de acá. Los del punto de venta son los
 * mismos motivos con los que `pasar a producción` lo rechaza (`motivoDeNoHabilitacion`: una regla, un lugar).
 */
export type MotivoDeFallaDeActivacion =
  | "CERTIFICADO_FALTANTE"
  | "CERTIFICADO_VENCIDO"
  | "CERTIFICADO_NO_SIRVE"
  | "CUIT_NO_REPRESENTADA"
  | "SERVICIO_NO_AUTORIZADO"
  | MotivoDeNoHabilitacion;

export type PasoDiagnosticado = Readonly<{
  paso: PasoDeActivacion;
  /** `PENDIENTE`: todavía no se pudo mirar (falló uno anterior o ARCA no respondió). */
  estado: "LISTO" | "FALLA" | "PENDIENTE";
  motivo: MotivoDeFallaDeActivacion | null;
}>;

/**
 * La condición frente al IVA de los datos fiscales vigentes del emisor, solo para elegir qué ruta de ARCA mostrar. `OTRA` es cualquier
 * condición que no es monotributo ni responsable inscripto; `SIN_DATO`, que el emisor no confirmó datos fiscales. Con `OTRA` o
 * `SIN_DATO` la pantalla muestra las dos rutas rotuladas: nunca se adivina una. NO se usa `EmisionTipo` (DEC-FIS-044).
 */
export type CondicionParaLaRuta = "MONOTRIBUTO" | "RESPONSABLE_INSCRIPTO" | "OTRA" | "SIN_DATO";

export type DiagnosticoDeActivacion = Readonly<{
  puntoDeVentaId: PuntoDeVentaId;
  numero: number;
  pasos: readonly [PasoDiagnosticado, PasoDiagnosticado, PasoDiagnosticado];
  /** ARCA no contestó (o no se entendió): ningún paso que dependa de ella se da por bueno ni por malo. */
  arcaNoResponde: boolean;
  /** Los tres pasos en `LISTO`. Orienta a la pantalla: pasar a producción vuelve a verificarlo todo en el servidor (D-77). */
  puedePasar: boolean;
  condicion: CondicionParaLaRuta;
  /**
   * Los números que ARCA tiene para facturar por web services (CAE, sin baja ni bloqueo) y que este punto de venta puede tomar con «Usar»:
   * solo si el suyo no figura, sigue en pruebas y no usó números (DEC-FIS-049). Vacío en cualquier otro caso. Sin repetidos, ascendente.
   */
  numerosDeArcaParaUsar: readonly number[];
}>;

export type ErrorAlDiagnosticarActivacion =
  | "PUNTO_DE_VENTA_NO_ENCONTRADO"
  | "PUNTO_DE_VENTA_YA_EN_PRODUCCION"
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDePersistencia;

const PASOS: readonly PasoDeActivacion[] = ["CERTIFICADO", "SERVICIO", "PUNTO_DE_VENTA"];

function pasos(
  primero: PasoDiagnosticado["estado"],
  segundo: PasoDiagnosticado["estado"],
  tercero: PasoDiagnosticado["estado"],
  falla: Readonly<{ paso: PasoDeActivacion; motivo: MotivoDeFallaDeActivacion }> | null,
): DiagnosticoDeActivacion["pasos"] {
  const estados = [primero, segundo, tercero] as const;
  const [a, b, c] = PASOS.map((paso, i): PasoDiagnosticado => ({
    paso,
    estado: estados[i] as PasoDiagnosticado["estado"],
    motivo: falla !== null && falla.paso === paso ? falla.motivo : null,
  })) as [PasoDiagnosticado, PasoDiagnosticado, PasoDiagnosticado];
  return [a, b, c];
}

function condicionDe(condicionIva: string | null): CondicionParaLaRuta {
  if (condicionIva === null) return "SIN_DATO";
  if (condicionIva === "MONOTRIBUTO") return "MONOTRIBUTO";
  if (condicionIva === "RESPONSABLE_INSCRIPTO") return "RESPONSABLE_INSCRIPTO";
  return "OTRA";
}

type Lectura = Readonly<{
  numero: number;
  emisorId: EmisorId;
  puntoDeVenta: PuntoDeVentaParaEmision;
  certificado: "VIGENTE" | "FALTANTE" | "VENCIDO";
  condicion: CondicionParaLaRuta;
  puedeTomarOtroNumero: boolean;
  /** Los números que el emisor ya tiene en Pedernal (el propio incluido): «Usar» no puede repetir ninguno. */
  numerosOcupados: ReadonlySet<number>;
}>;

async function leer(
  tx: TxDeFacturacion,
  contexto: ContextoOperativo,
  reglas: DependenciasDeFacturacion["reglas"],
  entrada: EntradaDeDiagnosticarActivacion,
): Promise<Resultado<Lectura, Exclude<ErrorAlDiagnosticarActivacion, ErrorDePersistencia>>> {
  const permiso = await exigirAccion(
    reglas,
    DECLARACIONES_DE_FACTURACION.diagnosticarActivacion.accion,
    () => tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const { empresaId, ahora } = contexto;
  const opera = await empresaOpera(tx, empresaId);
  if (!opera.ok) return opera;
  const pv = await tx.puntosDeVenta.obtener(empresaId, entrada.puntoDeVentaId);
  if (pv === null) return err("PUNTO_DE_VENTA_NO_ENCONTRADO");
  if (pv.ambiente === "PRODUCCION") return err("PUNTO_DE_VENTA_YA_EN_PRODUCCION");
  const emisor = await tx.emisores.obtener(empresaId, pv.emisorId);
  // La clave foránea compuesta garantiza que el emisor existe y es de la empresa.
  if (emisor === null) throw new Error(`el emisor ${pv.emisorId} del punto de venta no existe`);
  const certificado = await tx.certificados.vigente(empresaId, pv.emisorId, "PRODUCCION");
  const datos = await tx.datosFiscales.confirmadas(empresaId, pv.emisorId);
  const vigentes = datos[datos.length - 1];
  const series = await tx.series.delPuntoDeVenta(empresaId, pv.id);
  const delEmisor = await tx.puntosDeVenta.listarDelEmisor(empresaId, pv.emisorId);
  return ok({
    numero: pv.numero,
    emisorId: pv.emisorId,
    puntoDeVenta: { cuit: emisor.cuit, numero: pv.numero },
    certificado:
      certificado === null || certificado.venceEn === null
        ? "FALTANTE"
        : certificado.venceEn.getTime() <= ahora.getTime()
          ? "VENCIDO"
          : "VIGENTE",
    condicion: condicionDe(vigentes?.condicionIva ?? null),
    puedeTomarOtroNumero: !hayNumerosUsados(series),
    numerosOcupados: new Set(delEmisor.map((p) => p.numero)),
  });
}

/**
 * «Activar facturación» (DEC-FIS-049): mira, SIN escribir nada, los tres pasos que hacen falta para pasar un punto de venta de pruebas a
 * producción: el certificado de producción del emisor, el servicio de facturación electrónica autorizado para ese certificado y el punto
 * de venta en ARCA. Es solo orientación: `cambiarAmbienteDePuntoDeVenta` vuelve a verificar todo en el servidor al pasar (D-77).
 *
 * Una sola pregunta a ARCA (`FEParamGetPtosVenta`, la misma de D-77) alcanza para los tres: sus errores dicen si el certificado no sirve,
 * si el servicio no está autorizado o si la CUIT no es la del certificado, y su lista dice si el número figura y está habilitado. Si el
 * certificado no está cargado o está vencido, ni se le pregunta. Cada paso muestra su estado; la primera falla deja los siguientes en
 * `PENDIENTE`. Si ARCA no contesta, nada se da por bueno ni por malo (`arcaNoResponde`).
 *
 * Tope de frecuencia: lo que ARCA contestó vale `VIGENCIA_DE_LA_RESPUESTA_DE_ARCA_EN_MS` para el mismo emisor de la misma empresa, y
 * dos pedidos a la vez comparten la misma pregunta: «Revisar de nuevo» a los apurones, o el doble clic, no multiplican las llamadas ni
 * piden credenciales de acceso nuevas (el adaptador ya reutiliza el guardado). El tope vive en memoria de cada proceso: es una protección, no una garantía global.
 *
 * Dos fases, como el pasaje (ADR-007): una transacción de LECTURA con el guard primero, y afuera la llamada a ARCA con tiempo límite.
 * No se guarda ni se devuelve credencial de acceso, certificado ni texto de ARCA: solo estados y motivos con nombre. Repetirlo da lo mismo sin escribir.
 * Previene: mandar a la persona a producción con un paso que ARCA va a rechazar, y que cada clic en «Revisar de nuevo» le pegue a ARCA.
 * Chequeo: `diagnosticar-activacion.test.ts` (cada motivo, ARCA caído, el tope, la lectura sin escribir y el guard).
 */
export function armarDiagnosticarActivacion(
  dependencias: DependenciasDeFacturacion,
  preguntarAArca: PreguntarAArca,
) {
  const { transacciones, reglas } = dependencias;
  return async function diagnosticarActivacion(
    contexto: ContextoOperativo,
    entrada: EntradaDeDiagnosticarActivacion,
  ): Promise<Resultado<DiagnosticoDeActivacion, ErrorAlDiagnosticarActivacion>> {
    const { empresaId } = contexto;
    const lectura = await transacciones.ejecutar({ contexto, soloLectura: true }, (tx) =>
      leer(tx, contexto, reglas, entrada),
    );
    if (!lectura.ok) return lectura;
    const l = lectura.valor;
    const base = {
      puntoDeVentaId: entrada.puntoDeVentaId,
      numero: l.numero,
      condicion: l.condicion,
    };

    if (l.certificado !== "VIGENTE") {
      const motivo = l.certificado === "VENCIDO" ? "CERTIFICADO_VENCIDO" : "CERTIFICADO_FALTANTE";
      return ok({
        ...base,
        pasos: pasos("FALLA", "PENDIENTE", "PENDIENTE", { paso: "CERTIFICADO", motivo }),
        arcaNoResponde: false,
        puedePasar: false,
        numerosDeArcaParaUsar: [],
      });
    }

    const informados = await preguntarAArca(empresaId, l.emisorId, l.puntoDeVenta.cuit);
    if (!informados.ok) {
      const falla = fallaDeAcceso(informados.error);
      if (falla === null) {
        return ok({
          ...base,
          pasos: pasos("PENDIENTE", "PENDIENTE", "PENDIENTE", null),
          arcaNoResponde: true,
          puedePasar: false,
          numerosDeArcaParaUsar: [],
        });
      }
      return ok({
        ...base,
        pasos:
          falla.paso === "CERTIFICADO"
            ? pasos("FALLA", "PENDIENTE", "PENDIENTE", falla)
            : pasos("LISTO", "FALLA", "PENDIENTE", falla),
        arcaNoResponde: false,
        puedePasar: false,
        numerosDeArcaParaUsar: [],
      });
    }

    const motivo = motivoDeNoHabilitacion(informados.valor, l.numero);
    if (motivo === null) {
      return ok({
        ...base,
        pasos: pasos("LISTO", "LISTO", "LISTO", null),
        arcaNoResponde: false,
        puedePasar: true,
        numerosDeArcaParaUsar: [],
      });
    }
    return ok({
      ...base,
      pasos: pasos("LISTO", "LISTO", "FALLA", { paso: "PUNTO_DE_VENTA", motivo }),
      arcaNoResponde: false,
      puedePasar: false,
      // Solo cuando el número no figura: en los demás motivos el punto de venta existe en ARCA y hay que arreglarlo allá.
      numerosDeArcaParaUsar:
        motivo === "NO_FIGURA" && l.puedeTomarOtroNumero
          ? numerosHabilitadosEnArca(informados.valor).filter((n) => !l.numerosOcupados.has(n))
          : [],
    });
  };
}
