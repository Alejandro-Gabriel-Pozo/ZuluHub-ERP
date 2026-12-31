import { describe, expect, it } from "vitest";
import type { ClaveAccion } from "../../src/capacidades/modulos/catalogo";
import { REGLAS_DE_EMPRESA } from "../../src/capacidades/permisos/empresa";
import { exigirAcciones } from "../../src/capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import {
  comprobarQueOpera,
  type EstadoDeEmpresa,
  type EstadoDeTenant,
} from "../../src/contexto/estados";
import type { EmpresaId } from "../../src/primitivas/identificadores/marca";
import { autorizar as deCarta } from "../../src/modulos/vidriera/casos-de-uso/comun";
import { autorizar as deCatalogo } from "../../src/modulos/catalogo/casos-de-uso/comun";
import { autorizar as deClientes } from "../../src/modulos/clientes/casos-de-uso/comun";
import { autorizar as deCompras } from "../../src/modulos/compras/casos-de-uso/comun";
import { autorizar as dePortal } from "../../src/modulos/portal/casos-de-uso/comun";
import { autorizar as deProduccion } from "../../src/modulos/produccion/casos-de-uso/comun";
import { autorizar as deStock } from "../../src/modulos/stock/casos-de-uso/comun";

/**
 * Contrato transversal de `autorizar` (auditoría de invariantes del 18/12/2026, P9; sin refactor). Cada módulo escribió SU copia del primer paso de todo comando
 * (compras, carta, clientes, catálogo, stock, portal y producción, que delega en stock): «el guard del servidor con la(s) acción(es) y DESPUÉS que la empresa opere».
 * Esta prueba compara las 7 contra la composición de referencia (`exigirAcciones` y luego `comprobarQueOpera`) en una matriz de rol × módulo activado × estado de
 * la empresa y del tenant, y fija el ORDEN: si el permiso falla, no se mira el estado de la empresa (ni se lee nada de más). Nada viene del frontend: el actor se
 * lee dentro de la transacción.
 * Previene: que una copia deje de comprobar que la empresa opere (una empresa suspendida seguiría operando), invierta el orden (filtre por un 500 si falta la empresa)
 * o no pida TODAS las acciones, sin que ninguna otra prueba lo vea. No unifica nada.
 */

type Rol = "ADMINISTRADOR" | "GERENTE" | "OPERADOR" | null;
type Estados = Readonly<{ empresa: EstadoDeEmpresa; tenant: EstadoDeTenant }>;

const EMPRESA = "00000000-0000-4000-8000-0000000000e1" as EmpresaId;
const CONTEXTO = { empresaId: EMPRESA } as unknown as ContextoOperativo;

function tx(rol: Rol, modulos: readonly string[], estados: Estados | null) {
  const lecturas: string[] = [];
  const fake = {
    autorizacion: {
      delActor: () => {
        lecturas.push("actor");
        return Promise.resolve({ rol, modulosActivados: modulos, modulosHabilitados: modulos });
      },
    },
    empresas: {
      obtener: () => {
        lecturas.push("empresa");
        return Promise.resolve(
          estados === null ? null : { tenantId: "t1", estado: estados.empresa },
        );
      },
    },
    tenants: {
      obtener: () => {
        lecturas.push("tenant");
        return Promise.resolve(estados === null ? null : { estado: estados.tenant });
      },
    },
  };
  return { fake: fake as never, lecturas };
}

/** Lo que tiene que dar cualquier copia: el permiso primero, y recién entonces el estado de la empresa. */
async function referencia(
  rol: Rol,
  modulos: readonly string[],
  estados: Estados,
  acciones: readonly [ClaveAccion, ...ClaveAccion[]],
) {
  const { fake } = tx(rol, modulos, estados);
  const permiso = await exigirAcciones(REGLAS_DE_EMPRESA, acciones, () =>
    (fake as { autorizacion: { delActor: () => Promise<never> } }).autorizacion.delActor(),
  );
  if (!permiso.ok) return permiso;
  return comprobarQueOpera(EMPRESA, new Map([[EMPRESA, estados]]));
}

type Copia = Readonly<{
  nombre: string;
  modulo: string;
  accion: ClaveAccion;
  /** Una acción de OTRO módulo (apagado en la matriz): para probar que se piden TODAS. `null`: la copia recibe una sola acción. */
  otra: ClaveAccion | null;
  correr: (t: never, acciones: readonly [ClaveAccion, ...ClaveAccion[]]) => Promise<unknown>;
}>;

const COPIAS: readonly Copia[] = [
  {
    nombre: "compras",
    modulo: "compras",
    accion: "recepciones.ver",
    otra: "stock.ver",
    correr: (t, a) => deCompras(t, CONTEXTO, REGLAS_DE_EMPRESA, a),
  },
  {
    nombre: "carta",
    modulo: "catalogo",
    accion: "productos.ver",
    otra: "stock.ver",
    correr: (t, a) => deCarta(t, CONTEXTO, REGLAS_DE_EMPRESA, a),
  },
  {
    nombre: "clientes",
    modulo: "clientes",
    accion: "partes.ver",
    otra: "stock.ver",
    correr: (t, a) => deClientes(t, CONTEXTO, REGLAS_DE_EMPRESA, a),
  },
  {
    nombre: "catalogo",
    modulo: "catalogo",
    accion: "productos.ver",
    otra: "stock.ver",
    correr: (t, a) => deCatalogo(t, CONTEXTO, REGLAS_DE_EMPRESA, a),
  },
  {
    nombre: "stock",
    modulo: "stock",
    accion: "stock.ver",
    otra: "productos.ver",
    correr: (t, a) => deStock(t, CONTEXTO, REGLAS_DE_EMPRESA, a),
  },
  {
    nombre: "produccion (delega en stock)",
    modulo: "produccion",
    accion: "transformaciones.ver",
    otra: "productos.ver",
    correr: (t, a) => deProduccion(t, CONTEXTO, REGLAS_DE_EMPRESA, a),
  },
  {
    nombre: "portal (una sola acción)",
    modulo: "vidriera",
    accion: "vidrieras.ver",
    otra: null,
    correr: (t, a) => dePortal(t, CONTEXTO, REGLAS_DE_EMPRESA, a[0]),
  },
];

const ROLES: readonly Rol[] = ["ADMINISTRADOR", "GERENTE", "OPERADOR", null];
const ESTADOS: readonly Estados[] = [
  { empresa: "ACTIVE", tenant: "ACTIVE" },
  { empresa: "SUSPENDED", tenant: "ACTIVE" },
  { empresa: "CANCELLED", tenant: "ACTIVE" },
  { empresa: "PROVISIONING", tenant: "ACTIVE" },
  { empresa: "ACTIVE", tenant: "SUSPENDED" },
];

describe.each(COPIAS)("autorizar de $nombre", (copia) => {
  it.each(
    ROLES.flatMap((rol) =>
      [true, false].flatMap((activo) => ESTADOS.map((estados) => [rol, activo, estados] as const)),
    ),
  )(
    "rol %s, módulo activo %s, estados %j: lo mismo que la referencia",
    async (rol, activo, estados) => {
      const modulos = activo ? [copia.modulo] : [];
      const esperado = await referencia(rol, modulos, estados, [copia.accion]);
      const { fake } = tx(rol, modulos, estados);
      expect(await copia.correr(fake, [copia.accion])).toEqual(esperado);
    },
  );

  it("cuando el permiso falla no se lee el estado de la empresa ni del tenant", async () => {
    const { fake, lecturas } = tx(null, [copia.modulo], {
      empresa: "SUSPENDED",
      tenant: "SUSPENDED",
    });
    const r = await copia.correr(fake, [copia.accion]);
    expect(r).toMatchObject({ ok: false });
    expect(lecturas).toEqual(["actor"]);
  });

  it("con permiso y empresa activa pasa, y lee el actor, la empresa y el tenant", async () => {
    const { fake, lecturas } = tx("GERENTE", [copia.modulo], {
      empresa: "ACTIVE",
      tenant: "ACTIVE",
    });
    expect(await copia.correr(fake, [copia.accion])).toEqual({ ok: true, valor: null });
    expect(lecturas).toEqual(["actor", "empresa", "tenant"]);
  });

  it("si la empresa no es visible no se autoriza a ciegas: lanza (fail closed)", async () => {
    const { fake } = tx("GERENTE", [copia.modulo], null);
    await expect(copia.correr(fake, [copia.accion])).rejects.toThrow();
  });

  const otra = copia.otra;
  if (otra !== null)
    it("con varias acciones se piden TODAS: si una es de un módulo apagado, se rechaza", async () => {
      const { fake } = tx("GERENTE", [copia.modulo], { empresa: "ACTIVE", tenant: "ACTIVE" });
      const r = await copia.correr(fake, [copia.accion, otra]);
      expect(r).toMatchObject({ ok: false });
    });
});
