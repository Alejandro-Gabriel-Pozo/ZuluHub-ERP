import { crearLectorDeAdjuntosRecibidos } from "../adaptadores/correo/adjuntos-recibidos";
import { contextoDeSistema } from "../modulos/fiscal/publico";
import {
  claveDelGuardadoDeAdjuntos,
  crearManejadorDeGuardarAdjuntos,
  TRABAJO_ENVIAR_PEDIDO_DE_PAGO,
  TRABAJO_GUARDAR_ADJUNTOS_DE_RESPUESTA,
} from "../modulos/compras/publico";
import type { EmpresaId } from "../primitivas/identificadores/marca";
import { ok } from "../primitivas/resultado/resultado";
import type { ManejadorDeTrabajo } from "../puertos/cola-de-trabajos";
import { leerConfiguracionDeRecepcion } from "./configuracion-de-recepcion";
import type { Conexiones } from "./conexiones";
import { entornoDelProceso, valoresDeLaPieza } from "./entorno";
import { tipoDeFalla } from "./tipo-de-falla";

/**
 * Los adjuntos de las respuestas por correo (0280), del lado de la composición: el manejador del trabajo y el REPASO del cron. La clave del proveedor y el almacén se piden recién al ejecutar un trabajo: si faltan, ese trabajo falla y se reintenta, y el repaso
 * lo vuelve a encargar otro día mientras la respuesta tenga menos de `DIAS_DEL_REPASO` días (después el proveedor ya no conserva los archivos).
 */
export const DIAS_DEL_REPASO = 30;
/** Ventana para saber qué empresas mandaron pedidos (y por lo tanto pueden tener respuestas). */
const DIAS_DE_ACTIVIDAD_DE_PEDIDOS = 120;
const RESPUESTAS_POR_EMPRESA_Y_PASADA = 20;
const MILISEGUNDOS_POR_DIA = 86_400_000;

export function armarManejadorDeGuardarAdjuntos(conexiones: Conexiones): ManejadorDeTrabajo {
  const { claveDeApi } = leerConfiguracionDeRecepcion(
    valoresDeLaPieza(entornoDelProceso(), "correo-recibido"),
  );
  return crearManejadorDeGuardarAdjuntos({
    transacciones: conexiones.transaccionesDeApp(),
    lector: crearLectorDeAdjuntosRecibidos({ claveDeApi }),
    almacen: { guardar: (pedido) => conexiones.almacenDeArchivos().guardar(pedido) },
  });
}

/** Encarga bajar los adjuntos de las respuestas recientes que todavía no se revisaron. Si una empresa falla, sigue con las demás y al final avisa (sin datos de ninguna). */
export async function encolarAdjuntosPendientes(
  conexiones: Conexiones,
  ahora: Date,
  maximoDeEmpresas: number,
): Promise<Readonly<{ encoladas: number }>> {
  const leidas = await conexiones.transaccionesDeTrabajos().ejecutar(
    {
      contexto: { tipo: "TRABAJOS", ahora },
      aislamiento: "read committed",
      soloLectura: true,
    },
    async ({ cola }) =>
      ok(
        await cola.empresasConTrabajosDe(
          TRABAJO_ENVIAR_PEDIDO_DE_PAGO,
          new Date(ahora.getTime() - DIAS_DE_ACTIVIDAD_DE_PEDIDOS * MILISEGUNDOS_POR_DIA),
          maximoDeEmpresas,
          TRABAJO_GUARDAR_ADJUNTOS_DE_RESPUESTA,
        ),
      ),
  );
  if (!leidas.ok) throw new Error(`la cola de trabajos falló: ${leidas.error.tipo}`);
  const desde = new Date(ahora.getTime() - DIAS_DEL_REPASO * MILISEGUNDOS_POR_DIA);
  let encoladas = 0;
  const fallas: string[] = [];
  for (const empresa of leidas.valor) {
    try {
      const r = await conexiones
        .transaccionesDeApp()
        .ejecutar({ contexto: contextoDeSistema(empresa as EmpresaId, ahora) }, async (tx) => {
          let hechas = 0;
          const pendientes = [
            ...(
              await tx.respuestasDePedido.sinRevisar(
                empresa as EmpresaId,
                desde,
                RESPUESTAS_POR_EMPRESA_Y_PASADA,
              )
            ).map((id) => ({ origen: "RESPUESTA", id })),
            ...(
              await tx.correosSinPedido.sinRevisar(
                empresa as EmpresaId,
                desde,
                RESPUESTAS_POR_EMPRESA_Y_PASADA,
              )
            ).map((id) => ({ origen: "SIN_PEDIDO", id })),
          ];
          for (const datos of pendientes) {
            const encolado = await tx.trabajos.encolar({
              empresaId: empresa as EmpresaId,
              tipo: TRABAJO_GUARDAR_ADJUNTOS_DE_RESPUESTA,
              datos,
              claveDeIdempotencia: claveDelGuardadoDeAdjuntos(datos.id, ahora),
            });
            if (encolado === "ENCOLADO") hechas += 1;
          }
          return ok(hechas);
        });
      if (r.ok) encoladas += r.valor;
      else fallas.push(r.error.tipo);
    } catch (error) {
      fallas.push(tipoDeFalla(error));
    }
  }
  if (fallas.length > 0) {
    throw new Error(
      `no se pudo repasar los adjuntos de ${fallas.length} de ${leidas.valor.length} empresas (${[...new Set(fallas)].sort().join(", ")})`,
    );
  }
  return { encoladas };
}
