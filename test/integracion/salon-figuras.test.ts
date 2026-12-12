import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { EscenarioDeVentas } from "./ventas-apoyo";
import { nuevoId, valorDe } from "./ventas-apoyo";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";

/**
 * Etapa 2 del plano vivo, PR 1 (0171): las figuras del plano (barra, pared, puerta, columna, cocina, fuera del salón) con los casos de uso reales y el rol de la aplicación. Se guarda TODO O NADA:
 * alta idempotente por id, control de versión, quitar (desactivar, nunca borrar), figuras que no se pisan entre sí ni con una mesa (también con dos guardados a la vez), lista de permitidos, aislamiento por
 * empresa, permisos (`mesas.editar` escribe, `mesas.ver` mira) y auditoría en la misma transacción.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const alta = (figuraId: string, tipo: string, columna: number, fila: number, ancho = 2, alto = 1) =>
  ({ accion: "CREAR", figuraId, tipo, columna, fila, ancho, alto }) as const;

describe.skipIf(base === null)("salón: figuras del plano", () => {
  let m: MundoDeSalon;
  let e: EscenarioDeVentas;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
    e = await m.escenario();
  });
  afterAll(async () => {
    await m.cerrar();
  });

  const guardar = (cambios: readonly object[], contexto = e.gerente, sucursalId = e.sucursal) =>
    m.salon.guardarElPlano(contexto, { sucursalId, cambios: cambios as never });
  const figuras = async (escenario = e) =>
    valorDe(
      await m.consultasDeSalon.figurasDelPlano(escenario.gerente, {
        sucursalId: escenario.sucursal,
      }),
    );
  const celdasActivas = (id: string) =>
    m.contar("select count(*) as n from figura_celda where figura_id = $1 and activa", [id]);

  it("I1: guardar dos veces el mismo plano deja una sola figura por id y devuelve yaExistia; con otro contenido, FIGURA_ID_EN_USO", async () => {
    const id = nuevoId();
    const r = valorDe(await guardar([alta(id, "BARRA", 1, 1, 4, 1)]));
    expect(r.figuras).toEqual([{ figuraId: id, version: 1, yaExistia: false }]);
    expect(valorDe(await guardar([alta(id, "BARRA", 1, 1, 4, 1)])).figuras).toEqual([
      { figuraId: id, version: 1, yaExistia: true },
    ]);
    expect(await guardar([alta(id, "BARRA", 6, 6, 4, 1)])).toEqual({
      ok: false,
      error: "FIGURA_ID_EN_USO",
    });
    expect(await guardar([alta(id, "PARED", 1, 1, 4, 1)])).toEqual({
      ok: false,
      error: "FIGURA_ID_EN_USO",
    });
    expect(await m.contar("select count(*) as n from figura_de_salon where id = $1", [id])).toBe(1);
    expect(await celdasActivas(id)).toBe(4);
    expect(
      (await m.auditoria(e.empresa, "FIGURA_CREADA")).filter((a) => a["entidad_id"] === id),
    ).toHaveLength(1);
  });

  it("la consulta devuelve las figuras activas de la sucursal con su versión", async () => {
    const id = nuevoId();
    valorDe(await guardar([alta(id, "COCINA", 13, 1, 2, 2)]));
    expect(await figuras()).toContainEqual(
      expect.objectContaining({
        id,
        tipo: "COCINA",
        columna: 13,
        fila: 1,
        ancho: 2,
        alto: 2,
        version: 1,
      }),
    );
  });

  it("valida con lista de permitidos: tipo desconocido, medidas que no son enteros o fuera de rango, figura fuera de 14 × 9, columna de más de una casilla", async () => {
    expect(await guardar([alta(nuevoId(), "TOBOGAN", 1, 3)])).toEqual({
      ok: false,
      error: "TIPO_DE_FIGURA_INVALIDO",
    });
    for (const [c, f, an, al] of [
      [1.5, 3, 2, 1],
      [1, 3, 0, 1],
      [1, 3, 15, 1],
      [1, 3, 2, 10],
      [1, 3, Number.NaN, 1],
    ] as const) {
      expect(await guardar([alta(nuevoId(), "BARRA", c, f, an, al)])).toEqual({
        ok: false,
        error: "MEDIDAS_DE_FIGURA_INVALIDAS",
      });
    }
    for (const [c, f, an, al] of [
      [0, 3, 2, 1],
      [14, 3, 2, 1],
      [1, 9, 2, 2],
    ] as const) {
      expect(await guardar([alta(nuevoId(), "BARRA", c, f, an, al)])).toEqual({
        ok: false,
        error: "FIGURA_FUERA_DEL_SALON",
      });
    }
    expect(await guardar([alta(nuevoId(), "COLUMNA", 3, 3, 2, 1)])).toEqual({
      ok: false,
      error: "MEDIDAS_DE_FIGURA_INVALIDAS",
    });
    valorDe(await guardar([alta(nuevoId(), "COLUMNA", 3, 3, 1, 1)]));
    // Lo que no es un pedido (sin cambios, de más, con un id repetido o que no es uuid).
    expect(await guardar([])).toEqual({ ok: false, error: "PLANO_PEDIDO_INVALIDO" });
    expect(
      await guardar(Array.from({ length: 101 }, () => alta(nuevoId(), "PARED", 1, 1, 1, 1))),
    ).toEqual({
      ok: false,
      error: "PLANO_PEDIDO_INVALIDO",
    });
    const repetido = nuevoId();
    expect(
      await guardar([alta(repetido, "PARED", 1, 8, 1, 1), alta(repetido, "PARED", 2, 8, 1, 1)]),
    ).toEqual({
      ok: false,
      error: "PLANO_PEDIDO_INVALIDO",
    });
    expect(await guardar([alta("no-es-uuid", "PARED", 1, 8, 1, 1)])).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(await guardar([{ accion: "BORRAR", figuraId: nuevoId() }])).toEqual({
      ok: false,
      error: "PLANO_PEDIDO_INVALIDO",
    });
  });

  it("dos figuras no ocupan la misma casilla (FIGURA_SUPERPUESTA), ni dos en el mismo pedido", async () => {
    const a = nuevoId();
    valorDe(await guardar([alta(a, "PARED", 1, 5, 1, 3)]));
    expect(await guardar([alta(nuevoId(), "PUERTA", 1, 6, 2, 1)])).toEqual({
      ok: false,
      error: "FIGURA_SUPERPUESTA",
    });
    expect(
      await guardar([alta(nuevoId(), "BARRA", 5, 5, 3, 1), alta(nuevoId(), "COCINA", 6, 5, 2, 2)]),
    ).toEqual({ ok: false, error: "FIGURA_SUPERPUESTA" });
    // Nada de lo anterior quedó guardado.
    expect(
      await m.contar(
        "select count(*) as n from figura_de_salon where empresa_id = $1 and columna = 5 and fila = 5",
        [e.empresa],
      ),
    ).toBe(0);
  });

  it("una figura no pisa una mesa (FIGURA_PISA_UNA_MESA dice con cuál) y una mesa no pisa una figura", async () => {
    const e2 = await m.escenario();
    valorDe(
      await m.salon.crearMesa(e2.gerente, {
        mesaId: nuevoId(),
        sucursalId: e2.sucursal,
        numero: 5,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1,
        fila: 1,
      }),
    );
    expect(
      await m.salon.guardarElPlano(e2.gerente, {
        sucursalId: e2.sucursal,
        cambios: [alta(nuevoId(), "BARRA", 2, 2, 3, 1)],
      }),
    ).toEqual({ ok: false, error: { error: "FIGURA_PISA_UNA_MESA", numeros: [5] } });
    valorDe(
      await m.salon.guardarElPlano(e2.gerente, {
        sucursalId: e2.sucursal,
        cambios: [alta(nuevoId(), "BARRA", 8, 8, 3, 1)],
      }),
    );
    // La red de seguridad de la base: una mesa que pide una casilla de una figura (caso de uso salteado: SQL directo, como una carrera que pasó la validación).
    const pisada = await m.dueno.query(
      `select 1 from figura_celda where empresa_id = $1 and columna = 8 and fila = 8 and activa`,
      [e2.empresa],
    );
    expect(pisada.rowCount).toBe(1);
    expect(
      await m.salon.crearMesa(e2.gerente, {
        mesaId: nuevoId(),
        sucursalId: e2.sucursal,
        numero: 6,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 7,
        fila: 7,
      }),
    ).toEqual({ ok: false, error: "MESA_PISA_UNA_FIGURA_AL_GUARDAR" });
  });

  it("cambiar de lugar o de tamaño controla la versión, libera las casillas viejas (nunca se borran) y no escribe si ya está igual", async () => {
    const id = nuevoId();
    valorDe(await guardar([alta(id, "PARED", 10, 5, 1, 3)]));
    const r = valorDe(
      await guardar([
        {
          accion: "CAMBIAR",
          figuraId: id,
          versionEsperada: 1,
          columna: 10,
          fila: 6,
          ancho: 2,
          alto: 2,
        },
      ]),
    );
    expect(r.figuras).toEqual([{ figuraId: id, version: 2, yaExistia: false }]);
    expect(await celdasActivas(id)).toBe(4);
    expect(
      await m.contar("select count(*) as n from figura_celda where figura_id = $1 and not activa", [
        id,
      ]),
    ).toBe(1);
    // Otra pestaña con la versión vieja y otro contenido.
    expect(
      await guardar([
        {
          accion: "CAMBIAR",
          figuraId: id,
          versionEsperada: 1,
          columna: 10,
          fila: 7,
          ancho: 2,
          alto: 2,
        },
      ]),
    ).toEqual({ ok: false, error: "VERSION_DESACTUALIZADA" });
    // Repetir lo ya hecho, aun con la versión vieja, no escribe ni audita.
    const antes = (await m.auditoria(e.empresa, "FIGURA_EDITADA")).length;
    expect(
      valorDe(
        await guardar([
          {
            accion: "CAMBIAR",
            figuraId: id,
            versionEsperada: 1,
            columna: 10,
            fila: 6,
            ancho: 2,
            alto: 2,
          },
        ]),
      ).figuras,
    ).toEqual([{ figuraId: id, version: 2, yaExistia: true }]);
    expect((await m.auditoria(e.empresa, "FIGURA_EDITADA")).length).toBe(antes);
    expect(antes).toBeGreaterThan(0);
    // Cambiar el tipo no existe: no hay forma de pedirlo (el tipo no viaja en CAMBIAR).
    expect(
      await guardar([
        {
          accion: "CAMBIAR",
          figuraId: nuevoId(),
          versionEsperada: 1,
          columna: 1,
          fila: 1,
          ancho: 1,
          alto: 1,
        },
      ]),
    ).toEqual({ ok: false, error: "FIGURA_NO_ENCONTRADA" });
  });

  it("dos figuras pueden intercambiar su lugar en un mismo guardado", async () => {
    const e3 = await m.escenario();
    const a = nuevoId();
    const b = nuevoId();
    const pedido = (cambios: readonly object[]) =>
      m.salon.guardarElPlano(e3.gerente, { sucursalId: e3.sucursal, cambios: cambios as never });
    valorDe(await pedido([alta(a, "BARRA", 1, 1, 2, 1), alta(b, "PARED", 3, 1, 2, 1)]));
    valorDe(
      await pedido([
        {
          accion: "CAMBIAR",
          figuraId: a,
          versionEsperada: 1,
          columna: 3,
          fila: 1,
          ancho: 2,
          alto: 1,
        },
        {
          accion: "CAMBIAR",
          figuraId: b,
          versionEsperada: 1,
          columna: 1,
          fila: 1,
          ancho: 2,
          alto: 1,
        },
      ]),
    );
    const filas = await m.dueno.query(
      `select id, columna from figura_de_salon where empresa_id = $1 order by columna`,
      [e3.empresa],
    );
    expect(filas.rows.map((f: { id: string }) => f.id)).toEqual([b, a]);
  });

  it("I3: quitar una figura la desactiva (no se borra), libera sus casillas y repetirlo es ok sin auditar de nuevo", async () => {
    const id = nuevoId();
    valorDe(await guardar([alta(id, "FUERA_DEL_SALON", 7, 8, 3, 2)]));
    expect(
      valorDe(await guardar([{ accion: "QUITAR", figuraId: id, versionEsperada: 1 }])).figuras,
    ).toEqual([{ figuraId: id, version: 2, yaExistia: false }]);
    expect(await celdasActivas(id)).toBe(0);
    expect(
      await m.contar("select count(*) as n from figura_de_salon where id = $1 and not activa", [
        id,
      ]),
    ).toBe(1);
    const antes = (await m.auditoria(e.empresa, "FIGURA_QUITADA")).length;
    expect(
      valorDe(await guardar([{ accion: "QUITAR", figuraId: id, versionEsperada: 1 }])).figuras,
    ).toEqual([{ figuraId: id, version: 2, yaExistia: true }]);
    expect((await m.auditoria(e.empresa, "FIGURA_QUITADA")).length).toBe(antes);
    expect((await figuras()).some((f: { id: string }) => f.id === id)).toBe(false);
    // Una figura quitada no se mueve, y su lugar quedó libre.
    expect(
      await guardar([
        {
          accion: "CAMBIAR",
          figuraId: id,
          versionEsperada: 2,
          columna: 1,
          fila: 9,
          ancho: 1,
          alto: 1,
        },
      ]),
    ).toEqual({ ok: false, error: "FIGURA_INACTIVA" });
    valorDe(await guardar([alta(nuevoId(), "BARRA", 7, 8, 3, 2)]));
  });

  it("TODO O NADA: si un cambio del pedido no entra, no se guarda ninguno", async () => {
    const buena = nuevoId();
    const mala = nuevoId();
    const resultado = await guardar([
      alta(buena, "PARED", 14, 1, 1, 2),
      alta(mala, "PARED", 14, 2, 1, 2),
    ]);
    expect(resultado).toEqual({ ok: false, error: "FIGURA_SUPERPUESTA" });
    expect(
      await m.contar("select count(*) as n from figura_de_salon where id in ($1, $2)", [
        buena,
        mala,
      ]),
    ).toBe(0);
    const viva = nuevoId();
    valorDe(await guardar([alta(viva, "PARED", 14, 6, 1, 2)]));
    expect(
      await guardar([
        alta(nuevoId(), "PARED", 14, 4, 1, 1),
        { accion: "QUITAR", figuraId: viva, versionEsperada: 7 },
      ]),
    ).toEqual({ ok: false, error: "VERSION_DESACTUALIZADA" });
    expect(await celdasActivas(viva)).toBe(2);
    expect(
      await m.contar(
        "select count(*) as n from figura_de_salon where empresa_id = $1 and columna = 14 and fila = 4",
        [e.empresa],
      ),
    ).toBe(0);
  });

  it("P14: dos guardados a la vez que piden las mismas casillas: queda una sola figura", async () => {
    const e4 = await m.escenario();
    const [x, y] = await Promise.all([
      m.salon.guardarElPlano(e4.gerente, {
        sucursalId: e4.sucursal,
        cambios: [alta(nuevoId(), "BARRA", 5, 5, 3, 2)],
      }),
      m.salon.guardarElPlano(e4.administrador, {
        sucursalId: e4.sucursal,
        cambios: [alta(nuevoId(), "COCINA", 6, 5, 3, 2)],
      }),
    ]);
    expect([x.ok, y.ok].filter(Boolean)).toHaveLength(1);
    expect(
      await m.contar(
        "select count(*) as n from figura_celda where empresa_id = $1 and activa and columna in (5,6,7,8) and fila in (5,6)",
        [e4.empresa],
      ),
    ).toBe(6);
  });

  it("P15: una figura y una mesa piden la misma casilla a la vez, en los dos órdenes: pasa una sola y la otra recibe el error de negocio", async () => {
    for (const mesaPrimero of [true, false]) {
      const e5 = await m.escenario();
      const pedirFigura = () =>
        m.salon.guardarElPlano(e5.gerente, {
          sucursalId: e5.sucursal,
          cambios: [alta(nuevoId(), "BARRA", 4, 4, 2, 2)],
        });
      const pedirMesa = () =>
        m.salon.crearMesa(e5.administrador, {
          mesaId: nuevoId(),
          sucursalId: e5.sucursal,
          numero: 70,
          forma: "CUADRADA",
          tamano: "CHICA",
          sillas: 4,
          columna: 4,
          fila: 4,
        });
      const [f, ms] = mesaPrimero
        ? (([mesa, figura]) => [figura, mesa] as const)(
            await Promise.all([pedirMesa(), pedirFigura()]),
          )
        : await Promise.all([pedirFigura(), pedirMesa()]);
      expect([f.ok, ms.ok].filter(Boolean)).toHaveLength(1);
      // La que pierde recibe un error de negocio, no uno de la base: el ejecutor repite el trabajo (40001) y la segunda vuelta ve a la primera.
      const perdedora = f.ok ? ms : f;
      expect(perdedora).toMatchObject({ ok: false });
      expect(JSON.stringify(perdedora)).toMatch(/FIGURA_PISA_UNA_MESA|MESA_SUPERPUESTA|PISA_UNA/);
      const figuras4 = await m.contar(
        "select count(*) as n from figura_celda where empresa_id = $1 and activa and columna = 4 and fila = 4",
        [e5.empresa],
      );
      const mesas4 = await m.contar(
        "select count(*) as n from mesa_celda where empresa_id = $1 and activa and columna = 4 and fila = 4",
        [e5.empresa],
      );
      expect(figuras4 + mesas4).toBe(1);
    }
  });

  it("mover una figura A → B → A reactiva las casillas que ya usó (la fila existente) y no inserta otra: nunca hay más casillas guardadas que las de los dos lugares", async () => {
    const e6 = await m.escenario();
    const id = nuevoId();
    const pedir = (cambios: readonly object[]) =>
      m.salon.guardarElPlano(e6.gerente, { sucursalId: e6.sucursal, cambios: cambios as never });
    const mover = (version: number, columna: number) => ({
      accion: "CAMBIAR",
      figuraId: id,
      versionEsperada: version,
      columna,
      fila: 3,
      ancho: 2,
      alto: 1,
    });
    valorDe(await pedir([alta(id, "BARRA", 1, 3, 2, 1)]));
    valorDe(await pedir([mover(1, 6)]));
    valorDe(await pedir([mover(2, 1)]));
    valorDe(await pedir([mover(3, 6)]));
    expect(
      await m.contar("select count(*) as n from figura_celda where figura_id = $1", [id]),
    ).toBe(4);
    expect(
      await m.contar("select count(*) as n from figura_celda where figura_id = $1 and activa", [
        id,
      ]),
    ).toBe(2);
    expect(
      await m.contar(
        "select count(*) as n from figura_celda where figura_id = $1 and activa and columna in (6, 7)",
        [id],
      ),
    ).toBe(2);
  });

  it("P13: otra empresa, sucursal fuera de alcance y permisos: el operador mira pero no arma; denegado por defecto", async () => {
    const otra = await m.escenario();
    const id = nuevoId();
    valorDe(await guardar([alta(id, "PARED", 14, 8, 1, 2)]));
    // Una figura de otra empresa es inexistente: ni se cambia ni se quita ni se reusa su id.
    for (const cambio of [
      { accion: "QUITAR", figuraId: id, versionEsperada: 1 },
      {
        accion: "CAMBIAR",
        figuraId: id,
        versionEsperada: 1,
        columna: 1,
        fila: 1,
        ancho: 1,
        alto: 2,
      },
    ]) {
      expect(
        await m.salon.guardarElPlano(otra.gerente, {
          sucursalId: otra.sucursal,
          cambios: [cambio] as never,
        }),
      ).toEqual({ ok: false, error: "FIGURA_NO_ENCONTRADA" });
    }
    // El id de una figura de otra empresa no se reusa: no se escribe nada, no se toca la de la otra y NO se revela que existe (el mismo error de un pedido inválido, sin «en uso»).
    expect(
      await m.salon.guardarElPlano(otra.gerente, {
        sucursalId: otra.sucursal,
        cambios: [alta(id, "PARED", 14, 8, 1, 2)],
      }),
    ).toEqual({ ok: false, error: "PLANO_PEDIDO_INVALIDO" });
    expect(await m.contar("select count(*) as n from figura_de_salon where id = $1", [id])).toBe(1);
    expect(
      await m.contar(
        "select count(*) as n from figura_de_salon where id = $1 and empresa_id = $2",
        [id, e.empresa],
      ),
    ).toBe(1);
    // La consulta de otra empresa no ve las figuras de ésta.
    expect((await figuras(otra)).some((f: { id: string }) => f.id === id)).toBe(false);
    // El operador mira (mesas.ver) pero no guarda (mesas.editar).
    expect(await guardar([alta(nuevoId(), "PARED", 13, 8, 1, 1)], e.operador)).toMatchObject({
      ok: false,
      error: "SIN_PERMISO",
    });
    valorDe(await m.consultasDeSalon.figurasDelPlano(e.operador, { sucursalId: e.sucursal }));
    // Una sucursal que no es de la empresa.
    expect(
      await guardar([alta(nuevoId(), "PARED", 13, 8, 1, 1)], e.gerente, otra.sucursal),
    ).toMatchObject({
      ok: false,
    });
  });

  describe("mesas dentro del guardado del plano (PR 3)", () => {
    const numeroDe = new Map<string, number>();
    const mesa = (e2: EscenarioDeVentas, numero: number, columna: number, fila: number) => {
      const id = nuevoId();
      numeroDe.set(id, numero);
      return m.salon
        .crearMesa(e2.gerente, {
          mesaId: id,
          sucursalId: e2.sucursal,
          numero,
          forma: "CUADRADA",
          tamano: "CHICA",
          sillas: 4,
          columna,
          fila,
        })
        .then((r) => {
          valorDe(r);
          return id;
        });
    };
    const pedir = (e2: EscenarioDeVentas, cambios: readonly object[], contexto = e2.gerente) =>
      m.salon.guardarElPlano(contexto, { sucursalId: e2.sucursal, cambios: cambios as never });
    const mover = (mesaId: string, versionEsperada: number, columna: number, fila: number) =>
      ({
        accion: "CAMBIAR_MESA",
        mesaId,
        versionEsperada,
        numero: numeroDe.get(mesaId) ?? 1,
        columna,
        fila,
      }) as const;

    it("mover una mesa libre y crear una figura en su lugar anterior, en el mismo guardado: se guarda todo, con auditoría", async () => {
      const e2 = await m.escenario();
      const id = await mesa(e2, 1, 1, 1);
      const figura = nuevoId();
      const r = valorDe(await pedir(e2, [mover(id, 1, 6, 6), alta(figura, "BARRA", 1, 1, 2, 2)]));
      expect(r.mesas).toEqual([{ mesaId: id, version: 2, yaExistia: false }]);
      expect(
        await m.contar(
          "select count(*) as n from mesa_celda where mesa_id = $1 and activa and columna in (6,7) and fila in (6,7)",
          [id],
        ),
      ).toBe(4);
      expect(
        await m.contar("select count(*) as n from mesa_celda where mesa_id = $1 and activa", [id]),
      ).toBe(4);
      expect(
        (await m.auditoria(e2.empresa, "MESA_EDITADA")).filter((a) => a["entidad_id"] === id),
      ).toHaveLength(1);
      // Repetir el mismo guardado no duplica nada.
      const otra = valorDe(
        await pedir(e2, [mover(id, 1, 6, 6), alta(figura, "BARRA", 1, 1, 2, 2)]),
      );
      expect(otra.mesas).toEqual([{ mesaId: id, version: 2, yaExistia: true }]);
      expect(otra.figuras).toEqual([{ figuraId: figura, version: 1, yaExistia: true }]);
    });

    it("NO se mueve ni se quita una mesa con cuenta abierta (MESA_CON_CUENTA) y no se guarda nada del pedido", async () => {
      const e2 = await m.escenario();
      const id = await mesa(e2, 2, 1, 1);
      valorDe(
        await m.casos.abrirCuenta(e2.gerente, {
          cuentaId: nuevoId(),
          sucursalId: e2.sucursal,
          ancla: { tipo: "salon.mesa", id },
        }),
      );
      const figura = nuevoId();
      expect(await pedir(e2, [alta(figura, "BARRA", 8, 8, 2, 1), mover(id, 1, 6, 6)])).toEqual({
        ok: false,
        error: "MESA_CON_CUENTA",
      });
      expect(await pedir(e2, [{ accion: "QUITAR_MESA", mesaId: id, versionEsperada: 1 }])).toEqual({
        ok: false,
        error: "MESA_CON_CUENTA",
      });
      expect(
        await m.contar("select count(*) as n from figura_de_salon where id = $1", [figura]),
      ).toBe(0);
      expect(
        await m.contar(
          "select count(*) as n from mesa where id = $1 and columna = 1 and fila = 1 and activa",
          [id],
        ),
      ).toBe(1);
    });

    it("quitar una mesa libre la desactiva y libera su lugar; una mesa ya quitada no se vuelve a quitar ni audita", async () => {
      const e2 = await m.escenario();
      const id = await mesa(e2, 3, 4, 4);
      const quitar = { accion: "QUITAR_MESA", mesaId: id, versionEsperada: 1 };
      expect(valorDe(await pedir(e2, [quitar])).mesas).toEqual([
        { mesaId: id, version: 2, yaExistia: false },
      ]);
      expect(
        await m.contar("select count(*) as n from mesa_celda where mesa_id = $1 and activa", [id]),
      ).toBe(0);
      const antes = (await m.auditoria(e2.empresa, "MESA_DESACTIVADA")).length;
      expect(valorDe(await pedir(e2, [quitar])).mesas).toEqual([
        { mesaId: id, version: 2, yaExistia: true },
      ]);
      expect((await m.auditoria(e2.empresa, "MESA_DESACTIVADA")).length).toBe(antes);
      valorDe(await pedir(e2, [alta(nuevoId(), "BARRA", 4, 4, 2, 1)]));
    });

    it("una mesa no se mueve sobre una figura ni sobre otra mesa, ni fuera del salón; con la versión vieja, VERSION_DESACTUALIZADA; el operador no guarda", async () => {
      const e2 = await m.escenario();
      const a = await mesa(e2, 4, 1, 1);
      await mesa(e2, 5, 5, 5);
      valorDe(await pedir(e2, [alta(nuevoId(), "PARED", 9, 1, 1, 3)]));
      expect(await pedir(e2, [mover(a, 1, 8, 1)])).toEqual({
        ok: false,
        error: "MESA_PISA_UNA_FIGURA",
      });
      expect(await pedir(e2, [mover(a, 1, 6, 6)])).toEqual({
        ok: false,
        error: { error: "MESA_SUPERPUESTA", numeros: [5] },
      });
      expect(await pedir(e2, [mover(a, 1, 14, 9)])).toEqual({
        ok: false,
        error: "MESA_FUERA_DEL_SALON",
      });
      valorDe(await pedir(e2, [mover(a, 1, 11, 6)]));
      expect(await pedir(e2, [mover(a, 1, 11, 7)])).toEqual({
        ok: false,
        error: "VERSION_DESACTUALIZADA",
      });
      expect(await pedir(e2, [mover(a, 2, 11, 7)], e2.operador)).toMatchObject({
        ok: false,
        error: "SIN_PERMISO",
      });
      // Una mesa de otra sucursal o empresa es inexistente.
      const otra = await m.escenario();
      expect(await pedir(otra, [mover(a, 2, 11, 7)])).toEqual({
        ok: false,
        error: "MESA_NO_ENCONTRADA",
      });
    });

    it("crear mesas desde el plano: idempotente por id, con 4 sillas, número único también entre las desactivadas y con la forma y el tamaño de la lista", async () => {
      const e2 = await m.escenario();
      const id = nuevoId();
      const crear = (
        mesaId: string,
        numero: number,
        columna: number,
        fila: number,
        forma = "REDONDA",
        tamano = "CHICA",
      ) => ({ accion: "CREAR_MESA", mesaId, numero, forma, tamano, columna, fila }) as const;
      expect(valorDe(await pedir(e2, [crear(id, 11, 3, 3)])).mesas).toEqual([
        { mesaId: id, version: 1, yaExistia: false },
      ]);
      expect(await m.contar("select sillas as n from mesa where id = $1", [id])).toBe(4);
      expect(
        await m.contar("select count(*) as n from mesa_celda where mesa_id = $1 and activa", [id]),
      ).toBe(4);
      // Repetir el mismo guardado: una sola mesa y una sola auditoría.
      expect(valorDe(await pedir(e2, [crear(id, 11, 3, 3)])).mesas).toEqual([
        { mesaId: id, version: 1, yaExistia: true },
      ]);
      expect(await m.contar("select count(*) as n from mesa where id = $1", [id])).toBe(1);
      expect(
        (await m.auditoria(e2.empresa, "MESA_CREADA")).filter((a) => a["entidad_id"] === id),
      ).toHaveLength(1);
      // Mismo id con otros datos, número repetido, forma desconocida, fuera del salón o sobre otra mesa.
      expect(await pedir(e2, [crear(id, 11, 8, 8)])).toEqual({
        ok: false,
        error: "MESA_ID_EN_USO",
      });
      expect(await pedir(e2, [crear(nuevoId(), 11, 8, 8)])).toEqual({
        ok: false,
        error: "NUMERO_DE_MESA_EN_USO",
      });
      expect(await pedir(e2, [crear(nuevoId(), 12, 8, 8, "OVAL")])).toEqual({
        ok: false,
        error: "FORMA_INVALIDA",
      });
      expect(await pedir(e2, [crear(nuevoId(), 12, 14, 9)])).toEqual({
        ok: false,
        error: "MESA_FUERA_DEL_SALON",
      });
      expect(await pedir(e2, [crear(nuevoId(), 100, 8, 8)])).toEqual({
        ok: false,
        error: "NUMERO_DE_MESA_INVALIDO",
      });
      expect(await pedir(e2, [crear(nuevoId(), 12, 4, 4)])).toEqual({
        ok: false,
        error: { error: "MESA_SUPERPUESTA", numeros: [11] },
      });
      // El número de una mesa quitada sigue reservado.
      valorDe(await pedir(e2, [{ accion: "QUITAR_MESA", mesaId: id, versionEsperada: 1 }]));
      expect(await pedir(e2, [crear(nuevoId(), 11, 8, 8)])).toEqual({
        ok: false,
        error: "NUMERO_DE_MESA_EN_USO",
      });
      // Todo o nada: una mesa buena y otra repetida no dejan ninguna.
      const buena = nuevoId();
      expect(await pedir(e2, [crear(buena, 13, 8, 8), crear(nuevoId(), 11, 11, 8)])).toEqual({
        ok: false,
        error: "NUMERO_DE_MESA_EN_USO",
      });
      expect(await m.contar("select count(*) as n from mesa where id = $1", [buena])).toBe(0);
    });

    it("cambiar el número de una mesa libre; dos mesas con el mismo número no se guardan; con cuenta abierta se rechaza", async () => {
      const e2 = await m.escenario();
      const a = await mesa(e2, 20, 1, 1);
      await mesa(e2, 21, 5, 1);
      const renumerar = (
        id: string,
        version: number,
        numero: number,
        columna: number,
        fila: number,
      ) =>
        ({
          accion: "CAMBIAR_MESA",
          mesaId: id,
          versionEsperada: version,
          numero,
          columna,
          fila,
        }) as const;
      expect(await pedir(e2, [renumerar(a, 1, 21, 1, 1)])).toEqual({
        ok: false,
        error: "NUMERO_DE_MESA_EN_USO",
      });
      valorDe(await pedir(e2, [renumerar(a, 1, 22, 1, 1)]));
      expect(await m.contar("select numero as n from mesa where id = $1", [a])).toBe(22);
      valorDe(
        await m.casos.abrirCuenta(e2.gerente, {
          cuentaId: nuevoId(),
          sucursalId: e2.sucursal,
          ancla: { tipo: "salon.mesa", id: a },
        }),
      );
      expect(await pedir(e2, [renumerar(a, 2, 23, 1, 1)])).toEqual({
        ok: false,
        error: "MESA_CON_CUENTA",
      });
    });

    it("dos mesas intercambian su lugar en un mismo guardado", async () => {
      const e2 = await m.escenario();
      const a = await mesa(e2, 6, 1, 1);
      const b = await mesa(e2, 7, 5, 1);
      valorDe(await pedir(e2, [mover(a, 1, 5, 1), mover(b, 1, 1, 1)]));
      const filas = await m.dueno.query(
        "select id, columna from mesa where empresa_id = $1 order by columna",
        [e2.empresa],
      );
      expect(filas.rows.map((f: { id: string }) => f.id)).toEqual([b, a]);
    });
  });
});
