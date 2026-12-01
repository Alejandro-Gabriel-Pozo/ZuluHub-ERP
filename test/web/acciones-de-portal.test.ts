import { describe, expect, it, vi } from "vitest";

/**
 * El archivo `"use server"` del «Portal» (`apps/web/app/s/app/acciones-de-portal.ts`): fino a propósito. Exporta una función asíncrona y delega en `servidor/portal.ts` con lo que ligó la página (el portal o su
 * clave de creación y la versión vista) y el formulario tal cual: la empresa y la persona las fija el servidor, no la acción.
 */
vi.mock("server-only", () => ({}));
const delegadas = vi.hoisted(() => ({ llamadas: [] as unknown[][] }));
vi.mock("../../apps/web/servidor/portal", () => ({
  guardarElAspectoDelPortal: (...args: unknown[]) => {
    delegadas.llamadas.push(args);
    return Promise.resolve({ error: null });
  },
}));

import * as acciones from "../../apps/web/app/s/app/acciones-de-portal";

describe("las acciones de servidor del «Portal» expuestas a Next", () => {
  it("exporta solo la acción de guardar, asíncrona", () => {
    expect(Object.keys(acciones)).toEqual(["guardarElAspectoDelPortalAccion"]);
    expect(acciones.guardarElAspectoDelPortalAccion.constructor.name).toBe("AsyncFunction");
  });

  it("guardar delega con lo que ligó la página y el formulario, sin el estado anterior", async () => {
    const ligado = { portalId: "p-1", versionEsperada: 3 };
    const datos = new FormData();
    datos.set("titulo", "Elegí dónde ir");
    delegadas.llamadas.length = 0;
    expect(await acciones.guardarElAspectoDelPortalAccion(ligado, { error: null }, datos)).toEqual({
      error: null,
    });
    expect(delegadas.llamadas).toEqual([[ligado, datos]]);
  });
});
