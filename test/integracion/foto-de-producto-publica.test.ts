import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearMemoriaDeLogos } from "../../src/capacidades/activos/memoria-de-logos";
import type { AlcanceDelHost } from "../../src/capacidades/experiencia/puerta";
import { direccionDeProducto } from "../../src/capacidades/experiencia/vidriera/direccion";
import { fotoPublicaDelProducto } from "../../src/capacidades/experiencia/vidriera/foto-publica";
import type { ImagenesExternas } from "../../src/puertos/imagenes-externas";
import { ok } from "../../src/primitivas/resultado/resultado";
import { deLaEmpresa, deLaMarca } from "../utilidades/alcance-del-host";
import { montarCatalogo, precioDeBase } from "./catalogo-apoyo";
import { cartaDeBase, cuentaDeImagenDeBase, empresaDeCarta } from "./carta-publica-apoyo";
import {
  MARCA_DEL_HOST,
  OTRA_MARCA,
  adaptadorReal,
  asignarVersion,
  darleLaCartaAlPlan,
  versionDeLaCarta,
  type Catalogo,
} from "./carta-publica-lectura-apoyo";
import type { BaseDePruebas } from "./global";

/**
 * La foto de un producto (DEC-CAT-044) contra la base real y el rol público, con el mismo recorrido y las mismas defensas que el logo de la carta
 * (`logo-de-carta-publico.test.ts`): el traedor es de mentira (lo que se prueba es la PUERTA y la resolución del producto por su SEGMENTO), la memoria es la
 * real. Una carta que no se sirve, un segmento que no resuelve, una versión vieja o una cuenta no declarada dan la MISMA respuesta vacía, sin salir a internet.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const BYTES = new Uint8Array([7, 7, 7]);
const FOTO = {
  foto_proveedor: "CLOUDINARY",
  foto_cuenta: "demo",
  foto_id_publico: "carta/plato",
  foto_version: "1700000000",
  foto_extension: "jpg",
};
const TRAMO = "1700000000.webp";

describe.skipIf(base === null)("la foto de un producto, contra la base real", () => {
  let c: Catalogo;
  let vidriera: ReturnType<typeof adaptadorReal>["vidriera"];
  let publicas: ReturnType<typeof adaptadorReal>["publicas"];
  beforeAll(async () => {
    c = await montarCatalogo(base as BaseDePruebas);
    ({ vidriera, publicas } = adaptadorReal(c, () => new Date(Date.now() + 120_000)));
  });
  afterAll(async () => {
    await publicas.cerrar();
    await c.cerrar();
  });

  const empresaConCartaYFoto = async (plan: "completo" | "sin-perilla" = "completo") => {
    const e = await empresaDeCarta(c.entorno, c.dueno);
    const seccion = crypto.randomUUID();
    await c.dueno.query(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden, activa) values ($1, $2, 'Platos', 'platos', 0, true)",
      [seccion, e.empresa],
    );
    await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
      e.producto,
      seccion,
    ]);
    await precioDeBase(c.dueno, {
      empresa: e.empresa,
      producto: e.producto,
      precio: "1500",
      desde: "2026-10-01T00:00:00Z",
    });
    const carta = await cartaDeBase(c.dueno, e.empresa, e.s1);
    if (plan === "completo") {
      await darleLaCartaAlPlan(c, e.empresa);
    } else {
      const { rows } = await c.dueno.query<{ tenant_id: string }>(
        "select tenant_id from empresa where id = $1",
        [e.empresa],
      );
      await asignarVersion(
        c,
        rows[0]?.tenant_id as string,
        await versionDeLaCarta(c, { conPerilla: false }),
      );
      await c.dueno.query(
        "insert into modulo_de_empresa (empresa_id, modulo) values ($1, 'vidriera')",
        [e.empresa],
      );
    }
    // La cuenta de la foto tiene que estar declarada por la empresa ANTES de guardar la foto (0102).
    await cuentaDeImagenDeBase(c.dueno, e.empresa, e.persona, FOTO.foto_cuenta);
    await c.dueno.query(
      `update producto set foto_proveedor = $2, foto_cuenta = $3, foto_id_publico = $4, foto_version = $5, foto_extension = $6 where id = $1`,
      [e.producto, ...Object.values(FOTO)],
    );
    const { rows: nombres } = await c.dueno.query<{ nombre: string }>(
      "select nombre from producto where id = $1",
      [e.producto],
    );
    const segmento = direccionDeProducto(carta.id, {
      productoId: e.producto,
      nombre: nombres[0]?.nombre as string,
    }).segmento;
    return { ...e, carta, segmento };
  };

  const sistema = () => {
    const traerImagenDelPortal = vi.fn<ImagenesExternas["traerImagenDelPortal"]>(() =>
      Promise.resolve(ok(BYTES)),
    );
    const pedir = (host: AlcanceDelHost, codigo: string, segmento: string, tramo = TRAMO) =>
      fotoPublicaDelProducto(
        {
          vidriera,
          traedor: { traerImagenDelPortal },
          memoria: crearMemoriaDeLogos(() => Date.now()),
        },
        host,
        codigo,
        segmento,
        tramo,
      );
    return { traerImagenDelPortal, pedir };
  };

  it("una carta en línea, de esta marca y con su plan: se sirve, y el destino sale de lo guardado", async () => {
    const m = await empresaConCartaYFoto();
    const { traerImagenDelPortal, pedir } = sistema();
    expect(await pedir(deLaMarca(MARCA_DEL_HOST), m.carta.codigo, m.segmento)).toBe(BYTES);
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
    expect(traerImagenDelPortal.mock.calls[0]?.[0].url).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_fill,ar_4:3,w_480,f_webp,q_80/v1700000000/carta/plato.jpg",
    );
  });

  it("el host dedicado de ESA empresa también la sirve", async () => {
    const m = await empresaConCartaYFoto();
    const { pedir } = sistema();
    expect(await pedir(deLaEmpresa(MARCA_DEL_HOST, m.empresa), m.carta.codigo, m.segmento)).toBe(
      BYTES,
    );
  });

  it("A-1: la misma respuesta vacía, sin salir a internet, para otra marca, otra empresa en un host dedicado, código inventado o segmento que no resuelve", async () => {
    const m = await empresaConCartaYFoto();
    const otra = await empresaConCartaYFoto();
    const { traerImagenDelPortal, pedir } = sistema();
    expect(await pedir(deLaMarca(OTRA_MARCA), m.carta.codigo, m.segmento)).toBeNull();
    expect(
      await pedir(deLaEmpresa(MARCA_DEL_HOST, otra.empresa), m.carta.codigo, m.segmento),
    ).toBeNull();
    expect(await pedir(deLaMarca(MARCA_DEL_HOST), "no-existe-0123456789ab", m.segmento)).toBeNull();
    expect(await pedir(deLaMarca(MARCA_DEL_HOST), m.carta.codigo, "no-es-un-segmento")).toBeNull();
    expect(await pedir(deLaMarca(MARCA_DEL_HOST), m.carta.codigo, otra.segmento)).toBeNull();
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
  });

  it("una carta fuera de línea deja de entregar la foto de sus productos", async () => {
    const m = await empresaConCartaYFoto();
    await c.dueno.query("update vidriera_publica set estado = 'FUERA_DE_LINEA' where id = $1", [
      m.carta.id,
    ]);
    const { traerImagenDelPortal, pedir } = sistema();
    expect(await pedir(deLaMarca(MARCA_DEL_HOST), m.carta.codigo, m.segmento)).toBeNull();
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
  });

  it("un plan sin la perilla de la carta no la sirve ni entrega la foto", async () => {
    const m = await empresaConCartaYFoto("sin-perilla");
    const { traerImagenDelPortal, pedir } = sistema();
    expect(await pedir(deLaMarca(MARCA_DEL_HOST), m.carta.codigo, m.segmento)).toBeNull();
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
  });

  it("un producto sin foto, o una versión vieja, nueva o inventada: vacío y sin salir a internet", async () => {
    const m = await empresaConCartaYFoto();
    const sinFoto = await empresaConCartaYFoto();
    await c.dueno.query(
      "update producto set foto_proveedor = null, foto_cuenta = null, foto_id_publico = null, foto_version = null, foto_extension = null where id = $1",
      [sinFoto.producto],
    );
    const { traerImagenDelPortal, pedir } = sistema();
    expect(
      await pedir(deLaMarca(MARCA_DEL_HOST), sinFoto.carta.codigo, sinFoto.segmento),
    ).toBeNull();
    for (const tramo of ["1699999999.webp", "1700000001.webp", "1700000000", "1700000000.png"]) {
      expect(
        await pedir(deLaMarca(MARCA_DEL_HOST), m.carta.codigo, m.segmento, tramo),
        tramo,
      ).toBeNull();
    }
    expect(traerImagenDelPortal).not.toHaveBeenCalled();
  });

  it("al cambiar la foto, la versión nueva se sirve y la vieja deja de servirse", async () => {
    const m = await empresaConCartaYFoto();
    const { traerImagenDelPortal, pedir } = sistema();
    expect(await pedir(deLaMarca(MARCA_DEL_HOST), m.carta.codigo, m.segmento)).toBe(BYTES);
    await c.dueno.query("update producto set foto_version = '1800000000' where id = $1", [
      m.producto,
    ]);
    expect(await pedir(deLaMarca(MARCA_DEL_HOST), m.carta.codigo, m.segmento)).toBeNull();
    expect(
      await pedir(deLaMarca(MARCA_DEL_HOST), m.carta.codigo, m.segmento, "1800000000.webp"),
    ).toBe(BYTES);
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(2);
  });

  it("la misma visita repetida (doble clic, reintento), con la MISMA memoria, no repite el viaje", async () => {
    const m = await empresaConCartaYFoto();
    const traerImagenDelPortal = vi.fn<ImagenesExternas["traerImagenDelPortal"]>(() =>
      Promise.resolve(ok(BYTES)),
    );
    const memoria = crearMemoriaDeLogos(() => Date.now());
    const pedir = () =>
      fotoPublicaDelProducto(
        { vidriera, traedor: { traerImagenDelPortal }, memoria },
        deLaMarca(MARCA_DEL_HOST),
        m.carta.codigo,
        m.segmento,
        TRAMO,
      );
    expect(await pedir()).toBe(BYTES);
    expect(await pedir()).toBe(BYTES);
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
  });

  const retirarLaCuenta = (empresa: string, persona: string) =>
    c.dueno.query(
      "update cuenta_de_imagen_declarada set estado = 'RETIRADA', retirada_por = $2, motivo_de_retiro = 'prueba' where empresa_id = $1 and estado = 'ACTIVA'",
      [empresa, persona],
    );

  it("D-1: la foto de una cuenta RETIRADA (o que la empresa no declaró) deja de servirse en el acto: el mismo 404, ningún pedido saliente; al volver a declararla, la foto vuelve sin tocar el producto", async () => {
    const m = await empresaConCartaYFoto();
    const { traerImagenDelPortal, pedir } = sistema();
    const host = deLaMarca(MARCA_DEL_HOST);
    expect(await pedir(host, m.carta.codigo, m.segmento)).toBe(BYTES);
    expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);

    await retirarLaCuenta(m.empresa, m.persona);
    const otro = sistema();
    expect(await otro.pedir(host, m.carta.codigo, m.segmento)).toBeNull();
    expect(otro.traerImagenDelPortal).not.toHaveBeenCalled();
    // El producto guarda su foto (no se tocó): al declarar la cuenta de nuevo, vuelve.
    const { rows } = await c.dueno.query<{ foto_cuenta: string | null }>(
      "select foto_cuenta from producto where id = $1",
      [m.producto],
    );
    expect(rows[0]?.foto_cuenta).toBe(FOTO.foto_cuenta);
    await cuentaDeImagenDeBase(c.dueno, m.empresa, m.persona, FOTO.foto_cuenta);
    const vuelve = sistema();
    expect(await vuelve.pedir(host, m.carta.codigo, m.segmento)).toBe(BYTES);
  });
});
