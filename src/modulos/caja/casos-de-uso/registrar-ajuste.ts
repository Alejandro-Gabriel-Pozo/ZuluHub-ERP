import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeATexto, type ImporteJson } from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { decidirPorHuella } from "../dominio/huella";
import {
  exigirClave,
  huellaDeAjuste,
  type ErrorDeClave,
} from "../dominio/idempotencia-de-operacion";
import { sumarImportes, type ErrorDeImporte } from "../dominio/importes";
import { validarParDeCobro, type ErrorDeParDeCobro } from "../dominio/medios";
import {
  decidirAjuste,
  decidirEgresoDeEfectivo,
  type ErrorDeEgresoDeEfectivo,
  type ErrorDeJornadaACorregir,
} from "../dominio/movimiento";
import { exigirSesionAbierta } from "../dominio/sesion";
import {
  cargarSesion,
  dejarConstancia,
  prepararCaso,
  repetirSiOtroGano,
  UNICAS_DEL_MOVIMIENTO,
  REINTENTOS_EN_LA_SESION_DE_CAJA,
} from "./comun";
import type { DependenciasDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import { traducirErrores } from "./traducir";

export type EntradaDeRegistrarAjuste = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido (doble clic, reintento de red) no duplica el ajuste. */
  claveDeIdempotencia: string;
  sesionId: string;
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  /** Con signo y distinto de cero: el ajuste suma o resta al esperado del medio. */
  importe: ImporteJson;
  motivo: string;
}>;

export type SalidaDeRegistrarAjuste = Readonly<{
  movimientoId: string;
  /** `true`: ya se había registrado con esta clave; no se escribió nada. */
  yaExistia: boolean;
}>;

type ErrorPropio =
  | ErrorDeClave
  | ErrorDeImporte
  | ErrorDeJornadaACorregir
  | ErrorDeParDeCobro
  | ErrorDeEgresoDeEfectivo
  | "MOTIVO_INVALIDO"
  | "CLAVE_REUTILIZADA"
  | "CORRIGE_JORNADA_NO_ADMITIDO"
  | "SESION_NO_ENCONTRADA"
  | "SESION_EN_CIERRE"
  | "SESION_CERRADA";

export type ErrorAlRegistrarAjuste =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance | ErrorDePersistencia;

/** Errores de restricciones que forman parte del contrato de este caso de uso (red de seguridad: antes decide el dominio). */
const RESTRICCIONES_ADMITIDAS = [
  "CLAVE_DE_IDEMPOTENCIA_INVALIDA",
  "IMPORTE_INVALIDO",
  "MOTIVO_INVALIDO",
  "SESION_NO_ENCONTRADA",
  "MEDIO_NO_ENCONTRADO",
  "CUENTA_DE_COBRO_NO_ENCONTRADA",
] as const;

/**
 * Registrar un ajuste de caja en una sesión abierta (e3 §3.2): dinero real sin otro registro, de cualquier medio, con signo y
 * motivo. Solo gerente y administrador (lo decide el catálogo de permisos). Contexto OPERATIVO con persona, en una transacción serializable,
 * con el orden fijo: guard (`movimientos_caja.ajustar`, bloqueado en solo lectura), la empresa opera, la sesión (con alcance), validación
 * (clave, importe y motivo), idempotencia (la clave, ANTES de mirar el estado), la sesión `ABIERTA`, y el medio y la cuenta (activos, compatibles, de la sucursal).
 * CORREGIR UNA JORNADA CERRADA YA NO SE HACE ACÁ (PR-CAJ-8, DEC-CAJ-115): un ajuste con `corrigeJornada` mezclaba dos fechas de negocio en una fila y movía el efectivo de la
 * sesión de hoy. Se hace con `registrarDiferenciaDeJornadaCerrada`; si quien llama manda `corrigeJornada`, `CORRIGE_JORNADA_NO_ADMITIDO` y no se escribe nada (la base lo impide
 * también para filas nuevas: `movimiento_caja_sin_corrige_jornada_ck`). La huella y la auditoría conservan el campo `corrigeJornada` como constante nula: un ajuste guardado
 * antes tiene su huella calculada con ese campo y repetir su clave tiene que seguir dando `yaExistia`, no `CLAVE_REUTILIZADA` (prueba de paridad).
 * CERRADURA Y PISO DE CERO (PR-CAJ-7; DEC-CAJ-114): un ajuste NEGATIVO en EFECTIVO sin cuenta SACA plata, así que, DESPUÉS de la repetición y antes de leer el efectivo, toma la sesión `FOR UPDATE` (mira el estado
 * de ESA sesión ya bloqueada: una cerrada no se puede bloquear y se rechaza igual por su estado) y, si el efectivo esperado quedaría por debajo de cero, `CAJA_SIN_EFECTIVO_SUFICIENTE` y no escribe nada. Un ajuste
 * positivo o el de otro medio no toman la cerradura ni miden el piso; ninguno se salta el piso por otra vía.
 * El ajuste y su auditoría `AJUSTE_REGISTRADO` van en la misma transacción; no lleva la clave ni la huella.
 */
export function armarRegistrarAjuste({ transacciones, reglas }: DependenciasDeCaja) {
  return async function registrarAjuste(
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarAjuste,
  ): Promise<Resultado<SalidaDeRegistrarAjuste, ErrorAlRegistrarAjuste>> {
    const { empresaId, ahora } = contexto;
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<
          Resultado<
            SalidaDeRegistrarAjuste,
            ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance
          >
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.registrarAjuste.accion,
          );
          if (!previo.ok) return previo;
          // La vía vieja ya no existe (el tipo no la tiene; esto cubre a quien llega sin pasar por el tipo, p. ej. un cuerpo de pedido): nada se lee ni se escribe.
          const viejo = (entrada as { corrigeJornada?: unknown }).corrigeJornada;
          if (viejo !== undefined && viejo !== null) return err("CORRIGE_JORNADA_NO_ADMITIDO");
          const sesion = await cargarSesion(tx, contexto, entrada.sesionId);
          if (!sesion.ok) return sesion;
          const clave = exigirClave(entrada.claveDeIdempotencia);
          if (!clave.ok) return clave;

          const ajuste = decidirAjuste({
            importe: entrada.importe,
            motivo: entrada.motivo,
            corrigeJornada: null,
            jornadaACorregir: null,
            fechaDeLaSesion: sesion.valor.fechaDeNegocio,
          });
          if (!ajuste.ok) return ajuste;

          const huella = huellaDeAjuste({
            sesionId: sesion.valor.id,
            medioDePagoId: entrada.medioDePagoId,
            cuentaDeCobroId: entrada.cuentaDeCobroId,
            importe: ajuste.valor.importe,
            motivo: ajuste.valor.motivo,
            corrigeJornada: null,
          });
          const previa = await tx.movimientos.obtenerPorClave(empresaId, clave.valor);
          const repeticion = decidirPorHuella(previa?.huella ?? null, huella);
          if (repeticion === "CLAVE_REUTILIZADA") return err("CLAVE_REUTILIZADA");
          if (previa !== null) return ok({ movimientoId: previa.id, yaExistia: true });

          const efectivo = await tx.mediosDePago.obtenerEfectivo(empresaId);
          if (efectivo === null) throw new Error("invariante rota: una sesión sin medio efectivo");
          const sacaEfectivo =
            ajuste.valor.importe.unidades < 0n &&
            entrada.medioDePagoId === efectivo.id &&
            entrada.cuentaDeCobroId === null;
          // La cerradura DESPUÉS de la repetición y ANTES de leer el efectivo; el estado que se mira es el de la sesión ya bloqueada (una cerrada no se bloquea: se rechaza por su estado).
          const bloqueada = sacaEfectivo
            ? await tx.sesiones.obtenerParaEgresar(empresaId, sesion.valor.id)
            : null;
          const abierta = exigirSesionAbierta((bloqueada ?? sesion.valor).estado);
          if (!abierta.ok) return abierta;

          const medio = await tx.mediosDePago.obtener(empresaId, entrada.medioDePagoId);
          const cuenta =
            entrada.cuentaDeCobroId === null
              ? null
              : await tx.cuentasDeCobro.obtener(empresaId, entrada.cuentaDeCobroId);
          const par = validarParDeCobro({
            medio,
            cuentaDeCobroId: entrada.cuentaDeCobroId,
            cuenta,
            sucursalDeLaCaja: sesion.valor.sucursalId,
          });
          if (!par.ok) return par;

          if (sacaEfectivo) {
            const delEfectivo = (await tx.movimientos.paraSumar(empresaId, sesion.valor.id)).filter(
              (m) => m.medioDePagoId === efectivo.id && m.cuentaDeCobroId === null,
            );
            const piso = decidirEgresoDeEfectivo(
              sumarImportes(delEfectivo.map((m) => m.importe)),
              ajuste.valor.importe,
            );
            if (!piso.ok) return piso;
          }

          const movimientoId = await tx.movimientos.insertar({
            empresa: empresaId,
            sesionId: sesion.valor.id,
            clase: "AJUSTE",
            medioDePagoId: entrada.medioDePagoId,
            cuentaDeCobroId: entrada.cuentaDeCobroId,
            importe: ajuste.valor.importe,
            motivo: ajuste.valor.motivo,
            anulaA: null,
            corrigeJornada: null,
            registradoEn: ahora,
            registradoPor: previo.valor.persona,
            claveDeIdempotencia: clave.valor,
            huella,
          });
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "AJUSTE_REGISTRADO",
            entidad: "movimiento_caja",
            entidadId: movimientoId,
            despues: {
              sesionId: sesion.valor.id,
              medioDePagoId: entrada.medioDePagoId,
              cuentaDeCobroId: entrada.cuentaDeCobroId,
              importe: importeATexto(ajuste.valor.importe),
              motivo: ajuste.valor.motivo,
              corrigeJornada: null,
            },
          });
          return ok({ movimientoId, yaExistia: false });
        },
      );
    const resultado = await repetirSiOtroGano(ejecutar, UNICAS_DEL_MOVIMIENTO);
    return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
  };
}
