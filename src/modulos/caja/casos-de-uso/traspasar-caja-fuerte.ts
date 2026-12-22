import { createHash } from "node:crypto";
import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeATexto, type ImporteJson } from "../../../primitivas/dinero/importe";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  decidirAnulacionDeTraspaso,
  decidirTraspaso,
  huellaDeAnulacionDeTraspaso,
  huellaDeTraspaso,
  type ErrorDeAnularTraspaso,
  type ErrorDeCajaFuerte,
  type SentidoDeTraspaso,
} from "../dominio/caja-fuerte";
import { decidirPorHuella } from "../dominio/huella";
import { exigirClave, type ErrorDeClave } from "../dominio/idempotencia-de-operacion";
import { importeDeEntrada } from "../dominio/importes";
import { motivoObligatorio } from "../dominio/texto";
import type {
  ErrorAlAnularEgreso,
  ErrorAlAnularIngreso,
  ErrorAlEgresar,
  ErrorAlIngresar,
} from "../egreso/contrato";
import { anularEgresoEnTx, registrarEgresoEnTx } from "../egreso/egreso-por-origen";
import { anularIngresoEnTx, registrarIngresoEnTx } from "../egreso/ingreso-por-origen";
import {
  dejarConstancia,
  prepararCaso,
  repetirSiOtroGano,
  REINTENTOS_EN_LA_SESION_DE_CAJA,
} from "./comun";
import { cargarCajaFuerte, UNICAS_DE_LA_CAJA_FUERTE } from "./comun-de-caja-fuerte";
import type { DependenciasDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import { traducirErrores } from "./traducir";

export type EntradaDeTraspasarCajaFuerte = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido (doble clic, reintento de red) no traspasa dos veces. */
  claveDeIdempotencia: string;
  cajaFuerteId: string;
  /** La caja de la misma sucursal, con su sesión abierta. */
  cajaId: string;
  sentido: SentidoDeTraspaso;
  /** Positivo y en ARS. */
  importe: ImporteJson;
  motivo: string;
}>;

export type SalidaDeTraspasarCajaFuerte = Readonly<{
  movimientoId: string;
  movimientoDeCajaId: string;
  sesionId: string;
  yaExistia: boolean;
}>;

export type EntradaDeAnularTraspasoDeCajaFuerte = Readonly<{
  movimientoId: string;
  motivo: string;
}>;

export type SalidaDeAnularTraspasoDeCajaFuerte = Readonly<{
  anulacionId: string;
  yaExistia: boolean;
}>;

type ErrorComun = MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance;

type ErrorPropioDelTraspaso =
  | ErrorDeClave
  | ErrorDeCajaFuerte
  | ErrorAlEgresar
  | ErrorAlIngresar
  | "CAJA_FUERTE_NO_ENCONTRADA"
  | "CAJA_FUERTE_SIN_SALDO_INICIAL"
  | "CLAVE_REUTILIZADA";

export type ErrorAlTraspasarCajaFuerte = ErrorPropioDelTraspaso | ErrorComun | ErrorDePersistencia;

type ErrorPropioDeLaAnulacion =
  | ErrorDeAnularTraspaso
  | ErrorAlAnularEgreso
  | ErrorAlAnularIngreso
  | "CAJA_FUERTE_NO_ENCONTRADA"
  | "MOVIMIENTO_NO_ENCONTRADO";

export type ErrorAlAnularTraspasoDeCajaFuerte =
  ErrorPropioDeLaAnulacion | ErrorComun | ErrorDePersistencia;

const RESTRICCIONES_ADMITIDAS = [
  "CLAVE_DE_IDEMPOTENCIA_INVALIDA",
  "IMPORTE_INVALIDO",
  "MOTIVO_INVALIDO",
  "CAJA_FUERTE_SIN_SALDO_INICIAL",
  "CAJA_FUERTE_SIN_SALDO_SUFICIENTE",
] as const;

const RESTRICCIONES_ADMITIDAS_AL_ANULAR = [
  "MOTIVO_INVALIDO",
  "MOVIMIENTO_YA_ANULADO",
  "CAJA_FUERTE_SIN_SALDO_SUFICIENTE",
] as const;

/** El origen de la pata de caja de un traspaso: UNO por clave del pedido, con su hash (la clave cruda cabe en 128 y el prefijo de la pata la pasaría). */
function origenDelTraspaso(clave: string) {
  return { tipo: "CAJA_FUERTE", id: createHash("sha256").update(clave).digest("hex") } as const;
}

/** La clave de la anulación de un traspaso: una por traspaso, así repetirla no anula dos veces. */
function claveDeAnulacion(movimientoId: string): string {
  return `anulacion_caja_fuerte_${movimientoId}`;
}

/**
 * Pasar plata de la caja a la fuerte o al revés (E1a; DEC-CAJ-127; dueño, 22/12/2026). En UNA transacción serializable: guard (`caja_fuerte.traspasar`, que autoriza por sí solo la pata de caja), la empresa
 * opera, la fuerte y el alcance de su sucursal, clave y validación, repetición por clave y huella (ANTES de mirar la sesión: un reintento tras el cierre devuelve lo hecho), el saldo de la fuerte y recién ahí la
 * pata de caja (`registrarEgresoEnTx` o `registrarIngresoEnTx`: caja de la MISMA sucursal, sesión y jornada abiertas, y el efectivo de la caja nunca en negativo) y la fila del libro. Las dos patas y su
 * auditoría van juntas o no va nada; la base además rechaza una pata sin la otra.
 */
export function armarTraspasarCajaFuerte({ transacciones, reglas }: DependenciasDeCaja) {
  return async function traspasarCajaFuerte(
    contexto: ContextoOperativo,
    entrada: EntradaDeTraspasarCajaFuerte,
  ): Promise<Resultado<SalidaDeTraspasarCajaFuerte, ErrorAlTraspasarCajaFuerte>> {
    const { empresaId } = contexto;
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<Resultado<SalidaDeTraspasarCajaFuerte, ErrorPropioDelTraspaso | ErrorComun>> => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.traspasarCajaFuerte.accion,
          );
          if (!previo.ok) return previo;
          const fuerte = await cargarCajaFuerte(tx, contexto, entrada.cajaFuerteId);
          if (!fuerte.ok) return fuerte;
          const clave = exigirClave(entrada.claveDeIdempotencia);
          if (!clave.ok) return clave;
          if (!esUuidCanonico(entrada.cajaId)) return err("CAJA_NO_ENCONTRADA");
          const pedido = importeDeEntrada(entrada.importe, "POSITIVO");
          if (!pedido.ok) return pedido;
          const texto = motivoObligatorio(entrada.motivo);
          if (!texto.ok) return texto;
          const huella = huellaDeTraspaso({
            cajaFuerteId: fuerte.valor.id,
            cajaId: entrada.cajaId,
            sentido: entrada.sentido,
            importe: pedido.valor,
            motivo: texto.valor,
          });
          const previa = await tx.cajasFuertes.movimientoPorClave(empresaId, clave.valor);
          if (previa !== null) {
            return decidirPorHuella(previa.huella, huella) === "CLAVE_REUTILIZADA"
              ? err("CLAVE_REUTILIZADA")
              : ok({
                  movimientoId: previa.id,
                  movimientoDeCajaId: previa.movimientoCajaId as string,
                  sesionId: previa.sesionId as string,
                  yaExistia: true,
                });
          }
          const { saldo, arrancada } = await tx.cajasFuertes.saldo(empresaId, fuerte.valor.id);
          if (!arrancada) return err("CAJA_FUERTE_SIN_SALDO_INICIAL");
          const traspaso = decidirTraspaso(entrada, saldo);
          if (!traspaso.ok) return traspaso;

          const pata = {
            cajaId: entrada.cajaId,
            sucursalId: fuerte.valor.sucursalId,
            origen: origenDelTraspaso(clave.valor),
            importe: entrada.importe,
            motivo: traspaso.valor.motivo,
          };
          const enLaCaja =
            traspaso.valor.clase === "DESDE_LA_CAJA"
              ? await registrarEgresoEnTx(tx, contexto, pata)
              : await registrarIngresoEnTx(tx, contexto, pata);
          if (!enLaCaja.ok) return enLaCaja;
          // La pata es de ESTE pedido (su origen sale de la clave): si ya existía sin fila en el libro, la base estaría rota (nacen juntas).
          if (enLaCaja.valor.yaExistia) {
            throw new Error("invariante rota: una pata de traspaso sin su fila en la caja fuerte");
          }

          const movimientoId = await tx.cajasFuertes.insertar({
            empresa: empresaId,
            sucursalId: fuerte.valor.sucursalId,
            cajaFuerteId: fuerte.valor.id,
            clase: traspaso.valor.clase,
            importe: traspaso.valor.importeDeLaFuerte,
            contado: null,
            motivo: traspaso.valor.motivo,
            sesionId: enLaCaja.valor.sesionId,
            movimientoCajaId: enLaCaja.valor.movimientoId,
            anulaA: null,
            clave: clave.valor,
            huella,
            registradoPor: previo.valor.persona,
            registradoEn: contexto.ahora,
          });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "CAJA_FUERTE_TRASPASO_REGISTRADO",
            entidad: "movimiento_de_caja_fuerte",
            entidadId: movimientoId,
            despues: {
              cajaFuerteId: fuerte.valor.id,
              cajaId: entrada.cajaId,
              sesionId: enLaCaja.valor.sesionId,
              movimientoDeCajaId: enLaCaja.valor.movimientoId,
              clase: traspaso.valor.clase,
              importe: importeATexto(traspaso.valor.importe),
              motivo: traspaso.valor.motivo,
            },
          });
          return ok({
            movimientoId,
            movimientoDeCajaId: enLaCaja.valor.movimientoId,
            sesionId: enLaCaja.valor.sesionId,
            yaExistia: false,
          });
        },
      );
    const resultado = await repetirSiOtroGano(ejecutar, UNICAS_DE_LA_CAJA_FUERTE);
    return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
  };
}

/**
 * Anular un traspaso (E1a) con un registro nuevo en los dos lados: vuelve la plata a la caja (o sale de ella) y la fila del libro se contrarresta. Con `caja_fuerte.traspasar`, el mismo motivo para las dos patas,
 * y solo mientras la sesión de caja del traspaso siga ABIERTA (con la caja cerrada la plata no vuelve sola: se cuenta la fuerte o se hace otro traspaso). Repetirlo devuelve la anulación ya hecha.
 */
export function armarAnularTraspasoDeCajaFuerte({ transacciones, reglas }: DependenciasDeCaja) {
  return async function anularTraspasoDeCajaFuerte(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularTraspasoDeCajaFuerte,
  ): Promise<Resultado<SalidaDeAnularTraspasoDeCajaFuerte, ErrorAlAnularTraspasoDeCajaFuerte>> {
    const { empresaId } = contexto;
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<
          Resultado<SalidaDeAnularTraspasoDeCajaFuerte, ErrorPropioDeLaAnulacion | ErrorComun>
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.anularTraspasoDeCajaFuerte.accion,
          );
          if (!previo.ok) return previo;
          const original = await tx.cajasFuertes.movimiento(empresaId, entrada.movimientoId);
          if (original === null) return err("MOVIMIENTO_NO_ENCONTRADO");
          const fuerte = await cargarCajaFuerte(tx, contexto, original.cajaFuerteId);
          if (!fuerte.ok) return fuerte;
          const clave = claveDeAnulacion(original.id);
          const previa = await tx.cajasFuertes.movimientoPorClave(empresaId, clave);
          if (previa !== null) return ok({ anulacionId: previa.id, yaExistia: true });
          const { saldo } = await tx.cajasFuertes.saldo(empresaId, fuerte.valor.id);
          const anulacion = decidirAnulacionDeTraspaso(
            { clase: original.clase, importe: original.importe, anulado: false },
            entrada.motivo,
            saldo,
          );
          if (!anulacion.ok) return anulacion;

          const deLaPata = {
            origen: origenDelTraspaso(original.clave),
            motivo: anulacion.valor.motivo,
          };
          const enLaCaja =
            original.clase === "DESDE_LA_CAJA"
              ? await anularEgresoEnTx(tx, contexto, deLaPata)
              : await anularIngresoEnTx(tx, contexto, deLaPata);
          if (!enLaCaja.ok) return enLaCaja;
          const movimientoCajaId = enLaCaja.valor.anulacionId;
          if (movimientoCajaId === null) {
            throw new Error("invariante rota: un traspaso sin su pata de caja");
          }

          const anulacionId = await tx.cajasFuertes.insertar({
            empresa: empresaId,
            sucursalId: fuerte.valor.sucursalId,
            cajaFuerteId: fuerte.valor.id,
            clase: "ANULACION",
            importe: anulacion.valor.importe,
            contado: null,
            motivo: anulacion.valor.motivo,
            sesionId: original.sesionId,
            movimientoCajaId,
            anulaA: original.id,
            clave,
            huella: huellaDeAnulacionDeTraspaso(original.id, anulacion.valor.motivo),
            registradoPor: previo.valor.persona,
            registradoEn: contexto.ahora,
          });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "CAJA_FUERTE_TRASPASO_ANULADO",
            entidad: "movimiento_de_caja_fuerte",
            entidadId: anulacionId,
            despues: {
              cajaFuerteId: fuerte.valor.id,
              movimientoAnuladoId: original.id,
              movimientoDeCajaId: movimientoCajaId,
              importe: importeATexto(anulacion.valor.importe),
              motivo: anulacion.valor.motivo,
            },
          });
          return ok({ anulacionId, yaExistia: false });
        },
      );
    const resultado = await repetirSiOtroGano(ejecutar, UNICAS_DE_LA_CAJA_FUERTE);
    return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS_AL_ANULAR);
  };
}
