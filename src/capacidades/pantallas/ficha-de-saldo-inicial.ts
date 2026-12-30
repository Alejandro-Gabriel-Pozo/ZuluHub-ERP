import type { FichaDeLaCuentaCorriente } from "./ficha-de-cuenta-corriente";

const PAGINA = "/caja/cuenta-corriente/[parteId]/saldo-inicial";
const USO = ["apps/web/ui/plantillas/cuenta-corriente/textos-de-cuenta-corriente.ts"];
const FUENTE = {
  decidio:
    "el dueño pidió cargar lo que ya deben los clientes (A-115, 29/12/2026); las palabras las puso el orquestador (DEC-CCL-054) y esperan el OK del dueño",
  donde: "arquitectura/decisiones/registro/DEC-CCL-054.json",
};
const texto = { usos: USO, fuente: FUENTE };

/**
 * LA FICHA DE «SALDO INICIAL» (0277; DDD:174): lo que un cliente ya debía. Se llega desde la ficha de la cuenta (solo quien tiene `cuenta_corriente.cargar_saldo_inicial`); cargar y anular exigen la misma acción.
 */
export const FICHA_DE_SALDO_INICIAL = {
  archivos: [
    "apps/web/app/s/app/(operacion)/caja/cuenta-corriente/[parteId]/saldo-inicial/page.tsx",
    "apps/web/app/s/app/acciones-de-saldo-inicial.ts",
    "apps/web/servidor/saldo-inicial.ts",
    "apps/web/ui/plantillas/cuenta-corriente/PantallaDeSaldoInicial.cliente.tsx",
    "apps/web/ui/plantillas/cuenta-corriente/textos-de-cuenta-corriente.ts",
    "apps/web/ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente.ts",
  ],
  rutas: [PAGINA],
  titulo: "cuenta_corriente.saldo_inicial.titulo",
  acceso: "cuenta_corriente.cargar_saldo_inicial",
  botones: [
    {
      id: "abrir-saldo-inicial",
      texto: "cuenta_corriente.saldo_inicial.titulo",
      hace: { navega: PAGINA },
      sinPermiso: "APAGADO",
    },
    {
      id: "cargar",
      texto: "cuenta_corriente.saldo_inicial.cargar",
      hace: { envia: "cuenta_corriente.cargar_saldo_inicial" },
      sinPermiso: "APAGADO",
    },
    {
      id: "anular",
      texto: "cuenta_corriente.saldo_inicial.anular",
      hace: { envia: "cuenta_corriente.cargar_saldo_inicial" },
      sinPermiso: "APAGADO",
    },
  ],
  estados: { ERROR: "GENERICO", SIN_PERMISO: "GENERICO" },
  textos: {
    "cuenta_corriente.saldo_inicial.titulo": texto,
    "cuenta_corriente.saldo_inicial.cargar": texto,
    "cuenta_corriente.saldo_inicial.anular": texto,
    "cuenta_corriente.saldo_inicial.con_cobros": texto,
    "cuenta_corriente.saldo_inicial.cambio": texto,
  },
  reutilizados: [],
  estadoDeLaFicha: "EN_CONSTRUCCION",
} as const satisfies FichaDeLaCuentaCorriente;
