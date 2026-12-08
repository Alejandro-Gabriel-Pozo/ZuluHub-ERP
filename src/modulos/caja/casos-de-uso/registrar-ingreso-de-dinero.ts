import type { ErrorDeAlcance } from "../../../capacidades/permisos/alcance";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import { decidirControl, registroDeExcepcion } from "../../../capacidades/controles/decision";
import type { ErrorDeControl } from "../../../capacidades/controles/decision";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import { importeAJson, importeATexto, type ImporteJson } from "../../../primitivas/dinero/importe";
import { esUuidCanonico, sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { registrarCobroEnTx } from "../cobrar/registrar-cobro";
import type { ErrorAlCobrar } from "../cobrar/contrato";
import { decidirCajaParaCobrar, decidirSesionParaCobrar } from "../dominio/cobrar";
import type { DatosDelCobro } from "../dominio/datos-del-cobro";
import { decidirPorHuella } from "../dominio/huella";
import { exigirClave, type ErrorDeClave } from "../dominio/idempotencia-de-operacion";
import {
  decidirIngresoDeDinero,
  huellaDelIngresoDeDinero,
  type ErrorDeIngresoDeDinero,
} from "../dominio/ingreso-de-dinero";
import { ORIGEN_DEL_MOVIMIENTO_DE_DINERO } from "../dominio/movimiento-de-dinero";
import {
  dejarConstancia,
  exigirAlcance,
  prepararCaso,
  repetirSiOtroGano,
  REINTENTOS_EN_LA_SESION_DE_CAJA,
} from "./comun";
import type { DependenciasDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import { traducirErrores } from "./traducir";

/** El control de un ingreso sin decir quién pagó (PR-I1): la clave vive en el catálogo de controles; nace en AVISAR (dueño, 18/11/2026). */
const CONTROL_INGRESO_SIN_IDENTIFICAR = "caja.ingreso_sin_identificar" as const;

export type EntradaDeRegistrarIngresoDeDinero = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido (doble clic, reintento de red) no duplica el ingreso. */
  claveDeIdempotencia: string;
  cajaId: string;
  /** «Por qué se cobró»: opcional y libre. */
  concepto?: string | undefined;
  /** Quién pagó: un nombre. `null`: no se dijo (el control pide confirmar y el ingreso queda «sin identificar»). */
  tercero: Readonly<{ nombre?: string | undefined }> | null;
  /** De 1 a 50 cobros, uno por medio (o varios del mismo): la suma es el ingreso. */
  cobros: readonly Readonly<{
    medioDePagoId: string;
    cuentaDeCobroId: string | null;
    importe: ImporteJson;
    datos?: DatosDelCobro | undefined;
  }>[];
  /** Controles que la persona confirmó (hoy solo `caja.ingreso_sin_identificar`). */
  confirmaciones?: readonly string[] | undefined;
}>;

export type SalidaDeRegistrarIngresoDeDinero = Readonly<{
  movimientoDeDineroId: string;
  importe: ImporteJson;
  /** `true`: ya se había registrado con esta clave; no se escribió nada. */
  yaExistia: boolean;
  /** Entró sin decir quién pagó: la lista lo etiqueta «sin identificar». */
  sinIdentificar: boolean;
}>;

type ErrorPropio =
  | ErrorDeClave
  | ErrorDeIngresoDeDinero
  | ErrorAlCobrar
  | ErrorDeControl<typeof CONTROL_INGRESO_SIN_IDENTIFICAR>
  | "CAJA_NO_ENCONTRADA"
  | "CLAVE_REUTILIZADA";

export type ErrorAlRegistrarIngresoDeDinero =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance | ErrorDePersistencia;

/** Restricciones que forman parte del contrato (red de seguridad: antes decide el dominio y la base las repite). */
const RESTRICCIONES_ADMITIDAS = ["CLAVE_DE_IDEMPOTENCIA_INVALIDA", "IMPORTE_INVALIDO"] as const;

/** Las restricciones únicas con las que chocan dos pedidos con la misma clave a la vez: la del acto. */
const UNICAS_DEL_INGRESO = ["movimiento_de_dinero_clave_uk"] as const;

/**
 * Registrar plata que entra a la caja sin ticket ni factura (PR-E1; dueño, 18/11 y 08/12/2026): una seña, una deuda, un adelanto, con cualquier medio y, si se dice, quién pagó. En UNA
 * transacción serializable, con el orden fijo: guard (`ingresos_de_dinero.registrar`: los mismos roles que cobrar un ticket), la empresa opera, la caja y el alcance de su sucursal (la sucursal
 * sale de la caja, nunca de la pantalla), clave y validación del pedido (de 1 a 50 cobros, concepto, quién pagó), idempotencia por clave y huella (con la caja y los cobros completos: un
 * reintento tras el cierre devuelve lo hecho; otra huella con la misma clave → `CLAVE_REUTILIZADA`) y el control `caja.ingreso_sin_identificar` (sin nombre y sin la confirmación →
 * `CONTROL_REQUIERE_CONFIRMACION`, y con ella se audita la excepción). Recién ahí se inserta el acto (ENTRADA, con la sesión abierta tomada `FOR SHARE`) y por cada cobro se llama al puerto de
 * cobrar con el origen del acto (`caja.movimiento_de_dinero`) y el orden 1..n: Caja aplica lo de siempre (sesión y jornada abiertas, medio y cuenta válidos, datos del medio). El acto,
 * sus cobros y la auditoría `INGRESO_DE_DINERO_REGISTRADO` (sin el nombre) van juntos o no va nada; la base repite el cuadre (Σ de los cobros = importe del acto).
 * EXCEPCIÓN a «el puerto de cobrar no se expone»: este caso de uso tiene su propio guard y vive en Caja; la pantalla llama a él, nunca a `registrarCobroEnTx`.
 * Previene: un cobro sin su acto, un ingreso duplicado por un doble clic y plata anotada sin saber de quién es sin que nadie lo confirme. Chequeo: `test/integracion/caja-ingreso-de-dinero.test.ts`.
 */
export function armarRegistrarIngresoDeDinero({ transacciones, reglas }: DependenciasDeCaja) {
  return async function registrarIngresoDeDinero(
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarIngresoDeDinero,
  ): Promise<Resultado<SalidaDeRegistrarIngresoDeDinero, ErrorAlRegistrarIngresoDeDinero>> {
    const { empresaId } = contexto;
    const ejecutar = () =>
      transacciones.ejecutar(
        { contexto, reintentos: REINTENTOS_EN_LA_SESION_DE_CAJA },
        async (
          tx,
        ): Promise<
          Resultado<
            SalidaDeRegistrarIngresoDeDinero,
            ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDeAlcance
          >
        > => {
          const previo = await prepararCaso(
            tx,
            contexto,
            reglas,
            DECLARACIONES.registrarIngresoDeDinero.accion,
          );
          if (!previo.ok) return previo;
          if (!esUuidCanonico(entrada.cajaId)) return err("CAJA_NO_ENCONTRADA");
          const caja = await tx.cajas.obtener(empresaId, entrada.cajaId);
          if (caja === null) return err("CAJA_NO_ENCONTRADA");
          const alcance = await exigirAlcance(tx, contexto, caja.sucursalId);
          if (!alcance.ok) return alcance;
          const clave = exigirClave(entrada.claveDeIdempotencia);
          if (!clave.ok) return clave;
          const ingreso = decidirIngresoDeDinero(entrada);
          if (!ingreso.ok) return ingreso;
          const armado = ingreso.valor;
          for (const cobro of entrada.cobros) {
            if (!esUuidCanonico(cobro.medioDePagoId)) return err("MEDIO_NO_ENCONTRADO");
            if (cobro.cuentaDeCobroId !== null && !esUuidCanonico(cobro.cuentaDeCobroId)) {
              return err("CUENTA_DE_COBRO_NO_ENCONTRADA");
            }
          }

          const terceroNombre = armado.tercero === null ? null : armado.tercero.nombre;
          // Cada cobro con su importe ya validado (el dominio devuelve uno por cobro, en el mismo orden).
          const cobros = entrada.cobros.map((c, i) => {
            const importe = armado.importes[i];
            if (importe === undefined) throw new Error("invariante rota: un cobro sin su importe");
            return {
              medioDePagoId: c.medioDePagoId,
              cuentaDeCobroId: c.cuentaDeCobroId,
              importe,
              datos: c.datos ?? {},
            };
          });
          const huella = huellaDelIngresoDeDinero({
            cajaId: entrada.cajaId,
            concepto: armado.concepto,
            terceroNombre,
            cobros,
          });
          const previa = await tx.movimientosDeDinero.porClave(empresaId, clave.valor);
          const repeticion = decidirPorHuella(previa?.huella ?? null, huella);
          if (repeticion === "CLAVE_REUTILIZADA") return err("CLAVE_REUTILIZADA");
          if (previa !== null) {
            return ok({
              movimientoDeDineroId: previa.id,
              importe: importeAJson(previa.importe),
              yaExistia: true,
              sinIdentificar: previa.terceroNombre === null,
            });
          }

          const sinIdentificar = armado.tercero === null;
          let excepcion: ReturnType<
            typeof decidirControl<typeof CONTROL_INGRESO_SIN_IDENTIFICAR>
          > | null = null;
          if (sinIdentificar) {
            // `true`: el control no depende del plan (no hay perilla); sin configuración de la empresa nace en AVISAR (catálogo de controles).
            const nivel = await tx.niveles.nivel(
              CONTROL_INGRESO_SIN_IDENTIFICAR,
              { empresaId, sucursalId: sucursalId(caja.sucursalId) },
              true,
            );
            excepcion = decidirControl(
              CONTROL_INGRESO_SIN_IDENTIFICAR,
              nivel,
              (entrada.confirmaciones ?? []).filter(
                (c): c is typeof CONTROL_INGRESO_SIN_IDENTIFICAR =>
                  c === CONTROL_INGRESO_SIN_IDENTIFICAR,
              ),
            );
            if (!excepcion.ok) return excepcion;
          }

          // La caja y su sesión: el acto nace con la sesión en la que entran sus cobros (la misma que vuelve a tomar el puerto de cobrar, `FOR SHARE`).
          const cajaAdmitida = decidirCajaParaCobrar({ caja, sucursalPedida: caja.sucursalId });
          if (!cajaAdmitida.ok) return cajaAdmitida;
          const sesionVigente = await tx.sesiones.vigenteDeLaCajaCompartida(empresaId, caja.id);
          const sesionAdmitida = decidirSesionParaCobrar({ cajaId: caja.id, sesionVigente });
          if (!sesionAdmitida.ok) return sesionAdmitida;
          const sesion = sesionVigente as NonNullable<typeof sesionVigente>;

          const movimientoDeDineroId = await tx.movimientosDeDinero.insertar({
            empresa: empresaId,
            sucursalId: sucursalId(caja.sucursalId),
            sesionId: sesion.id,
            sentido: "ENTRADA",
            importe: armado.total,
            categoria: null,
            concepto: armado.concepto,
            motivo: null,
            terceroNombre,
            terceroPersonaId: null,
            referencia: null,
            devuelveA: null,
            movimientoId: null,
            claveDeIdempotencia: clave.valor,
            huella,
            registradoEn: contexto.ahora,
            registradoPor: previo.valor.persona,
          });
          for (const [i, cobro] of cobros.entries()) {
            const cobrado = await registrarCobroEnTx(tx, contexto, {
              origen: { tipo: ORIGEN_DEL_MOVIMIENTO_DE_DINERO, id: movimientoDeDineroId },
              origenOrden: i + 1,
              cajaId: caja.id,
              sucursalId: caja.sucursalId,
              medioDePagoId: cobro.medioDePagoId,
              cuentaDeCobroId: cobro.cuentaDeCobroId,
              importe: cobro.importe,
              datos: cobro.datos,
            });
            if (!cobrado.ok) return err(cobrado.error);
            // El acto es nuevo: sus cobros también. Si ya existían, la base estaría rota.
            if (cobrado.valor.yaExistia) {
              throw new Error("invariante rota: un cobro de un ingreso que ya existía");
            }
          }
          await dejarConstancia(tx, contexto, previo.valor.persona, {
            accion: "INGRESO_DE_DINERO_REGISTRADO",
            entidad: "movimiento_de_dinero",
            entidadId: movimientoDeDineroId,
            despues: {
              sesionId: sesion.id,
              cobros: cobros.length,
              importe: importeATexto(armado.total),
              tercero: armado.tercero === null ? "NINGUNO" : armado.tercero.tipo,
            },
          });
          if (excepcion !== null && excepcion.ok) {
            const registro = registroDeExcepcion(excepcion.valor, {
              entidad: "movimiento_de_dinero",
              entidadId: movimientoDeDineroId,
            });
            await dejarConstancia(tx, contexto, previo.valor.persona, {
              accion: registro.accion,
              entidad: "movimiento_de_dinero",
              entidadId: registro.entidadId,
              despues: registro.despues,
            });
          }
          return ok({
            movimientoDeDineroId,
            importe: importeAJson(armado.total),
            yaExistia: false,
            sinIdentificar,
          });
        },
      );
    const resultado = await repetirSiOtroGano(ejecutar, UNICAS_DEL_INGRESO);
    return traducirErrores(resultado, RESTRICCIONES_ADMITIDAS);
  };
}
