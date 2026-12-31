import { crearTraedorDeProduccion } from "../adaptadores/imagenes-externas/traedor";
import { crearVidrieraPublica } from "../adaptadores/postgres/vidriera-publica";
import { crearMemoriaDeLogos } from "../capacidades/activos/memoria-de-logos";
import { CATALOGO_DE_MODULOS } from "../capacidades/modulos/catalogo";
import { CATALOGO_DE_PERILLAS } from "../capacidades/planes/perillas";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  crearCasosDeUsoDeCatalogo,
  crearConsultasDeCatalogo,
  editarProductoEnTx,
  type TxDeCatalogo,
} from "../modulos/catalogo/publico";
import {
  crearCasosDeUsoDeCarta,
  editarFotoDeProductoEnTx,
  editarSeccionDeCartaDeProductoEnTx,
} from "../modulos/vidriera/publico";
import type { ReglasDeEmpresa } from "../capacidades/permisos/empresa";
import type { Transacciones } from "../puertos/transacciones";
import { crearExistenciasDeCatalogo, generarCodigoDeCarta } from "./existencias-de-catalogo";
import { ok } from "../primitivas/resultado/resultado";
import { armarPortalEnLaWeb } from "./portal-en-la-web";
import { perezoso } from "./perezoso";
import type { BaseDeWeb } from "./web-base";

export function armarWebDeCatalogo({ conexiones, reglas, reloj }: BaseDeWeb) {
  const portal = armarPortalEnLaWeb({ conexiones, reglas, reloj });
  /**
   * El host público de la carta de la empresa del contexto y de quién es: el propio de la empresa (`propio`) o el canónico CARTA de su marca. Lectura de solo lectura con el rol de la app; sin marca
   * de entrada en el contexto no se mira ninguna marca (falla cerrado). UN solo lugar para las dos salidas de abajo.
   */
  const hostDeCartaDe = async (
    contexto: ContextoOperativo,
  ): Promise<Readonly<{ host: string; propio: boolean }> | null> => {
    const leido = await conexiones
      .transaccionesDeApp()
      .ejecutar({ contexto, aislamiento: "read committed", soloLectura: true }, async (tx) => {
        const propio = await tx.hostsPropios.activoDe("CARTA");
        if (propio !== null) return ok({ host: propio, propio: true });
        if (contexto.marcaDeEntrada === null) return ok(null);
        const deLaMarca = await tx.hostsPropios.canonicoDeLaCartaDeLaMarca(contexto.marcaDeEntrada);
        return ok(deLaMarca === null ? null : { host: deLaMarca, propio: false });
      });
    // `ok` es el único camino: lo demás (un error de la base) sale como excepción y llega a `aRespuestaDeExcepcion`.
    return leido.ok ? leido.valor : null;
  };
  return {
    /** El portal de la vidriera (0078): su caso de uso de guardar y su consulta. */
    ...portal,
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
        async (contexto: ContextoOperativo): Promise<string | null> =>
          (await hostDeCartaDe(contexto))?.host ?? null,
    ),
    /**
     * Lo que la configuración del portal necesita para mostrar SU dirección: el host público de la carta (el mismo de arriba) y el código del portal que muestra la RAÍZ de ese host (decisión
     * del dueño, 01/12/2026): si es el de esta empresa, la dirección corta es el host solo. Se arma con el alcance del host (marca del contexto; dueño: la empresa si el host es el propio, la marca si
     * es el de la marca) y la MISMA lectura que usa la raíz de verdad (`codigoDeLaRaiz`: lo que se sirve, no lo que existe). `null` si no hay host público; el código es `null` si la raíz no resuelve a un portal.
     */
    raizPublicaDelPortal: perezoso(
      () =>
        async (
          contexto: ContextoOperativo,
        ): Promise<Readonly<{ host: string; codigoDelPortal: string | null }> | null> => {
          const donde = await hostDeCartaDe(contexto);
          if (donde === null) return null;
          if (contexto.marcaDeEntrada === null) return { host: donde.host, codigoDelPortal: null };
          const codigoDelPortal = await portal.portalPublico().codigoDeLaRaiz({
            marcaId: contexto.marcaDeEntrada,
            duenio: donde.propio
              ? { tipo: "EMPRESA", empresaId: contexto.empresaId }
              : { tipo: "MARCA" },
          });
          return { host: donde.host, codigoDelPortal };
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
    /**
     * La carta (cómo se presenta el catálogo al público): la carta pública, sus secciones, el orden de sus renglones y el botón «Ocultar». Separada del
     * catálogo por decisión del dueño (familia CAT del registro de decisiones), pero sobre la MISMA transacción y las MISMAS dependencias (no hay esquema propio
     * todavía): por eso arma las suyas igual que las de arriba, en vez de compartir la instancia perezosa (cada una es su propio caché, y ambas son sin estado).
     */
    casosDeUsoDeCarta: perezoso(() =>
      crearCasosDeUsoDeCarta({
        transacciones: conexiones.transaccionesDeApp(),
        reglas,
        existencias: crearExistenciasDeCatalogo(),
        generarCodigoDeCarta,
      }),
    ),
    consultasDeCatalogo: perezoso(() =>
      crearConsultasDeCatalogo({ transacciones: conexiones.transaccionesDeApp(), reglas }),
    ),
    /**
     * Los cuerpos `…EnTx` de catálogo y de carta (sin transacción propia; mismo patrón que `emitirFacturaDeOrigenEnTx` de fiscal), más la
     * transacción y las reglas con las que correrlos, para quien compone las tres escrituras de un mismo botón en UNA sola transacción (hoy:
     * `ficha-de-producto-web.ts`, «Guardar» de la ficha del producto). Puros o ya armados (sin estado propio): no hace falta `perezoso`.
     */
    editarProductoEnTx,
    editarSeccionDeCartaDeProductoEnTx,
    editarFotoDeProductoEnTx,
    transaccionesDeCatalogo: (): Transacciones<TxDeCatalogo> => conexiones.transaccionesDeApp(),
    reglasDeCatalogo: (): ReglasDeEmpresa => reglas,
  };
}
