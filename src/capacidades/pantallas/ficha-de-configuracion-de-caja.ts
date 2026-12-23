import type { FichaDePantalla } from "./ficha-de-mesas";

/**
 * LAS FICHAS DE LA CONFIGURACIÓN DE CAJA (DDD:174: toda pantalla tiene su ficha): Cajas, Cuentas de cobro y Medios de pago, cada una con su lista, su alta y su edición. Declaran lo que
 * las pantallas YA ofrecen (no crean botones, textos, acciones ni permisos) y las comprueba `ficha-de-configuracion-de-caja.test.ts`. Todas se ven con `cajas.ver`; cada botón sale
 * apagado sin su permiso (solo es una ayuda: decide el servidor). La pantalla «Caja» del mostrador tiene su propia ficha.
 * Previene: una pantalla sin declarar, un texto sin fuente o un botón con una acción que no existe.
 */

const DE_LA_MAQUETA = {
  decidio:
    "el dueño, 09/11/2026 (maqueta «Medios de pago, cuentas y cajas» y sus textos aprobados)",
  donde:
    "Pedernal-docs 10-ux-ui/prototipos-gastronomia/medios.html, tabla «Textos nuevos» y arreglos `TIPOS` y `CTIPOS`",
} as const;
const DATOS_DEL_COBRO = {
  decidio:
    "el dueño, 09/11/2026 (maqueta «datos del cobro»), con la pantalla ajustada el 15/11/2026 (DEC-0585)",
  donde:
    "Pedernal-docs, maqueta datos-cobro.html, tabla «Textos nuevos», y pantalla-medios-de-pago-datos-del-cobro.md §7",
} as const;
const DEL_AVISO_DE_EFECTIVO = {
  decidio:
    "el dueño, 18/12/2026 («sí, pero que diga cuál usar y no solo cuál evitar»; DEC-CAJ-123)",
  donde: "arquitectura/decisiones/registro/DEC-CAJ-123.json",
} as const;

export const FICHA_DE_CAJAS = {
  archivos: [
    "apps/web/app/s/app/(operacion)/caja/cajas/page.tsx",
    "apps/web/app/s/app/(operacion)/caja/cajas/nuevo/page.tsx",
    "apps/web/app/s/app/(operacion)/caja/cajas/[id]/page.tsx",
    "apps/web/ui/plantillas/caja/PantallaDeListaDeCaja.tsx",
    "apps/web/ui/plantillas/caja/PestanasDeCaja.tsx",
    "apps/web/ui/plantillas/caja/pestanas-de-caja.ts",
    "apps/web/ui/plantillas/caja/FormularioDeCaja.cliente.tsx",
    "apps/web/ui/plantillas/caja/modelo-de-cajas.ts",
  ],
  rutas: ["/caja/cajas", "/caja/cajas/nuevo", "/caja/cajas/[id]"],
  titulo: "caja.cajas.titulo",
  acceso: "cajas.ver",
  botones: [
    {
      id: "agregar",
      texto: "caja.cajas.agregar",
      hace: { navega: "/caja/cajas/nuevo" },
      sinPermiso: "APAGADO",
    },
    {
      id: "editar",
      texto: "caja.accion.editar",
      hace: { navega: "/caja/cajas/[id]" },
      sinPermiso: "APAGADO",
    },
    {
      id: "desactivar",
      texto: "caja.accion.desactivar",
      hace: { envia: "cajas.desactivar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "reactivar",
      texto: "caja.accion.reactivar",
      hace: { envia: "cajas.reactivar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar-alta",
      texto: "caja.accion.guardar",
      hace: { envia: "cajas.crear" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar-edicion",
      texto: "caja.accion.guardar",
      hace: { envia: "cajas.editar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "caja.accion.desactivar": { usos: ["cajas/page.tsx"], fuente: DE_LA_MAQUETA },
    "caja.accion.editar": {
      usos: ["cajas/page.tsx", "cajas/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.accion.guardar": {
      usos: ["cajas/nuevo/page.tsx", "cajas/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.accion.reactivar": { usos: ["cajas/page.tsx"], fuente: DE_LA_MAQUETA },
    "caja.cajas.agregar": {
      usos: ["cajas/page.tsx", "cajas/nuevo/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.cajas.titulo": { usos: ["cajas/page.tsx", "pestanas-de-caja.ts"], fuente: DE_LA_MAQUETA },
    "caja.campo.nombre": {
      usos: ["cajas/nuevo/page.tsx", "cajas/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.cuentas.titulo": { usos: ["pestanas-de-caja.ts"], fuente: DE_LA_MAQUETA },
    "caja.medios.titulo": { usos: ["pestanas-de-caja.ts"], fuente: DE_LA_MAQUETA },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;

export const FICHA_DE_CUENTAS_DE_COBRO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/caja/cuentas-de-cobro/page.tsx",
    "apps/web/app/s/app/(operacion)/caja/cuentas-de-cobro/nuevo/page.tsx",
    "apps/web/app/s/app/(operacion)/caja/cuentas-de-cobro/[id]/page.tsx",
    "apps/web/ui/plantillas/caja/PantallaDeListaDeCaja.tsx",
    "apps/web/ui/plantillas/caja/PestanasDeCaja.tsx",
    "apps/web/ui/plantillas/caja/pestanas-de-caja.ts",
    "apps/web/ui/plantillas/caja/FormularioDeCuenta.cliente.tsx",
    "apps/web/ui/plantillas/caja/modelo-de-cuentas-de-cobro.ts",
  ],
  rutas: ["/caja/cuentas-de-cobro", "/caja/cuentas-de-cobro/nuevo", "/caja/cuentas-de-cobro/[id]"],
  titulo: "caja.cuentas.titulo",
  acceso: "cajas.ver",
  botones: [
    {
      id: "agregar",
      texto: "caja.cuentas.agregar",
      hace: { navega: "/caja/cuentas-de-cobro/nuevo" },
      sinPermiso: "APAGADO",
    },
    {
      id: "editar",
      texto: "caja.accion.editar",
      hace: { navega: "/caja/cuentas-de-cobro/[id]" },
      sinPermiso: "APAGADO",
    },
    {
      id: "desactivar",
      texto: "caja.accion.desactivar",
      hace: { envia: "cuentas_de_cobro.desactivar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "reactivar",
      texto: "caja.accion.reactivar",
      hace: { envia: "cuentas_de_cobro.reactivar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar-alta",
      texto: "caja.accion.guardar",
      hace: { envia: "cuentas_de_cobro.crear" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar-edicion",
      texto: "caja.accion.guardar",
      hace: { envia: "cuentas_de_cobro.editar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "caja.accion.desactivar": { usos: ["cuentas-de-cobro/page.tsx"], fuente: DE_LA_MAQUETA },
    "caja.accion.editar": {
      usos: ["cuentas-de-cobro/page.tsx", "cuentas-de-cobro/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.accion.guardar": {
      usos: ["cuentas-de-cobro/nuevo/page.tsx", "cuentas-de-cobro/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.accion.reactivar": { usos: ["cuentas-de-cobro/page.tsx"], fuente: DE_LA_MAQUETA },
    "caja.cajas.titulo": { usos: ["pestanas-de-caja.ts"], fuente: DE_LA_MAQUETA },
    "caja.campo.identificador_opcional": {
      usos: ["cuentas-de-cobro/nuevo/page.tsx", "cuentas-de-cobro/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.campo.nombre": {
      usos: ["cuentas-de-cobro/nuevo/page.tsx", "cuentas-de-cobro/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.campo.sucursal": {
      usos: ["cuentas-de-cobro/nuevo/page.tsx", "cuentas-de-cobro/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.campo.tipo": {
      usos: ["cuentas-de-cobro/nuevo/page.tsx", "cuentas-de-cobro/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.cuentas.agregar": {
      usos: ["cuentas-de-cobro/page.tsx", "cuentas-de-cobro/nuevo/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.cuentas.tipo.cuenta_bancaria": {
      usos: ["modelo-de-cuentas-de-cobro.ts"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.cuentas.tipo.terminal": {
      usos: ["modelo-de-cuentas-de-cobro.ts"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.cuentas.titulo": {
      usos: ["cuentas-de-cobro/page.tsx", "pestanas-de-caja.ts"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.medios.tipo.qr": { usos: ["modelo-de-cuentas-de-cobro.ts"], fuente: DE_LA_MAQUETA },
    "caja.medios.titulo": { usos: ["pestanas-de-caja.ts"], fuente: DE_LA_MAQUETA },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;

export const FICHA_DE_MEDIOS_DE_PAGO = {
  archivos: [
    "apps/web/app/s/app/(operacion)/caja/medios-de-pago/page.tsx",
    "apps/web/app/s/app/(operacion)/caja/medios-de-pago/nuevo/page.tsx",
    "apps/web/app/s/app/(operacion)/caja/medios-de-pago/[id]/page.tsx",
    "apps/web/ui/plantillas/caja/PantallaDeListaDeCaja.tsx",
    "apps/web/ui/plantillas/caja/PestanasDeCaja.tsx",
    "apps/web/ui/plantillas/caja/pestanas-de-caja.ts",
    "apps/web/ui/plantillas/caja/FormularioDeMedio.cliente.tsx",
    "apps/web/ui/plantillas/caja/FormularioDeDatosDelMedio.cliente.tsx",
    "apps/web/ui/plantillas/caja/modelo-de-medios-de-pago.ts",
  ],
  rutas: ["/caja/medios-de-pago", "/caja/medios-de-pago/nuevo", "/caja/medios-de-pago/[id]"],
  titulo: "caja.medios.titulo",
  acceso: "cajas.ver",
  botones: [
    {
      id: "agregar",
      texto: "caja.medios.agregar",
      hace: { navega: "/caja/medios-de-pago/nuevo" },
      sinPermiso: "APAGADO",
    },
    {
      id: "editar",
      texto: "caja.accion.editar",
      hace: { navega: "/caja/medios-de-pago/[id]" },
      sinPermiso: "APAGADO",
    },
    {
      id: "desactivar",
      texto: "caja.accion.desactivar",
      hace: { envia: "medios_de_pago.desactivar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "reactivar",
      texto: "caja.accion.reactivar",
      hace: { envia: "medios_de_pago.reactivar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar-alta",
      texto: "caja.accion.guardar",
      hace: { envia: "medios_de_pago.crear" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar-edicion",
      texto: "caja.accion.guardar",
      hace: { envia: "medios_de_pago.editar" },
      sinPermiso: "APAGADO",
    },
    {
      id: "guardar-datos",
      texto: "caja.accion.guardar",
      hace: { envia: "medios_de_pago.editar" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "caja.accion.desactivar": { usos: ["medios-de-pago/page.tsx"], fuente: DE_LA_MAQUETA },
    "caja.accion.editar": {
      usos: ["medios-de-pago/page.tsx", "medios-de-pago/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.accion.guardar": {
      usos: ["medios-de-pago/nuevo/page.tsx", "medios-de-pago/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.accion.reactivar": { usos: ["medios-de-pago/page.tsx"], fuente: DE_LA_MAQUETA },
    "caja.cajas.titulo": { usos: ["pestanas-de-caja.ts"], fuente: DE_LA_MAQUETA },
    "caja.campo.nombre_opcional": {
      usos: ["medios-de-pago/nuevo/page.tsx", "medios-de-pago/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.campo.tipo": {
      usos: ["medios-de-pago/nuevo/page.tsx", "medios-de-pago/[id]/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.cuentas.titulo": { usos: ["pestanas-de-caja.ts"], fuente: DE_LA_MAQUETA },
    "caja.dato.cuotas": { usos: ["modelo-de-medios-de-pago.ts"], fuente: DATOS_DEL_COBRO },
    "caja.dato.cupon": { usos: ["modelo-de-medios-de-pago.ts"], fuente: DATOS_DEL_COBRO },
    "caja.dato.dni": { usos: ["modelo-de-medios-de-pago.ts"], fuente: DATOS_DEL_COBRO },
    "caja.dato.marca": { usos: ["modelo-de-medios-de-pago.ts"], fuente: DATOS_DEL_COBRO },
    "caja.dato.ultimos4": { usos: ["modelo-de-medios-de-pago.ts"], fuente: DATOS_DEL_COBRO },
    "caja.medios.agregar": {
      usos: ["medios-de-pago/page.tsx", "medios-de-pago/nuevo/page.tsx"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.medios.aviso_efectivo_doble": {
      usos: ["modelo-de-medios-de-pago.ts"],
      fuente: DEL_AVISO_DE_EFECTIVO,
    },
    "caja.medios.cuenta_no_lleva": { usos: ["modelo-de-medios-de-pago.ts"], fuente: DE_LA_MAQUETA },
    "caja.medios.cuenta_opcional": { usos: ["modelo-de-medios-de-pago.ts"], fuente: DE_LA_MAQUETA },
    "caja.medios.datos_que_se_piden": {
      usos: ["medios-de-pago/[id]/page.tsx"],
      fuente: DATOS_DEL_COBRO,
    },
    "caja.medios.tipo.efectivo": { usos: ["modelo-de-medios-de-pago.ts"], fuente: DE_LA_MAQUETA },
    "caja.medios.tipo.otro": { usos: ["modelo-de-medios-de-pago.ts"], fuente: DE_LA_MAQUETA },
    "caja.medios.tipo.qr": { usos: ["modelo-de-medios-de-pago.ts"], fuente: DE_LA_MAQUETA },
    "caja.medios.tipo.tarjeta_credito": {
      usos: ["modelo-de-medios-de-pago.ts"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.medios.tipo.tarjeta_debito": {
      usos: ["modelo-de-medios-de-pago.ts"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.medios.tipo.transferencia": {
      usos: ["modelo-de-medios-de-pago.ts"],
      fuente: DE_LA_MAQUETA,
    },
    "caja.medios.titulo": {
      usos: ["medios-de-pago/page.tsx", "pestanas-de-caja.ts"],
      fuente: DE_LA_MAQUETA,
    },
  },
  estadoDeLaFicha: "TERMINADA",
} as const satisfies FichaDePantalla;
