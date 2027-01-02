import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  guardarElSitio,
  mostrarElAlojamiento,
  publicarElSitio,
  type DependenciasDeSitioWeb,
} from "./sitio-web";

const contexto = {} as ContextoOperativo;

const conError = (error: string): DependenciasDeSitioWeb => {
  const falla = vi.fn(() => Promise.resolve({ ok: false as const, error: error as never }));
  return {
    casosDeUso: () => ({ guardarSitio: falla, publicarSitio: falla, mostrarAlojamiento: falla }),
    consultas: () => ({ verSitio: falla }),
    respuesta: { registrar: () => undefined },
  };
};

const lasTres = (d: DependenciasDeSitioWeb) => [
  guardarElSitio(d, contexto, {
    sitioId: "0190b6a0-0000-7000-8000-000000000001",
    versionEsperada: 1,
    encabezado: "Posada",
  }),
  publicarElSitio(d, contexto, { publicado: true, versionEsperada: 1 }),
  mostrarElAlojamiento(d, contexto, { mostrar: true, versionEsperada: 1 }),
];

describe("«Sitio» en la web: los rechazos", () => {
  it("sin alcance a todas las sucursales, las tres acciones dicen quién lo resuelve", async () => {
    for (const respuesta of await Promise.all(lasTres(conError("SUCURSAL_FUERA_DE_ALCANCE")))) {
      expect(respuesta).toMatchObject({
        ok: false,
        error: { codigo: "CATALOGO_SITIO_NECESITA_TODAS_LAS_SUCURSALES" },
      });
    }
  });

  it("otro error de negocio sigue saliendo como el genérico", async () => {
    for (const respuesta of await Promise.all(lasTres(conError("SITIO_SIN_GUARDAR")))) {
      expect(respuesta).toMatchObject({
        ok: false,
        error: { codigo: "CATALOGO_ACCION_NO_PERMITIDA" },
      });
    }
  });
});
