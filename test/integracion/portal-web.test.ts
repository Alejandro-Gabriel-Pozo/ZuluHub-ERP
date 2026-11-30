import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  guardarElPortal,
  verElPortal,
  type DependenciasDePortalWeb,
} from "../../src/composicion/portal-web";
import { valorDe, type EscenarioDeCatalogo } from "./catalogo-apoyo";
import { direccionDeImagen, empresaConPortal, montarPortal, type Montaje } from "./portal-apoyo";

/**
 * El portal de la vidriera por la capa web (`portal-web.ts`) contra una base real y los roles reales: ver y guardar; el mismo gesto repetido (clic doble) deja UN portal y UNA auditoría; dos
 * guardados A LA VEZ con la misma clave, igual; una versión vieja no pisa; la empresa y la persona las pone el servidor; el operador ve y no cambia; lo de una empresa no se ve en otra; todo error de
 * datos sale con el genérico y la cuenta de la imagen se anota sola en la misma transacción. El caso de uso en sí tiene sus pruebas en `portal-casos-de-uso.test.ts`.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RONDAS = 3;
const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";

describe.skipIf(base === null)("portal de la web", () => {
  let c: Montaje;
  let d: DependenciasDePortalWeb;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarPortal(base);
    d = {
      casosDeUso: () => c.casos,
      consultas: () => c.consultas,
      respuesta: { registrar: () => undefined },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const pedido = (extra: Record<string, unknown> = {}) => ({
    portalId: randomUUID(),
    versionEsperada: null,
    variante: "B",
    logoVisible: true,
    ...extra,
  });
  const portales = (e: EscenarioDeCatalogo) =>
    c.contar("select count(*) as n from portal_de_empresa where empresa_id = $1", [e.empresa]);
  const auditorias = async (e: EscenarioDeCatalogo, accion: string) =>
    (await c.auditoria(e.empresa, accion)).length;

  it("sin portal la vista es null; guardar lo crea y la vista lo devuelve con su versión, su ruta y SIN el código ni la empresa en los datos", async () => {
    const { e } = await empresaConPortal(c);
    expect(await verElPortal(d, e.gerente)).toEqual({ ok: true, dato: null });
    const guardado = await guardarElPortal(d, e.gerente, pedido({ titulo: "Elegí dónde ir" }));
    expect(guardado).toMatchObject({ ok: true, dato: { version: 1, yaExistia: false } });
    const vista = await verElPortal(d, e.gerente);
    expect(vista).toMatchObject({
      ok: true,
      dato: { version: 1, titulo: "Elegí dónde ir", variante: "B" },
    });
    if (vista.ok && vista.dato !== null) {
      expect(vista.dato.rutaPublica).toMatch(/^\/s\/portal\/[A-Za-z0-9_-]{22,64}$/);
      expect(JSON.stringify(vista.dato)).not.toContain(e.empresa);
    }
  });

  it("repetir el mismo gesto (clic doble, reintento) deja UN portal y UNA auditoría; la segunda es yaExistia", async () => {
    const { e } = await empresaConPortal(c);
    const p = pedido({ titulo: "Uno" });
    const a = await guardarElPortal(d, e.gerente, p);
    const b = await guardarElPortal(d, e.gerente, p);
    expect(a.ok && !a.dato.yaExistia).toBe(true);
    expect(b.ok && b.dato.yaExistia).toBe(true);
    expect(await portales(e)).toBe(1);
    expect(await auditorias(e, "PORTAL_CREADO")).toBe(1);
  });

  it("dos guardados a la vez con la misma clave dejan UN portal y UNA auditoría", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda++) {
      const { e } = await empresaConPortal(c);
      const p = pedido({ titulo: "A la vez" });
      const r = await Promise.all([
        guardarElPortal(d, e.gerente, p),
        guardarElPortal(d, e.gerente, p),
      ]);
      expect(
        r.every((x) => x.ok),
        `ronda ${ronda}`,
      ).toBe(true);
      expect(await portales(e), `ronda ${ronda}`).toBe(1);
      expect(await auditorias(e, "PORTAL_CREADO"), `ronda ${ronda}`).toBe(1);
    }
  });

  it("una versión vieja no pisa (genérico, sin escribir); la vigente sí", async () => {
    const { e } = await empresaConPortal(c);
    const p = pedido({ titulo: "Uno" });
    const creado = valorDe(await toResultado(guardarElPortal(d, e.gerente, p)));
    const editar = (version: number, titulo: string) =>
      guardarElPortal(d, e.gerente, { ...p, versionEsperada: version, titulo });
    expect(await editar(creado.version, "Dos")).toMatchObject({ ok: true, dato: { version: 2 } });
    const vieja = await editar(creado.version, "Tres");
    expect(vieja).toMatchObject({ ok: false, error: { codigo: GENERICO } });
    const vista = await verElPortal(d, e.gerente);
    expect(vista).toMatchObject({ ok: true, dato: { titulo: "Dos", version: 2 } });
  });

  it("la empresa y la persona las pone el servidor: lo que el pedido trae de más se descarta", async () => {
    const a = await empresaConPortal(c);
    const b = await empresaConPortal(c);
    const r = await guardarElPortal(
      d,
      a.e.gerente,
      pedido({ empresaId: b.e.empresa, personaId: b.e.personaDelGerente }),
    );
    expect(r.ok).toBe(true);
    expect(await portales(a.e)).toBe(1);
    expect(await portales(b.e)).toBe(0);
  });

  it("el operador ve y no guarda (SIN_PERMISO, sin escribir); el administrador de una sola sucursal tampoco", async () => {
    const { e } = await empresaConPortal(c);
    valorDe(await toResultado(guardarElPortal(d, e.gerente, pedido())));
    expect(await verElPortal(d, e.operador)).toMatchObject({ ok: true });
    expect(await guardarElPortal(d, e.operador, pedido())).toMatchObject({
      ok: false,
      error: { codigo: "SIN_PERMISO" },
    });
    expect(await guardarElPortal(d, e.administradorDeUnaSucursal, pedido())).toMatchObject({
      ok: false,
    });
    expect(await portales(e)).toBe(1);
  });

  it("aislamiento: el portal de una empresa no se ve en otra", async () => {
    const a = await empresaConPortal(c);
    const b = await empresaConPortal(c);
    valorDe(await toResultado(guardarElPortal(d, a.e.gerente, pedido({ titulo: "De A" }))));
    expect(await verElPortal(d, b.e.gerente)).toEqual({ ok: true, dato: null });
  });

  it("la imagen anota su cuenta sola en la misma transacción; una dirección inválida es el genérico y no deja nada", async () => {
    const { e } = await empresaConPortal(c);
    const mala = await guardarElPortal(
      d,
      e.gerente,
      pedido({ imagen: "https://ejemplo.com/a/image/upload/v1/x.jpg" }),
    );
    expect(mala).toMatchObject({ ok: false, error: { codigo: GENERICO } });
    expect(await portales(e)).toBe(0);
    const buena = await guardarElPortal(
      d,
      e.gerente,
      pedido({ imagen: direccionDeImagen("fondo", "mi-cuenta") }),
    );
    expect(buena.ok).toBe(true);
    expect(await auditorias(e, "CUENTA_DE_IMAGEN_DECLARADA")).toBe(1);
    const vista = await verElPortal(d, e.gerente);
    expect(vista).toMatchObject({
      ok: true,
      dato: { imagen: direccionDeImagen("fondo", "mi-cuenta") },
    });
  });
});

/** `valorDe` espera el `Resultado` de los casos de uso; la respuesta de la web trae `dato`. */
async function toResultado<D>(
  r: Promise<{ ok: true; dato: D } | { ok: false; error: { codigo: string } }>,
): Promise<{ ok: true; valor: D } | { ok: false; error: string }> {
  const x = await r;
  return x.ok ? { ok: true, valor: x.dato } : { ok: false, error: x.error.codigo };
}
