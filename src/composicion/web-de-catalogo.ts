import { crearTraedorDeProduccion } from "../adaptadores/imagenes-externas/traedor";
import { crearVidrieraPublica } from "../adaptadores/postgres/vidriera-publica";
import { crearMemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import { CATALOGO_DE_MODULOS } from "../capacidades/modulos/catalogo";
import { CATALOGO_DE_PERILLAS } from "../capacidades/planes/perillas";
import type { ContextoOperativo } from "../contexto/contexto";
import { crearCasosDeUsoDeCatalogo, crearConsultasDeCatalogo } from "../modulos/catalogo/publico";
import { crearExistenciasDeCatalogo, generarCodigoDeCarta } from "./existencias-de-catalogo";
import { ok } from "../primitivas/resultado/resultado";
import { armarPortalEnLaWeb } from "./portal-en-la-web";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeCatalogo({ conexiones, reglas, reloj }: BaseDeWeb) {
  return {
    /** El portal de la vidriera (0078): su caso de uso de guardar y su consulta. */
    ...armarPortalEnLaWeb({ conexiones, reglas, reloj }),
    /**
     * La carta pública con datos REALES (T3 de la carta real): la misma puerta pública (`PEDERNAL_DB_PUBLICO`, rol `pedernal_publico`), solo lectura. Hoy `apps/web`
     * sigue con la carta de ejemplo hasta que T5 la corte y la pantalla lea de acá.
     */
    vidrieraPublica: perezoso(() =>
      crearVidrieraPublica(conexiones.transaccionesPublicas(), reloj, {
        catalogoDeModulos: CATALOGO_DE_MODULOS,
        catalogoDePerillas: CATALOGO_DE_PERILLAS,
      }),
    ),
    /**
     * El host PÚBLICO de la carta de la empresa del contexto: el ÚNICO lugar que lo decide (la dirección y el QR de la «Carta en línea» y del «Portal» salen de acá). Primero la dirección
     * propia ACTIVA de la empresa (dominio propio, 0095); si no tiene, el host CANÓNICO de la superficie CARTA de su marca (el que registra el alta, p. ej. `carta.<hotel>`); si no hay ninguno,
     * `null` (sin dirección completa ni QR). NUNCA el host de la aplicación: /portal/<código> y /<código> son de la superficie CARTA y la puerta no las sirve en un host APP (404).
     * Lectura de solo lectura con el rol de la app; el permiso ya lo exigió la consulta que la precede. Sin marca de entrada en el contexto no se mira ninguna marca (falla cerrado).
     */
    hostPublicoDeLaCarta: perezoso(
      () =>
        async (contexto: ContextoOperativo): Promise<string | null> => {
          const leido = await conexiones
            .transaccionesDeApp()
            .ejecutar(
              { contexto, aislamiento: "read committed", soloLectura: true },
              async (tx) => {
                const propio = await tx.hostsPropios.activoDe("CARTA");
                if (propio !== null || contexto.marcaDeEntrada === null) return ok(propio);
                return ok(
                  await tx.hostsPropios.canonicoDeLaCartaDeLaMarca(contexto.marcaDeEntrada),
                );
              },
            );
          // `ok` es el único camino: lo demás (un error de la base) sale como excepción y llega a `aRespuestaDeExcepcion`.
          return leido.ok ? leido.valor : null;
        },
    ),
    /**
     * El logo de la carta por dirección externa (§5.7.5): el traedor seguro de imágenes y la memoria de lo traído (acotada, con corte de fallos). Una sola de cada una por
     * instancia del servidor: el contador de conexiones salientes y la memoria tienen que ser compartidos por todos los pedidos.
     */
    imagenesExternas: perezoso(() => crearTraedorDeProduccion()),
    memoriaDeLogos: perezoso(() => crearMemoriaDeLogos(() => reloj.ahora().getTime())),
    /**
     * El catálogo (E2 mínimo): productos, forma de venta, precios, opciones, consumo, copia y secciones de la carta, y sus consultas. Cada
     * uno exige SU acción al guard dentro de la transacción. El módulo `catalogo` sigue `en_desarrollo`: el guard rechaza todo con
     * `MODULO_EN_DESARROLLO` hasta que el dueño lo pase a disponible. `cotizarParaVender` no sale por acá: es el puerto de ventas.
     */
    casosDeUsoDeCatalogo: perezoso(() =>
      crearCasosDeUsoDeCatalogo({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        existencias: crearExistenciasDeCatalogo(),
        generarCodigoDeCarta,
      }),
    ),
    consultasDeCatalogo: perezoso(() =>
      crearConsultasDeCatalogo({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
  };
}
