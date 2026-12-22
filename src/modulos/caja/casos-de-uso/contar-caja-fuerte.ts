import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeATexto, type ImporteJson } from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  decidirConteo,
  decidirSaldoInicial,
  huellaDeConteo,
  huellaDeSaldoInicial,
  type ErrorDeCajaFuerte,
} from "../dominio/caja-fuerte";
import { importeDeEntrada } from "../dominio/importes";
import { decidirPorHuella } from "../dominio/huella";
import { exigirClave, type ErrorDeClave } from "../dominio/idempotencia-de-operacion";
import { motivoObligatorio } from "../dominio/texto";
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

export type EntradaDeArrancarCajaFuerte = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido no duplica nada. */
  claveDeIdempotencia: string;
  cajaFuerteId: string;
  /** Lo que hay en la fuerte al empezar a usar la app: cero o más, en ARS. */
  importe: ImporteJson;
  motivo: string;
}>;

export type EntradaDeContarCajaFuerte = Readonly<{
  claveDeIdempotencia: string;
  cajaFuerteId: string;
  contado: ImporteJson;
  /** El saldo que la pantalla mostraba al contar: si ya no es ese, no se asienta nada. */
  saldoVisto: ImporteJson;
  /** Obligatorio si lo contado no coincide con el saldo. */
  motivo: string | null;
}>;

export type SalidaDeArrancarCajaFuerte = Readonly<{ movimientoId: string; yaExistia: boolean }>;

export type SalidaDeContarCajaFuerte = Readonly<{
  movimientoId: string;
  /** contado − saldo del sistema al contar; `0.00` si coincidió. */
  diferencia: string;
  yaExistia: boolean;
}>;

type ErrorComun =
  | ErrorDeClave
  | ErrorDeCajaFuerte
  | "CAJA_FUERTE_NO_ENCONTRADA"
  | "CLAVE_REUTILIZADA"
  | MotivoDeRechazo
  | EmpresaNoOpera
  | ErrorDeAlcance;

export type ErrorAlArrancarCajaFuerte =
  ErrorComun | "CAJA_FUERTE_YA_ARRANCADA" | ErrorDePersistencia;

export type ErrorAlContarCajaFuerte =
  ErrorComun | "CAJA_FUERTE_SIN_SALDO_INICIAL" | ErrorDePersistencia;

const RESTRICCIONES_DE_ENTRADA = [
  "CLAVE_DE_IDEMPOTENCIA_INVALIDA",
  "IMPORTE_INVALIDO",
  "MOTIVO_INVALIDO",
] as const;

/**
 * El saldo inicial de la fuerte (E1a; dueño, 22/12/2026): una sola vez por fuerte (`CAJA_FUERTE_YA_ARRANCADA`), con `caja_fuerte.administrar`. Repetirlo con la misma clave devuelve lo hecho sin escribir ni
 * auditar; la misma clave con otro contenido, `CLAVE_REUTILIZADA`. Fila del libro y auditoría juntas.
 */
export function armarArrancarCajaFuerte({ transacciones, reglas }: DependenciasDeCaja) {
  return async function arrancarCajaFuerte(
    contexto: ContextoOperativo,
    entrada: EntradaDeArrancarCajaFuerte,
  ): Promise<Resultado<SalidaDeArrancarCajaFuerte, ErrorAlArrancarCajaFuerte>> {
    const { empresaId } = contexto;
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<
          Resultado<SalidaDeArrancarCajaFuerte, ErrorComun | "CAJA_FUERTE_YA_ARRANCADA">
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.arrancarCajaFuerte.accion,
          );
          if (!previo.ok) return previo;
          const fuerte = await cargarCajaFuerte(tx, contexto, entrada.cajaFuerteId);
          if (!fuerte.ok) return fuerte;
          const clave = exigirClave(entrada.claveDeIdempotencia);
          if (!clave.ok) return clave;
          const importe = decidirSaldoInicial(entrada.importe);
          if (!importe.ok) return importe;
          const motivo = motivoObligatorio(entrada.motivo);
          if (!motivo.ok) return motivo;
          const huella = huellaDeSaldoInicial(fuerte.valor.id, importe.valor, motivo.valor);
          const previa = await tx.cajasFuertes.movimientoPorClave(empresaId, clave.valor);
          if (previa !== null) {
            return decidirPorHuella(previa.huella, huella) === "CLAVE_REUTILIZADA"
              ? err("CLAVE_REUTILIZADA")
              : ok({ movimientoId: previa.id, yaExistia: true });
          }
          const { arrancada } = await tx.cajasFuertes.saldo(empresaId, fuerte.valor.id);
          if (arrancada) return err("CAJA_FUERTE_YA_ARRANCADA");

          const movimientoId = await tx.cajasFuertes.insertar({
            empresa: empresaId,
            sucursalId: fuerte.valor.sucursalId,
            cajaFuerteId: fuerte.valor.id,
            clase: "SALDO_INICIAL",
            importe: importe.valor,
            contado: null,
            motivo: motivo.valor,
            sesionId: null,
            movimientoCajaId: null,
            anulaA: null,
            clave: clave.valor,
            huella,
            registradoPor: previo.valor.persona,
            registradoEn: contexto.ahora,
          });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "CAJA_FUERTE_ARRANCADA",
            entidad: "movimiento_de_caja_fuerte",
            entidadId: movimientoId,
            despues: {
              cajaFuerteId: fuerte.valor.id,
              importe: importeATexto(importe.valor),
              motivo: motivo.valor,
            },
          });
          return ok({ movimientoId, yaExistia: false });
        },
      );
    const resultado = await repetirSiOtroGano(ejecutar, UNICAS_DE_LA_CAJA_FUERTE);
    return traducirErrores(resultado, [
      ...RESTRICCIONES_DE_ENTRADA,
      "CAJA_FUERTE_YA_ARRANCADA",
    ] as const);
  };
}

/**
 * El conteo de la fuerte (E1a; DEC-CAJ-129; dueño, 22/12/2026, «si conteo de caja fuerte tambien se hace»): opcional y en cualquier momento, con `caja_fuerte.administrar`. TODO conteo queda asentado, coincida o no
 * (su importe es la diferencia, cero si coincide): así repetirlo devuelve lo hecho y queda quién contó y cuándo. El saldo se lee en la misma transacción que escribe: si cambió desde que la pantalla lo mostró,
 * `CAJA_FUERTE_SALDO_CAMBIO` y no se escribe nada. Nunca se borra ni se corrige: un conteo equivocado se arregla contando otra vez.
 */
export function armarContarCajaFuerte({ transacciones, reglas }: DependenciasDeCaja) {
  return async function contarCajaFuerte(
    contexto: ContextoOperativo,
    entrada: EntradaDeContarCajaFuerte,
  ): Promise<Resultado<SalidaDeContarCajaFuerte, ErrorAlContarCajaFuerte>> {
    const { empresaId } = contexto;
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<
          Resultado<SalidaDeContarCajaFuerte, ErrorComun | "CAJA_FUERTE_SIN_SALDO_INICIAL">
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.contarCajaFuerte.accion,
          );
          if (!previo.ok) return previo;
          const fuerte = await cargarCajaFuerte(tx, contexto, entrada.cajaFuerteId);
          if (!fuerte.ok) return fuerte;
          const clave = exigirClave(entrada.claveDeIdempotencia);
          if (!clave.ok) return clave;
          // La repetición se mira ANTES de comparar con el saldo: el conteo ya asentado cambió el saldo que se había visto.
          const contado = importeDeEntrada(entrada.contado, "NO_NEGATIVO");
          if (!contado.ok) return contado;
          const visto = importeDeEntrada(entrada.saldoVisto, "NO_NEGATIVO");
          if (!visto.ok) return visto;
          const huella = huellaDeConteo(
            fuerte.valor.id,
            contado.valor,
            visto.valor,
            entrada.motivo,
          );
          const previa = await tx.cajasFuertes.movimientoPorClave(empresaId, clave.valor);
          if (previa !== null) {
            return decidirPorHuella(previa.huella, huella) === "CLAVE_REUTILIZADA"
              ? err("CLAVE_REUTILIZADA")
              : ok({
                  movimientoId: previa.id,
                  diferencia: importeATexto(previa.importe),
                  yaExistia: true,
                });
          }
          const { saldo, arrancada } = await tx.cajasFuertes.saldo(empresaId, fuerte.valor.id);
          if (!arrancada) return err("CAJA_FUERTE_SIN_SALDO_INICIAL");
          const conteo = decidirConteo(entrada, saldo);
          if (!conteo.ok) return conteo;

          const movimientoId = await tx.cajasFuertes.insertar({
            empresa: empresaId,
            sucursalId: fuerte.valor.sucursalId,
            cajaFuerteId: fuerte.valor.id,
            clase: "CONTEO",
            importe: conteo.valor.diferencia,
            contado: conteo.valor.contado,
            motivo: conteo.valor.motivo,
            sesionId: null,
            movimientoCajaId: null,
            anulaA: null,
            clave: clave.valor,
            huella,
            registradoPor: previo.valor.persona,
            registradoEn: contexto.ahora,
          });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "CAJA_FUERTE_CONTADA",
            entidad: "movimiento_de_caja_fuerte",
            entidadId: movimientoId,
            antes: { saldo: importeATexto(saldo) },
            despues: {
              cajaFuerteId: fuerte.valor.id,
              contado: importeATexto(conteo.valor.contado),
              diferencia: importeATexto(conteo.valor.diferencia),
              motivo: conteo.valor.motivo,
            },
          });
          return ok({
            movimientoId,
            diferencia: importeATexto(conteo.valor.diferencia),
            yaExistia: false,
          });
        },
      );
    const resultado = await repetirSiOtroGano(ejecutar, UNICAS_DE_LA_CAJA_FUERTE);
    return traducirErrores(resultado, [
      ...RESTRICCIONES_DE_ENTRADA,
      "CAJA_FUERTE_SIN_SALDO_INICIAL",
      "CAJA_FUERTE_SALDO_CAMBIO",
    ] as const);
  };
}
