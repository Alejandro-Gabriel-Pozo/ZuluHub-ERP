import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  editarNombreDeUsuario,
  editorDeNombreDeUsuario,
  type DependenciasDeNombreDeUsuarioWeb,
} from "./usuarios-nombre-web";

const PERSONA = "0b0b0b0b-1111-4222-8333-444444444441";
const contexto = {} as ContextoOperativo;

function armar(activo = true) {
  const editar = vi.fn(() => Promise.resolve({ ok: true as const, valor: { cambiado: true } }));
  const d = {
    consultas: () => ({
      listarMiembros: () =>
        Promise.resolve({
          ok: true as const,
          valor: [{ personaId: PERSONA, activo, nombreParaMostrar: null, version: 3 }],
        }),
    }),
    casosDeUso: () => ({ editarNombreParaMostrar: editar }),
    respuesta: { registrar: () => undefined, referencia: () => "PD-1" },
  } as unknown as DependenciasDeNombreDeUsuarioWeb;
  return { d, editar };
}

describe("el nombre para mostrar en la ficha", () => {
  it("una persona activa trae el campo (vacío si no tiene nombre) con su versión; una desactivada no tiene campo", async () => {
    expect(await editorDeNombreDeUsuario(armar().d, contexto, { personaId: PERSONA })).toEqual({
      ok: true,
      dato: { nombre: "", version: 3 },
    });
    expect(await editorDeNombreDeUsuario(armar(false).d, contexto, { personaId: PERSONA })).toEqual(
      { ok: true, dato: null },
    );
  });

  it("guarda solo lo que declara la frontera: persona, texto y versión", async () => {
    const { d, editar } = armar();
    await editarNombreDeUsuario(d, contexto, {
      personaId: PERSONA,
      nombre: "Ana",
      version: "3",
      empresaId: "otra",
    });
    expect(editar).toHaveBeenCalledWith(contexto, {
      personaId: PERSONA,
      nombre: "Ana",
      versionEsperada: 3,
    });
  });

  it.each([
    [{ personaId: PERSONA, version: "3" }],
    [{ personaId: PERSONA, nombre: "Ana" }],
    [{ personaId: "x", nombre: "Ana", version: 3 }],
  ])("un pedido sin la forma pedida no llega al caso de uso (%j)", async (crudo) => {
    const { d, editar } = armar();
    expect((await editarNombreDeUsuario(d, contexto, crudo)).ok).toBe(false);
    expect(editar).not.toHaveBeenCalled();
  });
});
