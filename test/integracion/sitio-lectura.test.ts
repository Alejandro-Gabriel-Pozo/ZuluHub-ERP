import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  armarTxPublicaDeSitio,
  crearSitioPublico,
} from "../../src/adaptadores/postgres/sitio-publico";
import {
  crearTransaccionesPublicas,
  type TransaccionesPublicasDePostgres,
} from "../../src/adaptadores/postgres/transacciones-publicas";
import type { AlcanceDelHost } from "../../src/capacidades/experiencia/puerta";
import type { SitioPublico } from "../../src/puertos/sitio-publico";
import { CATALOGOS_DE_PRUEBA_DE_LA_CARTA, MARCA_DEL_HOST } from "./carta-publica-lectura-apoyo";
import { valorDe } from "./catalogo-apoyo";
import type { BaseDePruebas } from "./global";
import { crearDominioDeEmpresa } from "./marcas-apoyo";
import {
  direccionDeImagen,
  empresaConPortal,
  montarPortal,
  nuevoId,
  type Montaje,
} from "./portal-apoyo";
import { sufijoUnico } from "./unicos";

/**
 * La lectura PÚBLICA del sitio con el rol real y el adaptador de la aplicación: solo el host de la empresa, solo publicado, las tarjetas que sirven para algo, y el
 * enlace a la carta en el host de la carta. Se reusa UNA conexión: lo que fija una visita no queda para la siguiente.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("lectura pública del sitio (0482)", () => {
  let c: Montaje;
  let publicas: TransaccionesPublicasDePostgres<ReturnType<typeof armarTxPublicaDeSitio>>;
  let sitioPublico: SitioPublico;

  beforeAll(async () => {
    c = await montarPortal(base as BaseDePruebas);
    publicas = crearTransaccionesPublicas({
      url: c.propia.base.publico,
      armar: armarTxPublicaDeSitio,
      maximoDeConexiones: 1,
    });
    sitioPublico = crearSitioPublico(
      publicas,
      { ahora: () => new Date(Date.now() + 120_000) },
      CATALOGOS_DE_PRUEBA_DE_LA_CARTA,
    );
  });
  afterAll(async () => {
    await publicas.cerrar();
    await c.cerrar();
  });

  const hostDe = (empresaId: string): AlcanceDelHost => ({
    marcaId: MARCA_DEL_HOST,
    duenio: { tipo: "EMPRESA", empresaId },
  });

  /** Empresa con sus dos cartas, un portal con una tarjeta por sucursal y el sitio guardado y publicado. */
  const armar = async (encabezado: string) => {
    const m = await empresaConPortal(c);
    valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        id: nuevoId(),
        variante: "A",
        logoVisible: true,
        tarjetas: [
          {
            sucursalId: m.e.sucursal,
            orden: 0,
            visible: true,
            nombre: `${encabezado} centro`,
            telefono: "1143210000",
            foto: direccionDeImagen("frente"),
          },
          { sucursalId: m.e.otraSucursal, orden: 1, visible: true },
        ],
      }),
    );
    valorDe(await c.casos.guardarSitio(m.e.gerente, { id: nuevoId(), encabezado }));
    valorDe(await c.casos.publicarSitio(m.e.gerente, { publicado: true, versionEsperada: 1 }));
    return m;
  };

  it("el host de cada empresa muestra lo suyo y nada de la otra; otro dueño no muestra nada", async () => {
    const a = await armar("Posada A");
    const b = await armar("Posada B");
    const deA = await sitioPublico.delHost(hostDe(a.e.empresa));
    const deB = await sitioPublico.delHost(hostDe(b.e.empresa));
    expect(deA?.encabezado).toBe("Posada A");
    expect(deB?.encabezado).toBe("Posada B");
    expect(JSON.stringify(deA)).not.toContain("Posada B");
    expect(deA?.tarjetas.map((t) => t.nombre)).toEqual(["Posada A centro"]);
    expect(
      await sitioPublico.delHost({ marcaId: MARCA_DEL_HOST, duenio: { tipo: "MARCA" } }),
    ).toBeNull();
    expect(await sitioPublico.delHost(hostDe(nuevoId()))).toBeNull();
    expect(await sitioPublico.delHost({ ...hostDe(a.e.empresa), marcaId: nuevoId() })).toBeNull();
  });

  it("sin publicar no se ve; al publicarlo de nuevo vuelve", async () => {
    const m = await armar("Posada apagada");
    valorDe(await c.casos.publicarSitio(m.e.gerente, { publicado: false, versionEsperada: 2 }));
    expect(await sitioPublico.delHost(hostDe(m.e.empresa))).toBeNull();
    valorDe(await c.casos.publicarSitio(m.e.gerente, { publicado: true, versionEsperada: 3 }));
    expect(await sitioPublico.delHost(hostDe(m.e.empresa))).not.toBeNull();
  });

  it("la carta se enlaza en el host de carta propio; sin él, la tarjeta sin otra cosa que hacer no sale", async () => {
    const m = await armar("Posada con carta");
    const sin = await sitioPublico.delHost(hostDe(m.e.empresa));
    // Sin host de carta (ni de la empresa ni uno solo de la marca): la segunda tarjeta, sin teléfono ni foto, no se muestra.
    expect(sin?.tarjetas.map((t) => [t.nombre, t.carta])).toEqual([
      ["Posada con carta centro", null],
    ]);
    const host = `carta-${sufijoUnico()}.example.com`.toLowerCase();
    const dominio = await crearDominioDeEmpresa(c.dueno, m.e.empresa, {
      host,
      superficie: "CARTA",
      estado: "ACTIVO",
    });
    const con = await sitioPublico.delHost(hostDe(m.e.empresa));
    expect(con?.tarjetas.map((t) => t.carta?.host)).toEqual([dominio.host, dominio.host]);
    expect(con?.tarjetas[0]?.carta?.codigo).toBe(m.carta1.codigo);
  });

  it("una tarjeta oculta y una empresa suspendida no salen", async () => {
    const m = await armar("Posada oculta");
    await c.dueno.query("update portal_tarjeta set visible = false where empresa_id = $1", [
      m.e.empresa,
    ]);
    expect((await sitioPublico.delHost(hostDe(m.e.empresa)))?.tarjetas).toEqual([]);
    await c.dueno.query(
      "update empresa set estado = 'SUSPENDED', motivo_estado = 'prueba' where id = $1",
      [m.e.empresa],
    );
    expect(await sitioPublico.delHost(hostDe(m.e.empresa))).toBeNull();
  });
});
