import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { MAXIMO_DE_CODIGOS_POR_LOTE } from "../../src/modulos/catalogo/publico";
import {
  montarCatalogo,
  nombreAlAzarDeProducto,
  nuevoId,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * La asignación masiva de códigos de producto (`asignarCodigosDeProducto`) contra una base real, con el rol de la aplicación y el contexto firmado: completa códigos vacíos de varios productos en UNA
 * transacción, nunca pisa uno cargado, no distingue mayúsculas al decidir repetidos (aunque el índice de la base sí), se repite sin escribir ni auditar, no mezcla empresas y exige `productos.editar`.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("catálogo: asignación masiva de códigos de producto", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let e: EscenarioDeCatalogo;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    e = await c.escenario();
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const nuevoProducto = async (
    contexto: EscenarioDeCatalogo = e,
    extra: Record<string, unknown> = {},
  ) =>
    valorDe(
      await c.casos.crearProducto(contexto.gerente, {
        id: nuevoId(),
        claseDeUso: "VENDIBLE",
        nombre: nombreAlAzarDeProducto(),
        unidadBaseId: "UNIDAD",
        alicuota: "21",
        ...extra,
      }),
    ).productoId;
  const fila = async (id: string) =>
    (await c.filas("select codigo, version from producto where id = $1", [id]))[0] as {
      codigo: string | null;
      version: number;
    };
  const asignar = (filas: readonly { productoId: string; codigo: string }[], ctx = e.gerente) =>
    c.casos.asignarCodigosDeProducto(ctx, { filas });
  const auditorias = (id: string) =>
    c.contar(
      "select count(*) as n from auditoria_empresa where entidad_id = $1 and accion = 'PRODUCTO_CODIGO_ASIGNADO'",
      [id],
    );
  /** Un código al azar que cumple la forma, para que ningún archivo se pise con otro en la misma base. */
  const azar = (prefijo: string) => `${prefijo}${nuevoId().slice(0, 8)}`;

  it("completa los códigos vacíos de varios productos en una transacción: guarda, sube la versión y audita cada uno", async () => {
    const [a, b] = [await nuevoProducto(), await nuevoProducto()];
    const [ca, cb] = [azar("A"), azar("B")];
    const antes = (await fila(a)).version;
    const r = valorDe(
      await asignar([
        { productoId: a, codigo: ca },
        { productoId: b, codigo: cb },
      ]),
    );
    expect(r.resultados).toEqual(["GUARDADO", "GUARDADO"]);
    expect((await fila(a)).codigo).toBe(ca);
    expect((await fila(b)).codigo).toBe(cb);
    expect((await fila(a)).version).toBeGreaterThan(antes);
    expect(await auditorias(a)).toBe(1);
    expect(await c.auditoria(e.empresa, "PRODUCTO_CODIGO_ASIGNADO")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entidad_id: a,
          actor_persona_id: e.personaDelGerente,
          antes: { codigo: null },
          despues: { codigo: ca },
        }),
      ]),
    );
  });

  // GUARDADO es también «ya tiene exactamente ese código»: repetir el lote da lo mismo, sin escribir ni auditar de nuevo.
  it("idempotente: repetir el mismo lote devuelve lo mismo sin escribir ni auditar", async () => {
    const [a, b] = [await nuevoProducto(), await nuevoProducto()];
    const lote = [
      { productoId: a, codigo: azar("I") },
      { productoId: b, codigo: azar("J") },
    ];
    const primera = valorDe(await asignar(lote));
    const versionA = (await fila(a)).version;
    const segunda = valorDe(await asignar(lote));
    expect(segunda).toEqual(primera);
    expect(primera.resultados).toEqual(["GUARDADO", "GUARDADO"]);
    expect((await fila(a)).version).toBe(versionA);
    expect(await auditorias(a)).toBe(1);
    expect(await auditorias(b)).toBe(1);
  });

  it("nunca pisa un código ya cargado: con OTRO distinto sale YA_TENIA y no se toca ni la fila ni la auditoría", async () => {
    const conCodigo = azar("K");
    const a = await nuevoProducto(e, { codigo: conCodigo });
    const antes = await fila(a);
    const r = valorDe(await asignar([{ productoId: a, codigo: azar("L") }]));
    expect(r.resultados).toEqual(["YA_TENIA"]);
    expect(await fila(a)).toEqual(antes);
    expect(await auditorias(a)).toBe(0);
    // con otra escritura de mayúsculas del suyo tampoco: es otro código.
    const otra = valorDe(await asignar([{ productoId: a, codigo: conCodigo.toLowerCase() }]));
    expect(otra.resultados).toEqual([
      conCodigo === conCodigo.toLowerCase() ? "GUARDADO" : "YA_TENIA",
    ]);
    expect(await fila(a)).toEqual(antes);
  });

  it("un código que ya usa otro producto de la empresa es REPETIDO, también con otras mayúsculas, y nada se escribe", async () => {
    const usado = azar("M");
    await nuevoProducto(e, { codigo: usado });
    const b = await nuevoProducto();
    for (const pedido of [usado, usado.toLowerCase(), usado.toUpperCase()]) {
      expect(valorDe(await asignar([{ productoId: b, codigo: pedido }])).resultados).toEqual([
        "REPETIDO",
      ]);
    }
    expect((await fila(b)).codigo).toBeNull();
  });

  it("«A1» y «a1» dentro del MISMO lote: se rechazan las dos antes de escribir; las demás filas se guardan en la misma transacción", async () => {
    const [a, b, d] = [await nuevoProducto(), await nuevoProducto(), await nuevoProducto()];
    const par = azar("N");
    const sano = azar("O");
    const r = valorDe(
      await asignar([
        { productoId: a, codigo: par.toUpperCase() },
        { productoId: b, codigo: par.toLowerCase() },
        { productoId: d, codigo: sano },
      ]),
    );
    expect(r.resultados).toEqual(["REPETIDO", "REPETIDO", "GUARDADO"]);
    expect((await fila(a)).codigo).toBeNull();
    expect((await fila(b)).codigo).toBeNull();
    expect((await fila(d)).codigo).toBe(sano);
  });

  it("formato inválido (INVALIDO) y producto que no existe o es de otra empresa (NO_ENCONTRADO): sin escrituras", async () => {
    const a = await nuevoProducto();
    const otra = await c.escenario();
    const ajeno = await nuevoProducto(otra);
    const r = valorDe(
      await asignar([
        { productoId: a, codigo: "con espacio" },
        { productoId: ajeno, codigo: azar("P") },
        { productoId: nuevoId(), codigo: azar("Q") },
      ]),
    );
    expect(r.resultados).toEqual(["INVALIDO", "NO_ENCONTRADO", "NO_ENCONTRADO"]);
    expect((await fila(a)).codigo).toBeNull();
    expect((await fila(ajeno)).codigo).toBeNull();
  });

  it("un producto desactivado no recibe código (NO_ENCONTRADO)", async () => {
    const a = await nuevoProducto();
    valorDe(await c.casos.desactivarProducto(e.gerente, { productoId: a }));
    expect(valorDe(await asignar([{ productoId: a, codigo: azar("R") }])).resultados).toEqual([
      "NO_ENCONTRADO",
    ]);
    expect((await fila(a)).codigo).toBeNull();
  });

  it("aislamiento: el código de otra empresa no cuenta como repetido y ninguna empresa toca los productos de la otra", async () => {
    const otra = await c.escenario();
    const compartido = azar("S");
    const mio = await nuevoProducto();
    const suyo = await nuevoProducto(otra);
    expect(valorDe(await asignar([{ productoId: mio, codigo: compartido }])).resultados).toEqual([
      "GUARDADO",
    ]);
    expect(
      valorDe(await asignar([{ productoId: suyo, codigo: compartido }], otra.gerente)).resultados,
    ).toEqual(["GUARDADO"]);
    // La otra empresa no puede asignar al producto de la primera.
    expect(
      valorDe(await asignar([{ productoId: mio, codigo: azar("T") }], otra.gerente)).resultados,
    ).toEqual(["NO_ENCONTRADO"]);
  });

  it("sin permiso: el operador (sin `productos.editar`) recibe SIN_PERMISO y no se escribe nada", async () => {
    const a = await nuevoProducto();
    expect(await asignar([{ productoId: a, codigo: azar("U") }], e.operador)).toEqual({
      ok: false,
      error: "SIN_PERMISO",
    });
    expect((await fila(a)).codigo).toBeNull();
  });

  it("un lote vacío, con un producto repetido o sobre el tope se rechaza entero (LOTE_DE_CODIGOS_INVALIDO) sin escribir", async () => {
    const a = await nuevoProducto();
    const vacio = await asignar([]);
    expect(vacio).toEqual({ ok: false, error: "LOTE_DE_CODIGOS_INVALIDO" });
    expect(
      await asignar([
        { productoId: a, codigo: azar("V") },
        { productoId: a, codigo: azar("W") },
      ]),
    ).toEqual({ ok: false, error: "LOTE_DE_CODIGOS_INVALIDO" });
    const demasiadas = Array.from({ length: MAXIMO_DE_CODIGOS_POR_LOTE + 1 }, (_, i) => ({
      productoId: nuevoId(),
      codigo: `Z${i}`,
    }));
    expect(await asignar(demasiadas)).toEqual({ ok: false, error: "LOTE_DE_CODIGOS_INVALIDO" });
    expect((await fila(a)).codigo).toBeNull();
  });

  it("un lote del tamaño máximo se procesa completo", async () => {
    const ids = await Promise.all(Array.from({ length: 12 }, () => nuevoProducto()));
    const prefijo = azar("X");
    const r = valorDe(
      await asignar(ids.map((id, i) => ({ productoId: id, codigo: `${prefijo}${i}` }))),
    );
    expect(r.resultados).toEqual(ids.map(() => "GUARDADO"));
  });

  it("concurrencia: dos lotes simultáneos que piden el MISMO código para dos productos distintos: entra uno solo y el otro sale REPETIDO", async () => {
    for (let ronda = 0; ronda < 6; ronda += 1) {
      const [a, b] = [await nuevoProducto(), await nuevoProducto()];
      const codigo = azar("C");
      const [ra, rb] = await Promise.all([
        asignar([{ productoId: a, codigo }]),
        asignar([{ productoId: b, codigo }]),
      ]);
      const resultados = [valorDe(ra).resultados[0], valorDe(rb).resultados[0]].sort();
      expect(resultados, `ronda ${ronda}`).toEqual(["GUARDADO", "REPETIDO"]);
      const guardados = [(await fila(a)).codigo, (await fila(b)).codigo].filter((x) => x !== null);
      expect(guardados).toEqual([codigo]);
    }
  });

  it("concurrencia con el índice sensible a mayúsculas: lotes simultáneos que piden «A1» y «a1» para dos productos: entra uno solo", async () => {
    for (let ronda = 0; ronda < 6; ronda += 1) {
      const [a, b] = [await nuevoProducto(), await nuevoProducto()];
      const par = azar("D");
      const [ra, rb] = await Promise.all([
        asignar([{ productoId: a, codigo: par.toUpperCase() }]),
        asignar([{ productoId: b, codigo: par.toLowerCase() }]),
      ]);
      expect(
        [valorDe(ra).resultados[0], valorDe(rb).resultados[0]].sort(),
        `ronda ${ronda}`,
      ).toEqual(["GUARDADO", "REPETIDO"]);
      const guardados = [(await fila(a)).codigo, (await fila(b)).codigo].filter((x) => x !== null);
      expect(guardados).toHaveLength(1);
    }
  });

  it("concurrencia: el mismo lote dos veces a la vez deja un solo cambio y una sola auditoría por producto", async () => {
    const [a, b] = [await nuevoProducto(), await nuevoProducto()];
    const lote = [
      { productoId: a, codigo: azar("E") },
      { productoId: b, codigo: azar("F") },
    ];
    const [r1, r2] = await Promise.all([asignar(lote), asignar(lote)]);
    expect(valorDe(r1).resultados).toEqual(["GUARDADO", "GUARDADO"]);
    expect(valorDe(r2).resultados).toEqual(["GUARDADO", "GUARDADO"]);
    expect(await auditorias(a)).toBe(1);
    expect(await auditorias(b)).toBe(1);
  });

  it("atomicidad: si la base rechaza una fila a mitad del lote, no queda ninguna de las anteriores ni se audita", async () => {
    const [a, b] = [await nuevoProducto(), await nuevoProducto()];
    const [bien, malo] = [azar("G"), azar("BOOM")];
    await c.filas(`create or replace function codigo_prohibido_de_prueba() returns trigger language plpgsql as
      $$ begin if new.codigo like 'BOOM%' then raise exception 'rechazo de prueba' using errcode = '23514'; end if; return new; end $$`);
    await c.filas(
      `create trigger codigo_prohibido_de_prueba before update on producto for each row execute function codigo_prohibido_de_prueba()`,
    );
    try {
      // Se escribe en el orden del lote: la buena (`a`) va ANTES de la rechazada (`b`); al fallar la segunda no puede quedar la primera.
      const r = await asignar([
        { productoId: a, codigo: bien },
        { productoId: b, codigo: malo },
      ]);
      expect(r.ok).toBe(false);
      expect((await fila(a)).codigo).toBeNull();
      expect((await fila(b)).codigo).toBeNull();
      expect(await auditorias(a)).toBe(0);
    } finally {
      await c.filas("drop trigger codigo_prohibido_de_prueba on producto");
      await c.filas("drop function codigo_prohibido_de_prueba()");
    }
  });
});
