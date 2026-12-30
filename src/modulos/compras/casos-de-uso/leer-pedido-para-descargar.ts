import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { puedeSalirEnElMail } from "../dominio/cuenta-bancaria";
import { esUuid } from "../dominio/identificadores";
import { armarCorreoDelPedido } from "./armar-correo-del-pedido";
import { autorizar, exigirAlcanceDeTodas, traducir } from "./comun";
import type { DependenciasDeCompras } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeCompras } from "./errores";

export type PedidoParaDescargar = Readonly<{ numero: number; texto: string }>;

/**
 * El texto de un pedido para bajarlo y mandarlo por otro medio (DEC-COM-276): el mismo que arma el correo, con la cuenta solo si está confirmada. No escribe nada. Pide el permiso de pedir pagos (lleva el CBU) y
 * alcance sobre TODAS. Uno que no existe, es de otra empresa o está anulado es `PEDIDO_DE_PAGO_NO_ENCONTRADO`.
 */
export function armarLeerPedidoParaDescargar(dependencias: DependenciasDeCompras) {
  return async function leerPedidoParaDescargar(
    contexto: ContextoOperativo,
    entrada: Readonly<{ pedidoId: string }>,
  ): Promise<Resultado<PedidoParaDescargar, ErrorDeCompras>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    if (!esUuid(entrada.pedidoId)) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<Resultado<PedidoParaDescargar, ErrorDeCompras>> => {
          const permiso = await autorizar(
            tx,
            contexto,
            dependencias.reglas,
            accionesDeCaso(DECLARACIONES.leerPedidoParaDescargar),
          );
          if (!permiso.ok) return permiso;
          const alcance = await exigirAlcanceDeTodas(tx, contexto);
          if (!alcance.ok) return alcance;
          const pedido = await tx.pedidosDePago.porId(empresaId, entrada.pedidoId);
          if (
            pedido === null ||
            pedido.anulaA !== null ||
            pedido.numero === null ||
            (await tx.pedidosDePago.espejoDe(empresaId, pedido.id)) !== null
          ) {
            return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
          }
          const vigente = await tx.cuentasBancarias.vigente(empresaId, pedido.proveedorId);
          const correo = await armarCorreoDelPedido(
            tx,
            empresaId,
            { ...pedido, numero: pedido.numero },
            await tx.pedidosDePago.lineasDe(empresaId, pedido.id),
            vigente !== null && puedeSalirEnElMail(vigente) ? vigente : null,
          );
          if (!correo.ok) return err("PEDIDO_DE_PAGO_INVALIDO");
          return ok({ numero: pedido.numero, texto: correo.valor.textoParaDescargar });
        },
      ),
    );
  };
}
