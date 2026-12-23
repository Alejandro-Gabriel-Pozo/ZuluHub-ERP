import type { FichaDeLaCuentaCorriente } from "./ficha-de-cuenta-corriente";
import { TEXTOS_DE_LA_FICHA_DE_COMPENSAR } from "./textos-de-ficha-de-compensar";

/**
 * LA FICHA DE «COMPENSAR CUENTAS» (D; DDD:174: toda pantalla nace con su ficha): la hoja de compensar lo que una parte nos debe con lo que le debemos, y la lista de compensaciones hechas con su «Anular».
 * Se llega desde la ficha del cliente (con `cuenta_corriente.compensar`); la hoja se lee con `cuenta_corriente.ver` y los dos botones exigen `cuenta_corriente.compensar` (sin él salen apagados; el servidor igual decide).
 * Misma forma que `ficha-de-cuenta-corriente.ts`; `test/web/ficha-de-compensar.test.ts` la compara contra el catálogo de textos, el de permisos y los archivos. Los textos que ya existían se listan aparte (`reutilizados`).
 * Previene: un botón o un texto que nadie aprobó.
 */
export const FICHA_DE_COMPENSAR = {
  archivos: [
    "apps/web/app/s/app/(operacion)/caja/cuenta-corriente/[parteId]/compensar/page.tsx",
    "apps/web/app/s/app/acciones-de-compensacion.ts",
    "apps/web/servidor/compensacion.ts",
    "apps/web/ui/plantillas/cuenta-corriente/PantallaDeCompensar.cliente.tsx",
    "apps/web/ui/plantillas/cuenta-corriente/ResultadoDeCompensar.tsx",
    "apps/web/ui/plantillas/cuenta-corriente/modelo-de-compensar.ts",
    "apps/web/ui/plantillas/cuenta-corriente/textos-de-compensar.ts",
    "apps/web/ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente.ts",
  ],
  rutas: ["/caja/cuenta-corriente/[parteId]/compensar"],
  titulo: "cuenta_corriente.compensar.titulo",
  acceso: "cuenta_corriente.ver",
  botones: [
    {
      id: "abrir-compensar",
      texto: "cuenta_corriente.compensar.titulo",
      hace: { navega: "/caja/cuenta-corriente/[parteId]/compensar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "compensar",
      texto: "cuenta_corriente.compensar.compensar",
      hace: { envia: "cuenta_corriente.compensar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "anular-compensacion",
      texto: "ventas.ticket.anular",
      hace: { envia: "cuenta_corriente.compensar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: TEXTOS_DE_LA_FICHA_DE_COMPENSAR,
  reutilizados: [
    "cuenta_corriente.movimiento.movimiento",
    "cuenta_corriente.cobro_a_cuenta.pendiente",
    "cuenta_corriente.cobro_a_cuenta.motivo",
    "cuenta_corriente.cobro.ver_cuenta",
    "cuenta_corriente.cobro.ticket_valor",
    "ventas.ticket.anular",
    "ventas.ticket.anulado",
    "salon.texto.grupo_salon",
    "navegacion.grupo.mostrador",
    // DEC-CCL-028: la línea «Cliente», «Factura» en cada renglón, «Total» y el «Resultado» a la vista.
    "fiscal.pantalla.rotulo_cliente",
    "fiscal.pantalla.tipo_factura",
    "ventas.venta.total",
    "ventas.cobro.resultado",
    "cuenta_corriente.vender.saldo_actual",
    "cuenta_corriente.vender.saldo_despues",
  ],
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeLaCuentaCorriente;
