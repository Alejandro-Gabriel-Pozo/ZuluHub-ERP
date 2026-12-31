import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LA FICHA DE LA PESTAÑA «VENTAS SIN DESCONTAR» DE STOCK (DEC-STK-030; DDD:174: toda pantalla tiene su ficha). Muestra lo vendido que no se pudo descontar en la sucursal elegida, lo más viejo primero, con su
 * ticket y el motivo. Se mira con `stock.ver`; «Descontar» y «Ya lo ajusté» exigen `stock.ajustar` (DEC-STK-049) y el servidor lo vuelve a comprobar en cada acción.
 */

const DEL_DUENO = {
  decidio:
    "el dueño, 29/12/2026 (A-118 D1/D2/regla 4: «Lo que no se pudo descontar queda en una lista, “Ventas sin descontar” […] se descuenta desde ahí, una sola vez»); DEC-STK-030",
  donde: "arquitectura/decisiones/registro/DEC-STK-030.json",
} as const;
const DE_PADRE = {
  decidio:
    "el orquestador, 30/12/2026, por delegación del dueño (textos de la pantalla); DEC-STK-030",
  donde: "arquitectura/decisiones/registro/DEC-STK-030.json",
} as const;
const TARJETA = "TarjetaSinDescontar.cliente.tsx";

const dePadre = (usos: string) => ({ usos: [usos], fuente: DE_PADRE }) as const;

export const FICHA_DE_VENTAS_SIN_DESCONTAR = {
  archivos: [
    "apps/web/app/s/app/(operacion)/stock/sin-descontar/page.tsx",
    "apps/web/ui/plantillas/stock/sin-descontar/PantallaDeSinDescontar.tsx",
    "apps/web/ui/plantillas/stock/sin-descontar/TarjetaSinDescontar.cliente.tsx",
    "apps/web/ui/plantillas/stock/sin-descontar/modelo-de-sin-descontar.ts",
    "apps/web/ui/plantillas/stock/sin-descontar/textos-de-sin-descontar.ts",
  ],
  rutas: ["/stock/sin-descontar"],
  titulo: "stock.sin_descontar.pantalla",
  acceso: "stock.ver",
  botones: [
    {
      id: "descontar",
      texto: "stock.sin_descontar.descontar",
      hace: { envia: "stock.ajustar" },
      sinPermiso: "AUSENTE",
    },
    {
      id: "ajustar",
      texto: "stock.sin_descontar.ya_ajustado",
      hace: { envia: "stock.ajustar" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "stock.sin_descontar.pantalla": {
      usos: ["título de la pantalla y de la pestaña"],
      fuente: DEL_DUENO,
    },
    "stock.sin_descontar.descontar": dePadre(TARJETA + " (botón)"),
    "stock.sin_descontar.ya_ajustado": dePadre(TARJETA + " (botón)"),
    "stock.sin_descontar.vacio": dePadre("no hay pendientes"),
    "stock.sin_descontar.hay_mas": dePadre("hay más pendientes que los que se muestran"),
    "stock.accion.cantidad": dePadre(TARJETA + " (rótulo de la cantidad vendida)"),
    "stock.sin_descontar.motivo_sin_deposito": dePadre("motivo de un pendiente"),
    "stock.sin_descontar.motivo_unidad": dePadre("motivo de un pendiente"),
    "stock.sin_descontar.motivo_conversion": dePadre("motivo de un pendiente"),
    "stock.sin_descontar.motivo_niveles": dePadre("motivo de un pendiente"),
    "stock.sin_descontar.motivo_por_peso": dePadre("motivo de un pendiente"),
    "stock.sin_descontar.motivo_sin_detalle": dePadre("lo anotado sin el detalle de la venta"),
    "stock.sin_descontar.conteo": {
      usos: ["aviso de la tarjeta cuando hubo un conteo posterior a la venta"],
      fuente: {
        decidio:
          "el dueño, 29/12/2026 (A-118 58, el mismo aviso para lo cargado con fecha pasada); su uso acá lo acepta el orquestador el 30/12/2026",
        donde: "arquitectura/decisiones/autorizaciones-del-dueno.md (A-118)",
      },
    },
    "stock.error.pendiente_ya_resuelto": dePadre("otra persona ya lo resolvió"),
    "ventas.ticket.numero": dePadre("el ticket de cada pendiente; enlaza a su ficha"),
    "ventas.venta.validar": dePadre("segundo toque de «Ya lo ajusté»"),
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
