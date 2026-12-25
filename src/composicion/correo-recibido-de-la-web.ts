import { crearLectorDeCorreoRecibido } from "../adaptadores/correo/correo-recibido";
import {
  leerConfiguracionDeRecepcion,
  leerEmpresaDeRecepcion,
  leerServidorDeAutenticacion,
} from "./configuracion-de-recepcion";
import type { Conexiones } from "./conexiones";
import { atenderCorreoRecibido } from "./correo-recibido";
import {
  entornoDelProceso,
  registrandoFallosDeEntorno,
  valoresDeLaPieza,
  type FuenteDeEntorno,
} from "./entorno";
import { perezoso } from "./perezoso";
import {
  crearRecepcionDeCorreoDeRespuesta,
  crearRecepcionDeRebote,
} from "./respuestas-de-pedidos";

/**
 * La recepción de las respuestas por correo vista desde la web (tramo 4, C4): junta el secreto del webhook, el lector de la API de Resend, la puerta pública (buscar el pedido por token) y la ingesta con el contexto de sistema. Nada se lee al importar: cada pieza valida sus
 * variables la primera vez que se usa (P-12). Sin las variables de `correo-recibido` la ruta contesta 503 y el resto de la web funciona; sin `PEDERNAL_SERVIDOR_DE_AUTENTICACION` se reciben igual, pero ninguna respuesta se marca confiable (DESCONOCIDA).
 * El detalle de un fallo de entorno (con NOMBRES, nunca valores) va a `registrar`.
 */
export type OpcionesDeCorreoRecibido = Readonly<{
  registrar?: (detalle: string) => void;
  /** De dónde se leen las variables; por defecto, el entorno del proceso. */
  fuente?: () => FuenteDeEntorno;
  ahora?: () => Date;
}>;

export function armarCorreoRecibido(
  conexiones: Conexiones,
  opciones: OpcionesDeCorreoRecibido = {},
) {
  const registrar = opciones.registrar ?? (() => undefined);
  const fuente = opciones.fuente ?? entornoDelProceso;
  const ahora = opciones.ahora ?? (() => new Date());
  const configuracion = perezoso(() =>
    registrandoFallosDeEntorno(registrar, () =>
      leerConfiguracionDeRecepcion(valoresDeLaPieza(fuente(), "correo-recibido")),
    ),
  );
  const lector = perezoso(() =>
    crearLectorDeCorreoRecibido({ claveDeApi: configuracion().claveDeApi }),
  );
  const recibir = perezoso(() =>
    crearRecepcionDeCorreoDeRespuesta({
      publica: () => conexiones.transaccionesPublicas(),
      ingesta: { transacciones: conexiones.transaccionesDeApp() },
      dominioDeRespuestas: configuracion().dominioDeRespuestas,
      empresaDeRecepcion: empresaDeRecepcion(),
      ahora,
      alDescartar: (motivo) => {
        registrar(`[correo-recibido] correo descartado: ${motivo}`);
      },
    }),
  );
  const rebote = perezoso(() =>
    crearRecepcionDeRebote({
      publica: () => conexiones.transaccionesPublicas(),
      ingesta: { transacciones: conexiones.transaccionesDeApp() },
      ahora,
    }),
  );
  /** Nunca lanza: sin servidor configurado (o con uno que no sirve) la autenticidad queda DESCONOCIDA. */
  const servidorDeAutenticacion = (): string | null => {
    try {
      return leerServidorDeAutenticacion(valoresDeLaPieza(fuente(), "autenticidad-del-correo"));
    } catch {
      return null;
    }
  };
  /** Nunca lanza: sin declararla (o mal escrita) el correo sin pedido se descarta. */
  const empresaDeRecepcion = (): string | null => {
    try {
      return leerEmpresaDeRecepcion(valoresDeLaPieza(fuente(), "empresa-de-recepcion"));
    } catch {
      return null;
    }
  };
  return {
    atender: (pedido: Request): Promise<Response> =>
      atenderCorreoRecibido(pedido, {
        secreto: () => configuracion().secretoDelWebhook,
        lector,
        recibir,
        rebote,
        servidorDeAutenticacion,
        ahora,
        registrar,
      }),
  };
}
