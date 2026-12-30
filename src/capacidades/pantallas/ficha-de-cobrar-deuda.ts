import type { FichaDePantalla } from "./ficha-de-mesas";
import type { FuenteDeTexto } from "./textos-de-ficha-de-cobrar-a-cuenta";

/**
 * LA FICHA DE «COBRAR DEUDA» (DEC-CCL-030 a 033; DDD:174: toda pantalla nueva nace con ficha): buscar al cliente que debe y cobrarle. No tiene maqueta: la pantalla y sus textos los decidió el dueño
 * el 25/12/2026. La comprueba `test/web/ficha-de-cuenta-corriente.test.ts` junto con la de la cuenta corriente.
 */
const COBRAR_DEUDA: FuenteDeTexto = {
  decidio: "el dueño, 25/12/2026 (mensajes relevados por el Padre; DEC-CCL-032)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-032.json",
};

const COBRO_RECIENTE: FuenteDeTexto = {
  decidio: "el dueño, 25/12/2026 (aviso de cobro reciente; mensajes relevados por el Padre)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-034.json",
};

const NOCHE: FuenteDeTexto = {
  decidio: "el dueño, 25/12/2026 a la noche (mensajes relevados por el Padre)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-035.json",
};

const RECEPCION: FuenteDeTexto = {
  decidio: "el dueño, 29/12/2026 (A-119: «Que recepción aplique el saldo a favor»)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-052.json",
};

const DE_DISENO: FuenteDeTexto = {
  decidio: "el orquestador, 29/12/2026 (dictamen de Diseño; va a la hoja del dueño)",
  donde: "arquitectura/decisiones/registro/DEC-CCL-053.json",
};

export const FICHA_DE_COBRAR_DEUDA = {
  archivos: [
    "apps/web/app/s/app/(operacion)/caja/cobrar-deuda/page.tsx",
    "apps/web/app/s/app/(operacion)/caja/cobrar-deuda/[clienteId]/page.tsx",
    "apps/web/app/s/app/(operacion)/caja/cobrar-deuda/[clienteId]/saldo-a-favor/page.tsx",
    "apps/web/app/s/app/acciones-de-cobrar-deuda.ts",
    "apps/web/servidor/cobrar-deuda.ts",
    "apps/web/ui/plantillas/cuenta-corriente/BuscadorDeDeudores.cliente.tsx",
    "apps/web/ui/plantillas/cuenta-corriente/PantallaDeCobrarDeuda.cliente.tsx",
    "apps/web/ui/plantillas/cuenta-corriente/tipos-de-cobrar-deuda.ts",
    "apps/web/ui/plantillas/cuenta-corriente/AvisoDeCobroReciente.cliente.tsx",
    "apps/web/ui/plantillas/cuenta-corriente/PartesDeCobrarDeuda.cliente.tsx",
    "apps/web/ui/plantillas/cuenta-corriente/modelo-de-cobrar-deuda.ts",
    "apps/web/ui/plantillas/cuenta-corriente/textos-de-cobrar-deuda.ts",
    "apps/web/ui/plantillas/cuenta-corriente/useCobroDeDeuda.cliente.ts",
  ],
  rutas: [
    "/caja/cobrar-deuda",
    "/caja/cobrar-deuda/[clienteId]",
    "/caja/cobrar-deuda/[clienteId]/saldo-a-favor",
  ],
  titulo: "cuenta_corriente.cobrar_deuda.titulo",
  acceso: "cuenta_corriente.cobrar_a_cuenta",
  botones: [
    {
      id: "si-cobrar",
      texto: "cuenta_corriente.cobrar_deuda.si_cobrar",
      hace: { envia: "cuenta_corriente.cobrar_a_cuenta" },
      sinPermiso: "APAGADO",
    },
    {
      id: "cobrar-deuda",
      texto: "cuenta_corriente.cobrar_deuda.titulo",
      hace: { envia: "cuenta_corriente.cobrar_a_cuenta" },
      sinPermiso: "APAGADO",
    },
    {
      id: "aplicar-saldo-a-favor",
      texto: "cuenta_corriente.saldo_a_favor.aplicar_titulo",
      hace: { navega: "/caja/cobrar-deuda/[clienteId]/saldo-a-favor" },
      sinPermiso: "AUSENTE",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "cuenta_corriente.cobrar_deuda.titulo": {
      usos: ["título de «Cobrar deuda», fila del menú y botón mientras no hay importe"],
      fuente: COBRAR_DEUDA,
    },
    "cuenta_corriente.cobrar_deuda.buscar": {
      usos: ["rótulo del buscador de clientes con deuda"],
      fuente: COBRAR_DEUDA,
    },
    "cuenta_corriente.cobrar_deuda.total": {
      usos: ["rótulo de lo que el cliente debe (hoja y recibo)"],
      fuente: COBRAR_DEUDA,
    },
    "cuenta_corriente.cobrar_deuda.falta": {
      usos: ["lo que falta pagar de cada deuda"],
      fuente: COBRAR_DEUDA,
    },
    "cuenta_corriente.cobrar_deuda.que_paga": {
      usos: ["rótulo de las deudas marcadas (hoja y recibo)"],
      fuente: COBRAR_DEUDA,
    },
    "cuenta_corriente.cobrar_deuda.otra_sucursal": {
      usos: ["aviso: hay deuda en una sucursal que quien cobra no ve"],
      fuente: COBRAR_DEUDA,
    },
    "cuenta_corriente.cobrar_deuda.saldo_a_favor": {
      usos: ["aviso: el cliente tiene saldo a favor"],
      fuente: COBRAR_DEUDA,
    },
    "cuenta_corriente.saldo_a_favor.aplicar_titulo": {
      usos: ["enlace a «Aplicar saldo a favor» cuando el cliente tiene saldo y se puede aplicar"],
      fuente: RECEPCION,
    },
    "cuenta_corriente.cobrar_deuda.saldo_a_favor_para_aplicar": {
      usos: ["aviso de saldo a favor para quien lo puede aplicar"],
      fuente: DE_DISENO,
    },
    "cuenta_corriente.saldo_a_favor.tope": {
      usos: ["aviso al aplicar: el importe pasa lo que queda del saldo a favor elegido"],
      fuente: DE_DISENO,
    },
    "cuenta_corriente.cobrar_deuda.tope": {
      usos: ["modelo-de-cobrar-deuda.ts: se quiere cobrar más de lo que debe"],
      fuente: COBRAR_DEUDA,
    },
    "cuenta_corriente.cobrar_deuda.ya_cobrado_recien": {
      usos: ["aviso de cobro de hace menos de un minuto"],
      fuente: COBRO_RECIENTE,
    },
    "cuenta_corriente.cobrar_deuda.ya_cobrado_un_minuto": {
      usos: ["aviso de cobro de hace un minuto"],
      fuente: COBRO_RECIENTE,
    },
    "cuenta_corriente.cobrar_deuda.ya_cobrado_minutos": {
      usos: ["aviso de cobro de hace dos a diez minutos"],
      fuente: COBRO_RECIENTE,
    },
    "cuenta_corriente.cobrar_deuda.si_cobrar": {
      usos: ["botón del aviso que cobra"],
      fuente: COBRO_RECIENTE,
    },
    "cuenta_corriente.cobrar_deuda.no_volver": {
      usos: ["botón del aviso que vuelve sin cobrar"],
      fuente: COBRO_RECIENTE,
    },
    "cuenta_corriente.cobrar_deuda.no_figura": {
      usos: ["aviso tras un corte: el cobro todavía no figura"],
      fuente: NOCHE,
    },
    "cuenta_corriente.cobrar_deuda.minimo_para_buscar": {
      usos: ["ayuda del buscador mientras «Buscar» está apagado"],
      fuente: NOCHE,
    },
    "cuenta_corriente.cobrar_deuda.que_se_pago": {
      usos: ["título de lo aplicado en el recibo"],
      fuente: NOCHE,
    },
  },
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDePantalla;
