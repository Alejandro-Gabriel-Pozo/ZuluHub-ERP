import { contextoDeSistema } from "../modulos/fiscal/publico";
import {
  crearRepasoDeFacturasCambiadas,
  TRABAJO_ENVIAR_PEDIDO_DE_PAGO,
} from "../modulos/compras/publico";
import { ok } from "../primitivas/resultado/resultado";
import type { Conexiones } from "./conexiones";
import { crearLibroDeProveedores } from "./libro-de-proveedores";
import { tipoDeFalla } from "./tipo-de-falla";

/** El repaso del cron que descubre facturas cambiadas en pedidos ya enviados (dueño, 25/12/2026). Si una empresa falla, sigue con las demás y al final avisa (sin datos de ninguna). */
const DIAS_DE_ACTIVIDAD_DE_PEDIDOS = 120;
const MILISEGUNDOS_POR_DIA = 86_400_000;

export async function repasarAvisosDeCambio(
  conexiones: Conexiones,
  ahora: Date,
  maximoDeEmpresas: number,
): Promise<Readonly<{ avisos: number }>> {
  const leidas = await conexiones
    .transaccionesDeTrabajos()
    .ejecutar(
      { contexto: { tipo: "TRABAJOS", ahora }, aislamiento: "read committed", soloLectura: true },
      async ({ cola }) =>
        ok(
          await cola.empresasConTrabajosDe(
            TRABAJO_ENVIAR_PEDIDO_DE_PAGO,
            new Date(ahora.getTime() - DIAS_DE_ACTIVIDAD_DE_PEDIDOS * MILISEGUNDOS_POR_DIA),
            maximoDeEmpresas,
          ),
        ),
    );
  if (!leidas.ok) throw new Error(`la cola de trabajos falló: ${leidas.error.tipo}`);
  const repasar = crearRepasoDeFacturasCambiadas({
    transacciones: conexiones.transaccionesDeApp(),
    libroDeProveedores: crearLibroDeProveedores(),
  });
  let avisos = 0;
  const fallas: string[] = [];
  for (const empresa of leidas.valor) {
    try {
      const r = await repasar(contextoDeSistema(empresa, ahora));
      if (r.ok) avisos += r.valor.avisos;
      else fallas.push(r.error);
    } catch (error) {
      fallas.push(tipoDeFalla(error));
    }
  }
  if (fallas.length > 0) {
    throw new Error(
      `no se pudo repasar las facturas cambiadas de ${fallas.length} de ${leidas.valor.length} empresas (${[...new Set(fallas)].sort().join(", ")})`,
    );
  }
  return { avisos };
}
