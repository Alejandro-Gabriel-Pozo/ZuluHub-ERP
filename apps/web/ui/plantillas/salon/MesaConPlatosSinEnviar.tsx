import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import type { MesaArmada } from "./modelo-de-la-mesa";
import { rutaDeLaCuentaDeMesa } from "./rutas-del-salon";

/** Los platos sin enviar o en espera de la cuenta que se quiere cobrar (la de la mesa, o la pedida de una dividida); vacío si no hay o no es una sola cuenta. */
export function platosSinEnviar(mesa: MesaArmada, cuenta: unknown): readonly string[] {
  const grupos =
    mesa.modo === "CON_CUENTA" && cuenta === undefined
      ? mesa.grupos
      : mesa.cuentasHijas.find((h) => h.cuentaId === cuenta && !h.cobrada)?.grupos;
  return (grupos ?? [])
    .flatMap((g) => g.platos.filter((p) => p.salida !== null))
    .map((p) => p.nombre);
}

/**
 * Se entra al cobro de una cuenta con platos sin enviar o en espera (dueño, 28/12/2026: «Que los platos sigan trabando»; DEC-VEN-172): se dice cuáles son y se vuelve a la mesa. El que traba es el servidor.
 */
export function MesaConPlatosSinEnviar({
  mesaId,
  platos,
}: Readonly<{ mesaId: string; platos: readonly string[] }>) {
  return (
    <Aviso tono="aviso">
      <Pila separacion={3}>
        <Texto>
          {texto({}, "ventas.cobro.mesa_con_platos_sin_enviar", { platos: platos.join(", ") })}
        </Texto>
        <Pila direccion="fila" separacion={3} envolver>
          <EnlaceDeAccion href={rutaDeLaCuentaDeMesa(mesaId)}>
            {texto({}, "ventas.cobro.volver_a_la_mesa")}
          </EnlaceDeAccion>
        </Pila>
      </Pila>
    </Aviso>
  );
}
