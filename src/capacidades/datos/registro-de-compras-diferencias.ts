import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de «Diferencias de compra» del registro (ver `registro.ts`): los campos de «Resolver», «Cambiar lo pedido» y «Vincular documento». Los pone gerente y administrador (`diferencias_de_compra.resolver`). Qué resolución y qué motivo valen lo decide el dominio
 * (`diferencias.ts`: `leerResolucion`); la pantalla no copia ninguna regla.
 */
const HOJA = "apps/web/ui/plantillas/compras/diferencias/HojaDeResolverDiferencia.cliente.tsx";
const HOJA_DE_CAMBIAR =
  "apps/web/ui/plantillas/compras/diferencias/HojaDeCambiarLoPedido.cliente.tsx";
const VINCULAR =
  "apps/web/ui/plantillas/compras/diferencias/FormularioDeVincularDocumento.cliente.tsx";
const RESOLVER = ["diferencias_de_compra.resolver"] as const;
const REQUIERE = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;
const DE_RESOLVER = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs, `11-especificaciones/decisiones-del-dueno-2026-11.md` filas 173 y 174; dueño 06/12/2026 (resoluciones de una diferencia); textos aceptados por delegación el 23/12/2026 (DEC-COM-224)",
});

export const DATOS_DE_COMPRAS_DIFERENCIAS = {
  "resolucion-de-la-diferencia": {
    ficha: "src/modulos/compras/dominio/diferencias.ts",
    propositos: [DE_RESOLVER("Qué se hace con una diferencia de compra abierta.")],
    consumidores: [HOJA, HOJA_DE_CAMBIAR],
    ponerPor: RESOLVER,
    requiere: REQUIERE,
  },
  "motivo-de-la-resolucion-de-diferencia": {
    ficha: "src/modulos/compras/dominio/diferencias.ts",
    propositos: [DE_RESOLVER("Por qué se resuelve así; queda con quién y cuándo.")],
    consumidores: [HOJA, HOJA_DE_CAMBIAR],
    ponerPor: RESOLVER,
    requiere: REQUIERE,
  },
  "documento-de-la-diferencia": {
    // Cuáles sirven (proveedor, clase, sentido, saldo) lo decide el servidor y la base al vincular.
    ficha: "src/modulos/compras/casos-de-uso/vinculos-de-diferencias.ts",
    propositos: [DE_RESOLVER("Qué documento cubre una diferencia que espera uno.")],
    consumidores: [VINCULAR],
    ponerPor: RESOLVER,
    requiere: REQUIERE,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
