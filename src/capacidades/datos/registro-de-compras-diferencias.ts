import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/**
 * Los datos de «Diferencias de compra» del registro (ver `registro.ts`): los campos de «Resolver», «Cambiar lo pedido» y «Vincular documento». Los pone gerente y administrador (`diferencias_de_compra.resolver`). Qué resolución y qué motivo valen lo decide el dominio
 * (`diferencias.ts`: `leerResolucion`); la pantalla no copia ninguna regla.
 */
const REQUIERE = { modulo: "compras", estadoDeEmpresa: ["ACTIVE"] } as const;
const HOJA = "apps/web/ui/plantillas/compras/diferencias/HojaDeResolverDiferencia.cliente.tsx";
const HOJA_DE_CAMBIAR =
  "apps/web/ui/plantillas/compras/diferencias/HojaDeCambiarLoPedido.cliente.tsx";
const VINCULAR =
  "apps/web/ui/plantillas/compras/diferencias/FormularioDeVincularDocumento.cliente.tsx";
const TOLERANCIAS =
  "apps/web/ui/plantillas/compras/diferencias/FormularioDeTolerancias.cliente.tsx";
const CONFIGURAR = ["compras.configurar_tolerancias"] as const;
const DE_TOLERAR = (para: string): Proposito => ({
  para,
  fuente:
    "Pedernal-docs, `11-especificaciones/decisiones-del-dueno-2026-11.md` filas 173 y 174; dueño 14 y 16/11/2026 (sin tolerancias por defecto; las fijan gerente o administrador); rótulos aceptados por delegación el 23/12/2026 (DEC-COM-226)",
});
const tolerancia = (para: string) => ({
  // Los topes los valida el dominio (`leerTolerancias`): la pantalla no copia ninguno.
  ficha: "src/modulos/compras/dominio/diferencias.ts",
  propositos: [DE_TOLERAR(para)] as const,
  consumidores: [TOLERANCIAS] as const,
  ponerPor: CONFIGURAR,
  requiere: REQUIERE,
});
const RESOLVER = ["diferencias_de_compra.resolver"] as const;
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
  "tolerancia-de-cantidad": tolerancia(
    "Qué porcentaje facturado de más sobre lo recibido se acepta solo.",
  ),
  "tolerancia-de-precio": tolerancia("Qué porcentaje de diferencia de precio se acepta solo."),
  "tolerancia-de-importe": tolerancia("Hasta qué importe en pesos se acepta solo una diferencia."),
  "tolerancia-de-recepcion": tolerancia("Qué porcentaje de más sobre lo pedido se puede recibir."),
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
