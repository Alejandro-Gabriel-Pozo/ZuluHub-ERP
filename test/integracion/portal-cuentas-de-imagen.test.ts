import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { valorDe } from "./catalogo-apoyo";
import type { BaseDePruebas } from "./global";
import {
  direccionDeImagen,
  empresaConPortal,
  montarPortal,
  nuevoId,
  type Montaje,
} from "./portal-apoyo";

/**
 * La cuenta de imagen del portal se anota sola (decisión del dueño, 30/11/2026): la primera vez que una empresa pega un link de imagen, la cuenta queda registrada en la misma
 * transacción que guarda el portal, sin paso previo. Idempotencia, concurrencia, tope de 2, aislamiento entre empresas, cuenta retirada y auditoría, contra una base real.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

describe.skipIf(base === null)("portal: la cuenta de la imagen se anota sola", () => {
  let c: Montaje;
  beforeAll(async () => {
    c = await montarPortal(base as BaseDePruebas);
  });
  afterAll(async () => {
    await c.cerrar();
  });

  const cuentas = (empresa: string, estado?: string) =>
    c.contar(
      `select count(*) as n from cuenta_de_imagen_declarada where empresa_id = $1 ${estado === undefined ? "" : "and estado = $2"}`,
      estado === undefined ? [empresa] : [empresa, estado],
    );
  const portales = (empresa: string) =>
    c.contar("select count(*) as n from portal_de_empresa where empresa_id = $1", [empresa]);
  const base0 = { variante: "B", logoVisible: true } as const;

  it("la primera imagen de una cuenta la anota (quién, cuándo, auditoría); repetir el guardado, o usar otra imagen de la misma cuenta, no duplica nada", async () => {
    const m = await empresaConPortal(c);
    const id = nuevoId();
    const a = valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        ...base0,
        id,
        imagen: direccionDeImagen("fondo", "mi-cuenta"),
      }),
    );
    expect(await cuentas(m.e.empresa, "ACTIVA")).toBe(1);
    const fila = await c.dueno.query<{ declarada_por: string; proveedor: string; cuenta: string }>(
      "select declarada_por, proveedor, cuenta from cuenta_de_imagen_declarada where empresa_id = $1",
      [m.e.empresa],
    );
    expect(fila.rows[0]).toEqual({
      declarada_por: m.e.personaDelGerente,
      proveedor: "CLOUDINARY",
      cuenta: "mi-cuenta",
    });
    expect(await c.auditoria(m.e.empresa, "CUENTA_DE_IMAGEN_DECLARADA")).toHaveLength(1);
    // Idempotencia: el mismo guardado otra vez (clic doble) no escribe ni audita.
    const b = valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        ...base0,
        id,
        imagen: direccionDeImagen("fondo", "mi-cuenta"),
      }),
    );
    expect(b.yaExistia).toBe(true);
    // Otra imagen de la MISMA cuenta (edición con versión): la cuenta ya está, no se duplica.
    valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        ...base0,
        id,
        imagen: direccionDeImagen("otro-fondo", "mi-cuenta"),
        versionEsperada: a.version,
      }),
    );
    expect(await cuentas(m.e.empresa)).toBe(1);
    expect(await c.auditoria(m.e.empresa, "CUENTA_DE_IMAGEN_DECLARADA")).toHaveLength(1);
  });

  it("la foto de una tarjeta también anota su cuenta", async () => {
    const m = await empresaConPortal(c);
    valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        variante: "A",
        logoVisible: true,
        id: nuevoId(),
        tarjetas: [
          {
            sucursalId: m.e.sucursal,
            orden: 0,
            visible: true,
            foto: direccionDeImagen("local", "cuenta-fotos"),
          },
        ],
      }),
    );
    expect(await cuentas(m.e.empresa, "ACTIVA")).toBe(1);
  });

  it("aislamiento: la cuenta que ya declaró otra empresa no se comparte; cada empresa anota la suya y no ve la de la otra", async () => {
    const a = await empresaConPortal(c);
    const b = await empresaConPortal(c);
    for (const m of [a, b])
      valorDe(
        await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
          ...base0,
          id: nuevoId(),
          imagen: direccionDeImagen("fondo", "agencia"),
        }),
      );
    expect(await cuentas(a.e.empresa, "ACTIVA")).toBe(1);
    expect(await cuentas(b.e.empresa, "ACTIVA")).toBe(1);
    const ajenas = await c.dueno.query(
      "select 1 from cuenta_de_imagen_declarada where empresa_id = $1 and declarada_por = $2",
      [a.e.empresa, b.e.personaDelGerente],
    );
    expect(ajenas.rowCount).toBe(0);
  });

  it("sin permiso o con alcance de una sola sucursal no se anota nada, y la dirección inválida (host, ruta, versión) se rechaza sin tocar las cuentas", async () => {
    const m = await empresaConPortal(c);
    const entrada = (extra: Record<string, unknown>) => ({
      ...base0,
      id: nuevoId(),
      imagen: direccionDeImagen("fondo", "mi-cuenta"),
      ...extra,
    });
    expect(await c.casos.guardarPortalDeLaVidriera(m.e.operador, entrada({}))).toMatchObject({
      ok: false,
    });
    expect(
      await c.casos.guardarPortalDeLaVidriera(m.e.administradorDeUnaSucursal, entrada({})),
    ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    for (const imagen of [
      "https://res.cloudinary.com.malo.com/mi-cuenta/image/upload/v1700000000/x.jpg",
      "https://res.cloudinary.com/mi-cuenta/video/upload/v1700000000/x.jpg",
      "https://res.cloudinary.com/mi-cuenta/image/upload/x.jpg",
      "https://res.cloudinary.com/mi-cuenta/image/fetch/v1700000000/x.jpg",
    ]) {
      expect(await c.casos.guardarPortalDeLaVidriera(m.e.gerente, entrada({ imagen }))).toEqual({
        ok: false,
        error: "IMAGEN_DEL_PORTAL_INVALIDA",
      });
    }
    expect(await cuentas(m.e.empresa)).toBe(0);
    expect(await portales(m.e.empresa)).toBe(0);
    expect(await c.auditoria(m.e.empresa, "CUENTA_DE_IMAGEN_DECLARADA")).toHaveLength(0);
  });

  it("tope: la tercera cuenta se rechaza (CUENTA_DE_IMAGEN_TOPE) y el portal no se guarda; atomicidad: no queda la cuenta ni la auditoría a medias", async () => {
    const m = await empresaConPortal(c);
    const id = nuevoId();
    const a = valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        ...base0,
        id,
        imagen: direccionDeImagen("f", "cuenta-uno"),
      }),
    );
    valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        ...base0,
        id,
        imagen: direccionDeImagen("f", "cuenta-dos"),
        versionEsperada: a.version,
      }),
    );
    expect(await cuentas(m.e.empresa, "ACTIVA")).toBe(2);
    const tercera = await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
      ...base0,
      id,
      imagen: direccionDeImagen("f", "cuenta-tres"),
      versionEsperada: a.version + 1,
    });
    expect(tercera).toEqual({ ok: false, error: "CUENTA_DE_IMAGEN_TOPE" });
    expect(await cuentas(m.e.empresa)).toBe(2);
    expect(await c.auditoria(m.e.empresa, "CUENTA_DE_IMAGEN_DECLARADA")).toHaveLength(2);
    const imagen = await c.dueno.query<{ imagen_cuenta: string }>(
      "select imagen_cuenta from portal_de_empresa where empresa_id = $1",
      [m.e.empresa],
    );
    expect(imagen.rows[0]?.imagen_cuenta).toBe("cuenta-dos");
  });

  it("una cuenta que la empresa retiró no se reactiva sola; la imagen ya guardada de esa cuenta no traba editar lo demás", async () => {
    const m = await empresaConPortal(c);
    const id = nuevoId();
    const a = valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        ...base0,
        id,
        imagen: direccionDeImagen("f", "mi-cuenta"),
      }),
    );
    const cuenta = (
      await c.dueno.query<{ id: string; version: number }>(
        "select id, version from cuenta_de_imagen_declarada where empresa_id = $1",
        [m.e.empresa],
      )
    ).rows[0];
    if (cuenta === undefined) throw new Error("la cuenta no se anotó");
    valorDe(
      await c.casos.retirarCuentaDeImagen(m.e.gerente, {
        id: cuenta.id,
        motivo: "Cerramos la cuenta",
        versionEsperada: cuenta.version,
      }),
    );
    // Cambiar solo el título con la MISMA imagen: se puede.
    const b = valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        ...base0,
        id,
        titulo: "Nuevo título",
        imagen: direccionDeImagen("f", "mi-cuenta"),
        versionEsperada: a.version,
      }),
    );
    // Otra imagen de la cuenta retirada: no.
    expect(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        ...base0,
        id,
        titulo: "Nuevo título",
        imagen: direccionDeImagen("g", "mi-cuenta"),
        versionEsperada: b.version,
      }),
    ).toEqual({ ok: false, error: "CUENTA_DE_IMAGEN_RETIRADA" });
    expect(await cuentas(m.e.empresa, "ACTIVA")).toBe(0);
    expect(await cuentas(m.e.empresa, "RETIRADA")).toBe(1);
  });

  it("concurrencia: dos pegados a la vez de la MISMA cuenta nueva (dos empresas no, la misma empresa) dejan UNA fila de cuenta y UNA auditoría", async () => {
    for (let ronda = 0; ronda < 3; ronda++) {
      const m = await empresaConPortal(c);
      const pedir = (quien: typeof m.e.gerente, imagen: string) =>
        c.casos.guardarPortalDeLaVidriera(quien, {
          ...base0,
          id: nuevoId(),
          imagen: direccionDeImagen(imagen, "misma-cuenta"),
        });
      const r = await Promise.all([pedir(m.e.gerente, "uno"), pedir(m.e.administrador, "dos")]);
      // Un portal por empresa: el segundo recibe VERSION_DESACTUALIZADA, pero la cuenta nunca se duplica.
      expect(r.filter((x) => x.ok).length, `ronda ${ronda}`).toBeGreaterThanOrEqual(1);
      expect(await cuentas(m.e.empresa), `ronda ${ronda}`).toBe(1);
      expect(await c.auditoria(m.e.empresa, "CUENTA_DE_IMAGEN_DECLARADA")).toHaveLength(1);
    }
  });

  it("concurrencia: con una cuenta activa, dos cuentas nuevas distintas a la vez no pasan de dos", async () => {
    for (let ronda = 0; ronda < 3; ronda++) {
      const m = await empresaConPortal(c);
      const id = nuevoId();
      const a = valorDe(
        await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
          ...base0,
          id,
          imagen: direccionDeImagen("f", "cuenta-uno"),
        }),
      );
      const editar = (quien: typeof m.e.gerente, cuenta: string) =>
        c.casos.guardarPortalDeLaVidriera(quien, {
          ...base0,
          id,
          titulo: cuenta,
          imagen: direccionDeImagen("f", cuenta),
          versionEsperada: a.version,
        });
      await Promise.all([editar(m.e.gerente, "cuenta-x"), editar(m.e.administrador, "cuenta-y")]);
      // Con la misma versión una sola edición gana: la cuenta activa nunca supera dos y la imagen guardada es de una cuenta activa.
      expect(await cuentas(m.e.empresa, "ACTIVA"), `ronda ${ronda}`).toBe(2);
      const huerfana = await c.dueno.query(
        `select 1 from portal_de_empresa p where p.empresa_id = $1 and not exists (
           select 1 from cuenta_de_imagen_declarada d where d.empresa_id = p.empresa_id and d.cuenta = p.imagen_cuenta and d.estado = 'ACTIVA')`,
        [m.e.empresa],
      );
      expect(huerfana.rowCount, `ronda ${ronda}`).toBe(0);
    }
  });

  it("el logo de la empresa: el link del dueño se guarda en el portal y su cuenta se anota sola; un guardado sin `logo` lo conserva, vacío lo quita, repetir no duplica ni cambia la versión", async () => {
    const m = await empresaConPortal(c);
    const id = nuevoId();
    const LOGO =
      "https://res.cloudinary.com/bk64dbfb/image/upload/v1786632558/copy_of_descarga_oem0dn.png";
    const a = valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        variante: "A",
        logoVisible: true,
        id,
        logo: LOGO,
      }),
    );
    expect(await cuentas(m.e.empresa, "ACTIVA")).toBe(1);
    const fila = await c.dueno.query<{
      logo_cuenta: string;
      logo_id_publico: string;
      logo_extension: string;
    }>(
      "select logo_cuenta, logo_id_publico, logo_extension from portal_de_empresa where empresa_id = $1",
      [m.e.empresa],
    );
    expect(fila.rows[0]).toEqual({
      logo_cuenta: "bk64dbfb",
      logo_id_publico: "copy_of_descarga_oem0dn",
      logo_extension: "png",
    });
    // Repetir lo mismo no duplica la cuenta ni sube la versión.
    const otra = valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        variante: "A",
        logoVisible: true,
        id,
        logo: LOGO,
        versionEsperada: a.version,
      }),
    );
    expect(otra.version).toBe(a.version);
    expect(await cuentas(m.e.empresa)).toBe(1);
    // Sin `logo` en el pedido se conserva el que tiene el portal (cambiar de variante no lo pierde).
    const b = valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        variante: "B",
        logoVisible: true,
        id,
        versionEsperada: a.version,
      }),
    );
    expect(b.version).toBeGreaterThan(a.version);
    const conservado = await c.dueno.query(
      "select 1 from portal_de_empresa where empresa_id = $1 and logo_cuenta = 'bk64dbfb'",
      [m.e.empresa],
    );
    expect(conservado.rowCount).toBe(1);
    // Vacío lo quita.
    valorDe(
      await c.casos.guardarPortalDeLaVidriera(m.e.gerente, {
        variante: "B",
        logoVisible: true,
        id,
        logo: "",
        versionEsperada: b.version,
      }),
    );
    const quitado = await c.dueno.query(
      "select 1 from portal_de_empresa where empresa_id = $1 and logo_cuenta is null",
      [m.e.empresa],
    );
    expect(quitado.rowCount).toBe(1);
  });
});
