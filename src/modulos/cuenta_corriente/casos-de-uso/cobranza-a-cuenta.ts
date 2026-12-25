import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ClaveAccion } from "../../../capacidades/modulos/catalogo";
import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import type { Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia, Transacciones } from "../../../puertos/transacciones";
import { ERRORES_DEL_LIBRO, traducirErroresDelLibro } from "../../saldos_de_partes/publico";
import {
  cobrarAlClienteEnTx,
  UNICAS_DE_LA_COBRANZA,
  type EntradaDeCobrarACuenta,
  type ErrorAlCobrarAlClienteEnTx,
  type SalidaDeCobrarACuenta,
  type TxDeCobranzaACuenta,
} from "./cobrar-al-cliente-en-tx";
import type { AlcanceDeLaDeuda } from "./cargos-para-el-reparto";
import { prepararCaso, repetirSiOtroGano } from "./comun";
import { DECLARACIONES_DE_COBRANZA_A_CUENTA } from "./declaraciones-de-cobranza-a-cuenta";
import type { CajaParaCuentaCorriente } from "./puertos-de-caja";

export type { EntradaDeCobrarACuenta, SalidaDeCobrarACuenta, TxDeCobranzaACuenta };

export type DependenciasDeCobranzaACuenta<Tx extends TxDeCobranzaACuenta> = Readonly<{
  transacciones: Transacciones<Tx>;
  reglas: ReglasDeEmpresa;
  caja: CajaParaCuentaCorriente<Tx>;
}>;

export type ErrorAlCobrarACuenta =
  ErrorAlCobrarAlClienteEnTx | MotivoDeRechazo | EmpresaNoOpera | ErrorDePersistencia;

/**
 * Cobrar a cuenta (T1b; brief PR-CCB-1 §3.1; CC-010 del dueño a 015; DEC-CCL-011 y 012): un cliente identificado paga cualquier importe, sin ticket. En UNA transacción serializable:
 *  1. el guard `cuenta_corriente.cobrar_a_cuenta` y además `ingresos_de_dinero.registrar` de Caja (P-V3-3: rigen los permisos de Caja), la empresa opera y la persona;
 *  2. el cliente: existe en la empresa, está ACTIVO, no es un atajo y tiene el rol de cliente activo (si no, `CLIENTE_NO_IDENTIFICADO`); la ficha de cuenta NO hace falta (suspender no impide
 *     cobrarle y a uno sin deuda se le puede cobrar para que quede a favor, CC-015 del dueño);
 *  3. el ingreso de dinero en Caja por el puerto (turno abierto, medios, piso, idempotencia: las reglas de Caja), con la clave derivada del pedido; si ya existía, se devuelve lo hecho;
 *  4. los cargos abiertos del cliente LEÍDOS en esta transacción serializable (dos cobranzas a la vez del mismo cliente: una aborta con 40001 y el reintento ve a la otra; los topes de la
 *     imputación los repite la base): si alguno es de una sucursal fuera del alcance de quien cobra, se rechaza;
 *  5. el reparto puro (`repartirLaCobranza`, lo más antiguo primero) y los asientos con el origen del ingreso: COBRANZA (−, orden 1) por lo imputado, imputada a esos cargos, y
 *     CREDITO_A_FAVOR (−, orden 2, sin vencimiento) por el excedente;
 *  6. la auditoría `COBRANZA_A_CUENTA_REGISTRADA`. Todo o nada.
 * El permiso de Caja y los pasos 2 a 6 los hace `cobrarAlClienteEnTx`: acá quedan la acción propia, la empresa, la transacción, el reintento y la traducción de errores.
 */
/** Lo común de cobrar a la deuda: la acción, la empresa, la transacción, el reintento y la traducción de errores. */
function armarElCobro<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobranzaACuenta<Tx>,
  accion: ClaveAccion,
  alcanceDeLaDeuda: AlcanceDeLaDeuda,
) {
  return async (
    contexto: ContextoOperativo,
    entrada: EntradaDeCobrarACuenta,
  ): Promise<Resultado<SalidaDeCobrarACuenta, ErrorAlCobrarACuenta>> => {
    return traducirErroresDelLibro(
      await repetirSiOtroGano(
        () =>
          d.transacciones.ejecutar(
            { contexto },
            async (
              tx,
            ): Promise<
              Resultado<
                SalidaDeCobrarACuenta,
                ErrorAlCobrarAlClienteEnTx | MotivoDeRechazo | EmpresaNoOpera
              >
            > => {
              const previo = await prepararCaso(tx, contexto, d.reglas, accion);
              if (!previo.ok) return previo;
              return cobrarAlClienteEnTx(
                d,
                tx,
                contexto,
                previo.valor.persona,
                "A_DEUDA",
                entrada,
                alcanceDeLaDeuda,
              );
            },
          ),
        UNICAS_DE_LA_COBRANZA,
      ),
      ERRORES_DEL_LIBRO,
    );
  };
}

export function armarCobrarACuenta<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobranzaACuenta<Tx>,
) {
  const cobrar = armarElCobro(
    d,
    DECLARACIONES_DE_COBRANZA_A_CUENTA.cobrarACuenta.accion,
    "TODA_O_NADA",
  );
  return async function cobrarACuenta(
    contexto: ContextoOperativo,
    { claveDeIdempotencia, clienteId, cajaId, cobros }: EntradaDeCobrarACuenta,
  ): Promise<Resultado<SalidaDeCobrarACuenta, ErrorAlCobrarACuenta>> {
    // Campo por campo: «Cobrar a cuenta» no elige deudas (`primero` no pasa).
    return cobrar(contexto, { claveDeIdempotencia, clienteId, cajaId, cobros });
  };
}

/**
 * Cobrar deuda (DEC-CCL-030): como cobrar a cuenta, con dos diferencias que fija este código y no el pedido: solo cuenta la deuda de las sucursales que ve quien cobra (el resto ni se cobra ni se
 * toca) y no se cobra más que ese total. Puede marcar qué deudas se saldan primero (`primero`).
 */
export function armarCobrarDeuda<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobranzaACuenta<Tx>,
) {
  return armarElCobro(d, DECLARACIONES_DE_COBRANZA_A_CUENTA.cobrarDeuda.accion, "SOLO_LO_VISIBLE");
}
