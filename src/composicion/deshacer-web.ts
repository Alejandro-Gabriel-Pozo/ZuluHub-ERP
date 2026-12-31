import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import { identificador, leer, texto } from "./entradas-de-facturacion";
import { accionDeReservas, traducirErrorAlDeshacer } from "./errores-de-reservas";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";
import { esEstadiaDeLaSucursal, siEsDeLaSucursal } from "./reservas-web-pertenencia";

/**
 * «Deshacer» desde la ficha de la reserva (acta A-112 punto 5): la entrada, la salida, el «no vino» o la cancelación de una habitación. No decide nada: pertenencia a la sucursal y el caso de
 * uso. La clave y la versión las liga la página; del formulario solo sale el motivo.
 */

const FORMA_DE_DESHACER = z.object({
  clave: identificador,
  estadiaId: identificador,
  versionEsperada: z.number().int().positive(),
  motivo: texto,
});

function leerElPedidoDeDeshacer(crudo: unknown) {
  const forma = leer(FORMA_DE_DESHACER, crudo);
  return forma.ok ? ok(forma.valor) : err("PEDIDO_INVALIDO" as const);
}

export function deshacerElCambioDeLaEstadia(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ estadiaId: string; yaEstaba: boolean }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeDeshacer,
    (p) =>
      siEsDeLaSucursal([() => esEstadiaDeLaSucursal(d, contexto, sucursalId, p.estadiaId)], () =>
        d.casosDeUso().deshacerCambioDeEstadia(contexto, {
          id: p.clave,
          estadiaId: p.estadiaId,
          versionEsperada: p.versionEsperada,
          motivo: p.motivo,
        }),
      ),
    (s) => ({ estadiaId: s.estadia.id, yaEstaba: s.yaEstaba }),
    traducirErrorAlDeshacer,
  );
}
