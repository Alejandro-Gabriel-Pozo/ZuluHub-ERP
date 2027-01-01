import type { MotivoDeRechazo } from "../../../capacidades/permisos/guard";
import type { ContextoOperativo } from "../../../contexto/contexto";
import type { EmpresaNoOpera } from "../../../contexto/estados";
import {
  importeATexto,
  importeDesdeJson,
  type Importe,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import { exigirClave } from "../../../primitivas/libro/publico";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import {
  ERRORES_DEL_LIBRO,
  deshacerImputacionEnTx,
  traducirErroresDelLibro,
  imputarEnTx,
  type ErrorDelLibro,
} from "../../saldos_de_partes/publico";
import { claveDeLaAplicacion, creditoAplicable } from "../dominio/cobranza-a-cuenta";
import { asientoVisible } from "./cargos-para-el-reparto";
import type { DependenciasDeCobranzaACuenta, TxDeCobranzaACuenta } from "./cobranza-a-cuenta";
import { prepararCaso, repetirSiOtroGano } from "./comun";
import { DECLARACIONES_DE_COBRANZA_A_CUENTA } from "./declaraciones-de-cobranza-a-cuenta";

export type EntradaDeAplicarSaldoAFavor = Readonly<{
  /** La genera la pantalla al abrir el formulario: repetir el pedido no aplica dos veces. */
  claveDeIdempotencia: string;
  /** El asiento del saldo a favor (CREDITO_A_FAVOR) y el del cargo, del MISMO cliente. */
  creditoId: string;
  cargoId: string;
  importe: ImporteJson;
}>;

export type SalidaDeAplicarSaldoAFavor = Readonly<{ yaExistia: boolean }>;

type ErrorPropio =
  | ErrorDelLibro
  | "CLAVE_DE_IDEMPOTENCIA_INVALIDA"
  | "CREDITO_NO_ENCONTRADO"
  | "CARGO_NO_ENCONTRADO"
  /** El crédito no es un saldo a favor (una seña, una cobranza): no se aplica a mano. */
  | "CREDITO_NO_APLICABLE"
  | "CLIENTES_DISTINTOS";

export type ErrorAlAplicarSaldoAFavor =
  ErrorPropio | MotivoDeRechazo | EmpresaNoOpera | ErrorDePersistencia;

/**
 * Aplicar (o deshacer la aplicación de) un saldo a favor a un cargo del mismo cliente (T1b; CC-012 del dueño: MANUAL). En UNA transacción serializable: el guard
 * `cuenta_corriente.aplicar_saldo_a_favor`, la empresa opera, la clave, los dos asientos (de la empresa, originales, del mismo cliente, A_COBRAR; el crédito tiene que ser un
 * CREDITO_A_FAVOR: la SEÑA y las cobranzas no se aplican a mano, `creditoAplicable`; el cargo, un asiento que suma) y la imputación del libro, que impone los topes en la base
 * (`CREDITO_INSUFICIENTE`: ni más que el crédito ni más que lo pendiente del cargo; dos aplicaciones a la vez: una falla). Idempotente por la clave del pedido.
 */
export function armarAplicarSaldoAFavor<Tx extends TxDeCobranzaACuenta>(
  d: DependenciasDeCobranzaACuenta<Tx>,
  operacion: "APLICAR" | "DESHACER",
) {
  return async function aplicarSaldoAFavor(
    contexto: ContextoOperativo,
    entrada: EntradaDeAplicarSaldoAFavor,
  ): Promise<Resultado<SalidaDeAplicarSaldoAFavor, ErrorAlAplicarSaldoAFavor>> {
    return traducirErroresDelLibro(
      await repetirSiOtroGano(
        () =>
          d.transacciones.ejecutar(
            { contexto },
            async (
              tx,
            ): Promise<
              Resultado<SalidaDeAplicarSaldoAFavor, ErrorPropio | MotivoDeRechazo | EmpresaNoOpera>
            > => {
              const previo = await prepararCaso(
                tx,
                contexto,
                d.reglas,
                operacion === "APLICAR"
                  ? DECLARACIONES_DE_COBRANZA_A_CUENTA.aplicarSaldoAFavor.accion
                  : DECLARACIONES_DE_COBRANZA_A_CUENTA.deshacerAplicacionDeSaldoAFavor.accion,
              );
              if (!previo.ok) return previo;
              const clave = exigirClave(entrada.claveDeIdempotencia);
              if (!clave.ok) return err("CLAVE_DE_IDEMPOTENCIA_INVALIDA");
              const importe = importePositivo(entrada.importe);
              if (!importe.ok) return importe;

              const credito = esUuidCanonico(entrada.creditoId)
                ? await tx.asientos.obtener(contexto.empresaId, entrada.creditoId)
                : null;
              if (
                credito === null ||
                credito.naturaleza !== "ORIGINAL" ||
                credito.sentido !== "A_COBRAR"
              ) {
                return err("CREDITO_NO_ENCONTRADO");
              }
              if (!creditoAplicable(credito.clase)) return err("CREDITO_NO_APLICABLE");
              const cargo = esUuidCanonico(entrada.cargoId)
                ? await tx.asientos.obtener(contexto.empresaId, entrada.cargoId)
                : null;
              if (
                cargo === null ||
                cargo.naturaleza !== "ORIGINAL" ||
                cargo.sentido !== "A_COBRAR" ||
                cargo.importe.unidades <= 0n
              ) {
                return err("CARGO_NO_ENCONTRADO");
              }
              if (cargo.parteId !== credito.parteId) return err("CLIENTES_DISTINTOS");
              // Solo lo de sus sucursales (recepción no ve las demás): lo ajeno se responde como si no existiera.
              if (!(await asientoVisible(tx, contexto, credito.id))) {
                return err("CREDITO_NO_ENCONTRADO");
              }
              if (!(await asientoVisible(tx, contexto, cargo.id)))
                return err("CARGO_NO_ENCONTRADO");

              const r =
                operacion === "APLICAR"
                  ? await imputarEnTx(tx, contexto, {
                      saldanteId: credito.id,
                      repartos: [{ saldadoId: cargo.id, importe: importe.valor }],
                      clave: claveDeLaAplicacion(clave.valor),
                    })
                  : await deshacerImputacionEnTx(tx, contexto, {
                      saldanteId: credito.id,
                      saldadoId: cargo.id,
                      importe: importe.valor,
                      clave: claveDeLaAplicacion(clave.valor),
                    });
              if (!r.ok) return r;
              if (!r.valor.yaExistia) {
                await tx.auditoria.registrar({
                  empresaId: contexto.empresaId,
                  actorPersonaId: previo.valor.persona,
                  entidad: "cobranza_a_cuenta",
                  entidadId: credito.id,
                  accion:
                    operacion === "APLICAR"
                      ? "SALDO_A_FAVOR_APLICADO"
                      : "APLICACION_DE_SALDO_A_FAVOR_DESHECHA",
                  despues: { cargoId: cargo.id, importe: importeATexto(importe.valor) },
                });
              }
              return ok({ yaExistia: r.valor.yaExistia });
            },
          ),
        ["imputacion_de_saldo_clave_uk"],
      ),
      ERRORES_DEL_LIBRO,
    );
  };
}

/** Un importe del pedido: texto decimal exacto en ARS y positivo (ADR-006). Lo mal formado se rechaza, no se redondea. */
export function importePositivo(json: ImporteJson): Resultado<Importe, "IMPORTE_INVALIDO"> {
  let importe: Importe;
  try {
    importe = importeDesdeJson(json);
  } catch {
    return err("IMPORTE_INVALIDO");
  }
  return importe.moneda === ARS && importe.unidades > 0n ? ok(importe) : err("IMPORTE_INVALIDO");
}
