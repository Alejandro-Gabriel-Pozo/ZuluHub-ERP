import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearTransaccionesPublicas } from "../../src/adaptadores/postgres/transacciones-publicas";
import {
  armarTxPublica,
  type TxPublicaCompleta,
} from "../../src/adaptadores/postgres/vidriera-publica";
import {
  crearRecepcionDeCorreoDeRespuesta,
  type MotivoDeDescarte,
} from "../../src/composicion/respuestas-de-pedidos";
import { crearIngestaDeRespuestaDePedido } from "../../src/modulos/compras/publico";
import { contextoDeSistema } from "../../src/modulos/fiscal/publico";
import { empresaId } from "../../src/primitivas/identificadores/marca";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";
import { acepta, check, conAppDe, denegado, filas } from "./fiscal-apoyo";
import { SesionDePrueba } from "./sesiones";

/**
 * PRUEBA HOSTIL de aislamiento entre DOS empresas en la recepción de respuestas por correo a pedidos de pago (pedido del dueño, 23/12/2026). A y B tienen cada una su pedido y su token; los correos entran por la recepción sin sesión con los roles reales
 * (`pedernal_publico` para buscar, `pedernal_app` con RLS forzada para escribir y leer). Cubre lo que `compras-recepcion-de-respuestas`, `compras-respuestas-de-pedidos` y `respuestas-de-pedidos-migracion` no: el cruce entre dos empresas de punta a punta.
 * Previene: un correo asignado o visible en la empresa equivocada, una mezcla entre destinatarios, un id de correo repetido que pisa a la otra empresa y contenido guardado de un correo descartado.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000, hookTimeout: 300_000 });

const DOMINIO = "respuestas.hotel.test";
const AHORA = new Date("2026-12-18T15:00:00.000Z");
const DESTINATARIO = "administracion@hotel.test";
const SECRETO = "contenido-que-no-se-guarda";

describe.skipIf(base === null)("compras: respuestas por correo, aislamiento entre empresas", () => {
  let c: MontajeDeCompras;
  let cerrarPuerta: () => Promise<void> = () => Promise.resolve();
  let publica: ReturnType<typeof crearTransaccionesPublicas<TxPublicaCompleta>>;
  const descartes: MotivoDeDescarte[][] = [];

  type Lado = Readonly<{ m: MundoDePagos; pedidoId: string; token: string }>;
  let a: Lado;
  let b: Lado;

  const armarLado = async (): Promise<Lado> => {
    const m = await armarMundo(c);
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: DESTINATARIO }),
    );
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const pedidoId =
      valorDe(
        await c.casos.enviarPedidoDePago(m.e.gerente, {
          clave: nuevoId().replaceAll("-", ""),
          nota: "Pagar esta semana",
          facturas: [{ comprobanteId: factura, importe: "100.00" }],
        }),
      ).pedidos[0]?.pedidoId ?? "";
    const [fila] = await c.filas<{ token_de_respuesta: string }>(
      "select token_de_respuesta from pedido_de_pago where id = $1",
      [pedidoId],
    );
    return { m, pedidoId, token: fila?.token_de_respuesta ?? "" };
  };

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    publica = crearTransaccionesPublicas<TxPublicaCompleta>({
      url: c.propia.base.publico,
      armar: (db) => armarTxPublica(db),
    });
    cerrarPuerta = () => publica.cerrar();
    a = await armarLado();
    b = await armarLado();
  });
  afterAll(async () => {
    await cerrarPuerta();
    if (base !== null) await c.cerrar();
  });

  const recibir = () =>
    crearRecepcionDeCorreoDeRespuesta({
      publica: () => publica,
      ingesta: { transacciones: c.entorno },
      dominioDeRespuestas: DOMINIO,
      ahora: () => AHORA,
      alDescartar: (...argumentos) => descartes.push(argumentos),
    });
  const direccion = (token: string) => `p-${token}@${DOMINIO}`;
  const correo = (para: string[], extra: Record<string, unknown> = {}) => ({
    emailId: `email_${nuevoId()}`,
    para,
    de: DESTINATARIO,
    asunto: "Re: pedido",
    cuerpo: "Se paga hoy",
    recibidaEn: AHORA,
    ...extra,
  });
  /** Las filas de UNA respuesta (por su id de correo), con la empresa dueña. */
  const delCorreo = (emailId: string) =>
    c.filas<{ empresa_id: string; pedido_id: string; estado: string; cuerpo: string | null }>(
      "select empresa_id, pedido_id, estado, cuerpo from respuesta_de_pedido where mensaje_externo = $1 order by empresa_id",
      [emailId],
    );
  const total = () => c.contar("select count(*)::text as n from respuesta_de_pedido");
  const deA = <T>(trabajo: Parameters<typeof conAppDe<T>>[2]) =>
    conAppDe(c.propia.base, { empresa: a.m.e.empresa, persona: a.m.e.personaDelGerente }, trabajo);
  const deB = <T>(trabajo: Parameters<typeof conAppDe<T>>[2]) =>
    conAppDe(c.propia.base, { empresa: b.m.e.empresa, persona: b.m.e.personaDelGerente }, trabajo);

  it("1) la respuesta con el token de A queda SOLO en A: B no la ve en la lista ni con SQL de su rol", async () => {
    const mio = correo([direccion(a.token)], { cuerpo: "solo para A" });
    expect(await recibir()(mio)).toEqual({
      ok: true,
      valor: { tipo: "RECIBIDA", estado: "ASIGNADA", yaExistia: false },
    });
    expect(await delCorreo(mio.emailId)).toEqual([
      {
        empresa_id: a.m.e.empresa,
        pedido_id: a.pedidoId,
        estado: "ASIGNADA",
        cuerpo: "solo para A",
      },
    ]);
    const consulta = await c.consultas.listarRespuestasDePedidos(b.m.e.gerente);
    expect(consulta.ok).toBe(true);
    const listaDeB = consulta.ok ? consulta.valor : [];
    expect(listaDeB.map((r) => r.cuerpo)).not.toContain("solo para A");
    expect(listaDeB.filter((r) => r.pedidoId === a.pedidoId)).toEqual([]);
    await deB(async (s) => {
      for (const tabla of ["respuesta_de_pedido", "pedido_de_pago"]) {
        filas(await s.intentar(`select 1 from ${tabla} where empresa_id = $1`, [a.m.e.empresa]), 0);
      }
    });
    await deA(async (s) => {
      filas(
        await s.intentar("select 1 from respuesta_de_pedido where mensaje_externo = $1", [
          mio.emailId,
        ]),
        1,
      );
    });
  });

  it("2) desde el contexto de B no se lee ni se escribe nada del pedido de A, ni conociendo su token", async () => {
    const antes = await total();
    const ingesta = crearIngestaDeRespuestaDePedido({ transacciones: c.entorno });
    const desdeB = await ingesta(contextoDeSistema(empresaId(b.m.e.empresa), AHORA), {
      pedidoId: a.pedidoId,
      emailId: `email_${nuevoId()}`,
      de: DESTINATARIO,
      asunto: "Re",
      cuerpo: SECRETO,
      recibidaEn: AHORA,
    });
    expect(desdeB).toEqual({ ok: false, error: "PEDIDO_NO_ENCONTRADO" });
    const alta = `insert into respuesta_de_pedido (empresa_id, pedido_id, mensaje_externo, remitente, estado, recibida_en)
                  values ($1, $2, $3, $4, 'ASIGNADA', now())`;
    await deB(async (s) => {
      filas(
        await s.intentar("select 1 from pedido_de_pago where token_de_respuesta = $1", [a.token]),
        0,
      );
      // En nombre de A: el disparador, que lee con la RLS de B, no encuentra el pedido; la base lo rechaza igual.
      const enNombreDeA = await s.intentar(alta, [
        a.m.e.empresa,
        a.pedidoId,
        `m_${nuevoId()}`,
        DESTINATARIO,
      ]);
      expect(enNombreDeA.ok).toBe(false);
    });
    await deB(async (s) => {
      // En nombre propio pero sobre el pedido de A: tampoco.
      const sobreElDeA = await s.intentar(alta, [
        b.m.e.empresa,
        a.pedidoId,
        `m_${nuevoId()}`,
        DESTINATARIO,
      ]);
      expect(sobreElDeA.ok).toBe(false);
    });
    expect(await total()).toBe(antes);
  });

  it.each([
    ["31 caracteres", (t: string) => [`p-${t.slice(1)}@${DOMINIO}`]],
    ["33 caracteres", (t: string) => [`p-${t}0@${DOMINIO}`]],
    ["espacio en el medio", (t: string) => [`p-${t.slice(0, 16)} ${t.slice(16)}@${DOMINIO}`]],
    ["sin el prefijo", (t: string) => [`${t}@${DOMINIO}`]],
    ["con sufijo +x", (t: string) => [`p-${t}+x@${DOMINIO}`]],
    ["otro dominio", (t: string) => [`p-${t}@otro.test`]],
    ["dominio que lo contiene", (t: string) => [`p-${t}@${DOMINIO}.atacante.test`]],
    ["subdominio", (t: string) => [`p-${t}@x.${DOMINIO}`]],
    ["dos arrobas", (t: string) => [`p-${t}@${DOMINIO}@${DOMINIO}`]],
  ])(
    "3) dirección que no es de respuesta (%s): se descarta y no se guarda",
    async (_caso, para) => {
      const antes = await total();
      descartes.length = 0;
      expect(await recibir()(correo(para(a.token), { cuerpo: SECRETO }))).toEqual({
        ok: true,
        valor: { tipo: "DESCARTADA", motivo: "SIN_DIRECCION_DE_RESPUESTA" },
      });
      expect(await total()).toBe(antes);
    },
  );

  it("3) con mayúsculas y espacios alrededor es la MISMA dirección (el correo no distingue): va a A y no a B", async () => {
    const mio = correo([`  P-${a.token.toUpperCase()}@${DOMINIO.toUpperCase()}  `]);
    expect((await recibir()(mio)).ok).toBe(true);
    expect((await delCorreo(mio.emailId)).map((f) => f.empresa_id)).toEqual([a.m.e.empresa]);
  });

  it("3) con varios destinatarios vale el PRIMERO con forma correcta, sin mezclar empresas", async () => {
    const casos: [string[], string | null][] = [
      [[direccion(b.token), direccion(a.token)], b.m.e.empresa],
      [[direccion(a.token), direccion(b.token)], a.m.e.empresa],
      [["ajeno@otro.test", `p-${a.token}@otro.test`, direccion(b.token)], b.m.e.empresa],
      // El primero con forma correcta pero sin pedido: se descarta, no se prueba con el siguiente.
      [[direccion("0".repeat(32)), direccion(a.token)], null],
    ];
    for (const [para, empresa] of casos) {
      const mio = correo(para);
      expect((await recibir()(mio)).ok).toBe(true);
      expect((await delCorreo(mio.emailId)).map((f) => f.empresa_id)).toEqual(
        empresa === null ? [] : [empresa],
      );
    }
  });

  it("5) el mismo id de correo en A y en B, entregado dos veces a cada una a la vez: una fila por empresa, sin error y sin pisarse", async () => {
    const emailId = `email_${nuevoId()}`;
    const paraA = correo([direccion(a.token)], { emailId, cuerpo: "de A" });
    const paraB = correo([direccion(b.token)], { emailId, cuerpo: "de B" });
    const rs = await Promise.all([
      recibir()(paraA),
      recibir()(paraB),
      recibir()(paraA),
      recibir()(paraB),
    ]);
    expect(rs.every((r) => r.ok && r.valor.tipo === "RECIBIDA")).toBe(true);
    expect(
      rs.filter((r) => r.ok && r.valor.tipo === "RECIBIDA" && !r.valor.yaExistia),
    ).toHaveLength(2);
    const guardadas = await delCorreo(emailId);
    expect(guardadas.map((f) => [f.empresa_id, f.cuerpo]).sort()).toEqual(
      [
        [a.m.e.empresa, "de A"],
        [b.m.e.empresa, "de B"],
      ].sort(),
    );
  });

  it("6) un remitente ajeno queda SIN_ASIGNAR, y la base rechaza un INSERT directo que diga ASIGNADA", async () => {
    const mio = correo([direccion(a.token)], { de: "intruso@otro.test" });
    expect(await recibir()(mio)).toEqual({
      ok: true,
      valor: { tipo: "RECIBIDA", estado: "SIN_ASIGNAR", yaExistia: false },
    });
    await deA(async (s) => {
      check(
        await s.intentar(
          `insert into respuesta_de_pedido (empresa_id, pedido_id, mensaje_externo, remitente, estado, recibida_en)
           values ($1, $2, $3, 'intruso@otro.test', 'ASIGNADA', now())`,
          [a.m.e.empresa, a.pedidoId, `m_${nuevoId()}`],
        ),
        "respuesta_estado_regla",
      );
      // La aplicación tampoco puede corregirlo después: no tiene UPDATE.
      denegado(await s.intentar("update respuesta_de_pedido set estado = 'ASIGNADA'"));
    });
  });

  it("7) el rol público: sin token nada, con el de A no ve el pedido de B, y no lee otras tablas ni escribe", async () => {
    const s = await SesionDePrueba.abrir(c.propia.base, "pedernal_publico", null);
    try {
      filas(await s.intentar("select id from pedido_de_pago"), 0);
      acepta(await s.intentar("select set_config('app.token_de_pedido', $1, true)", [a.token]));
      filas(await s.intentar("select id from pedido_de_pago"), 1);
      filas(await s.intentar("select id from pedido_de_pago where id = $1", [b.pedidoId]), 0);
      filas(
        await s.intentar("select id from pedido_de_pago where empresa_id = $1", [b.m.e.empresa]),
        0,
      );
      // De `empresa`, la puerta pública de la carta deja leer columnas; con el token de un pedido no abre ninguna fila.
      filas(await s.intentar("select 1 from empresa"), 0);
      for (const sentencia of [
        "select destinatario from pedido_de_pago",
        "select total from pedido_de_pago",
        "select 1 from respuesta_de_pedido",
        "select 1 from cierre_de_pedido",
        "update pedido_de_pago set anula_a = id",
        "delete from pedido_de_pago",
        "insert into pedido_de_pago (id) values (uuidv7())",
      ]) {
        const r = await s.intentar(sentencia);
        expect([sentencia, r.ok]).toEqual([sentencia, false]);
      }
    } finally {
      await s.cerrar();
    }
  });

  it("4 y 8) a un pedido anulado el espejo no le suma destino, a uno cerrado se guarda en SU empresa, y del descarte no queda ni el contenido ni el destinatario", async () => {
    const lado = await armarLado();
    valorDe(await c.casos.cerrarPedidoDePago(lado.m.e.gerente, { pedidoId: lado.pedidoId }));
    const anulado = await armarLado();
    valorDe(
      await c.casos.anularPedidoDePago(anulado.m.e.gerente, {
        pedidoId: anulado.pedidoId,
        motivo: "Se pidió por error",
      }),
    );
    expect(
      await c.contar(
        "select count(*)::text as n from pedido_de_pago where empresa_id = $1 and anula_a is not null and token_de_respuesta is not null",
        [anulado.m.e.empresa],
      ),
    ).toBe(0);
    const privado = { cuerpo: SECRETO, asunto: SECRETO };
    const antesDelCerrado = await total();
    await recibir()(correo([direccion(lado.token)], { cuerpo: "Para el cerrado" }));
    expect(await total()).toBe(antesDelCerrado + 1);
    const antes = await total();
    descartes.length = 0;
    await recibir()(correo([direccion("f".repeat(32))], privado));
    await recibir()(correo(["alguien@hotel.test"], privado));
    // Un solo dato por descarte: el motivo.
    expect(descartes).toEqual([["TOKEN_DESCONOCIDO"], ["SIN_DIRECCION_DE_RESPUESTA"]]);
    expect(await total()).toBe(antes);
    expect(
      await c.contar(
        "select count(*)::text as n from auditoria_empresa where coalesce(antes::text, '') || coalesce(despues::text, '') like $1",
        [`%${SECRETO}%`],
      ),
    ).toBe(0);
  });
});
