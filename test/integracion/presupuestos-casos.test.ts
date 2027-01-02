import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearCasosDeUsoDePresupuestos,
  crearConsultasDePresupuestos,
  type EntradaDeContenido,
} from "../../src/modulos/presupuestos/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { ahoraDeLaCorrida, diaDeNegocio } from "./reloj-de-la-corrida";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { crearCliente } from "./presupuestos-apoyo";
import { ABIERTO, CERRADO, crearEntorno } from "./presupuestos-casos-apoyo";
import {
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
} from "./reservas-apoyo";

/**
 * Los casos de uso de Presupuestos (P2) con una base real y los roles reales: el guard primero (con el módulo cerrado no pasa nada; abierto en la prueba, el operador no entra), la idempotencia
 * de cada caso, la concurrencia con dos pedidos a la vez, la atomicidad (si la auditoría falla no queda nada, ni se consume el número) y el aislamiento entre empresas y entre sucursales.
 * Previene: un doble clic que carga dos presupuestos o saltea un número, dos personas que editan el mismo y una pisa a la otra, y un presupuesto visto o cambiado desde otra empresa o sucursal.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const id = (): string => randomUUID();
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);

describe.skipIf(base === null)("presupuestos: casos de uso y consultas", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntorno>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof crearCasosDeUsoDePresupuestos>;
  let consultas: ReturnType<typeof crearConsultasDePresupuestos>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let cliente: string;
  let clienteDeOtra: string;
  const fallos = { auditoria: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntorno(propia.base, (tx) => ({
      ...tx,
      auditoria: {
        registrar: (e) => {
          if (fallos.auditoria) return Promise.reject(new Error("falla de la auditoría"));
          return tx.auditoria.registrar(e);
        },
      },
    }));
    casos = crearCasosDeUsoDePresupuestos({ transacciones: entorno, reglas: ABIERTO });
    consultas = crearConsultasDePresupuestos({ transacciones: entorno, reglas: ABIERTO });
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    otra = await crearMundoDeReservas(entornoBase, dueno, { plan: ["presupuestos"] });
    cliente = await crearCliente(dueno, m);
    clienteDeOtra = await crearCliente(dueno, otra);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const auditorias = (accion: string, entidadId: string) =>
    contar(
      "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2 and entidad_id = $3",
      [m.empresa, accion, entidadId],
    );
  const cuantos = () =>
    contar("select count(*) as n from presupuesto where empresa_id = $1", [m.empresa]);
  const ultimoNumero = () =>
    contar(
      "select coalesce(max(ultimo), 0) as n from contador_de_presupuesto where empresa_id = $1",
      [m.empresa],
    );

  const contenido = (cambios: Partial<EntradaDeContenido> = {}): EntradaDeContenido => ({
    parteId: cliente,
    modoDePrecio: "IVA_INCLUIDO",
    validezHasta: diaDeNegocio(30),
    titulo: "Presupuesto de prueba",
    subtitulo: null,
    destinatario: null,
    servicioDesde: null,
    servicioHasta: null,
    secciones: [
      {
        titulo: "Restaurante",
        descripcion: null,
        renglones: [
          {
            fecha: null,
            descripcion: "Almuerzo",
            cantidad: "2",
            precioUnitario: "100",
            descuento: null,
            alicuota: "21",
            unidad: null,
            codigo: null,
          },
        ],
      },
    ],
    ...cambios,
  });

  const alta = (cambios: Partial<Parameters<typeof casos.crearPresupuesto>[1]> = {}) => ({
    id: id(),
    sucursalId: m.sucursal,
    contenido: contenido(),
    ...cambios,
  });
  const crear = async (cambios: Parameters<typeof alta>[0] = {}) =>
    valor(await casos.crearPresupuesto(m.ctx(), alta(cambios))).presupuesto;
  /** Sin «enviar» (llega con la firma, P4): el paso a ENVIADO se hace con la base, como lo hará ese caso. */
  const enviar = async (presupuestoId: string) => {
    const c = new pg.Client({ connectionString: propia.base.dueno });
    await c.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('session_replication_role', 'replica', true)");
      await c.query(
        "update presupuesto set estado = 'ENVIADO', version = version + 1, enviado_por = creado_por, enviado_en = now() where id = $1",
        [presupuestoId],
      );
      await c.query("commit");
    } finally {
      await c.end();
    }
  };

  it("con el módulo cerrado, como está hoy, ni el gerente pasa", async () => {
    const cerrados = crearCasosDeUsoDePresupuestos({ transacciones: entorno, reglas: CERRADO });
    const antes = await cuantos();
    expect(error(await cerrados.crearPresupuesto(m.ctx(), alta()))).toBe("MODULO_EN_DESARROLLO");
    expect(await cuantos()).toBe(antes);
  });

  it("el operador no ve ni carga presupuestos", async () => {
    const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
    expect(error(await casos.crearPresupuesto(operador(), alta()))).toBe("SIN_PERMISO");
    expect(error(await consultas.listarPresupuestos(operador(), {}))).toBe("SIN_PERMISO");
  });

  const conRolPropio = async (acciones: readonly string[]) => {
    const contexto = await personaConRolPropio(dueno, {
      empresa: m.empresa,
      sucursal: m.sucursal,
      acciones,
      ahora: ahoraDeLaCorrida(),
    });
    return contexto;
  };

  it("«preparar» sin «ajustar precios» no carga, no edita ni reemplaza, y no deja nada; con los dos, sí", async () => {
    const solo = await conRolPropio(["presupuestos.preparar", "presupuestos.anular"]);
    const borrador = await crear();
    const enviado = await crear();
    await enviar(enviado.id);
    const antes = [await cuantos(), await ultimoNumero()];
    expect(error(await casos.crearPresupuesto(solo, alta()))).toBe("SIN_PERMISO");
    expect(
      error(
        await casos.editarPresupuesto(solo, {
          presupuestoId: borrador.id,
          versionEsperada: borrador.version,
          contenido: contenido({ titulo: "Otro" }),
        }),
      ),
    ).toBe("SIN_PERMISO");
    expect(error(await casos.reemplazarPresupuesto(solo, reemplazo(enviado.id)))).toBe(
      "SIN_PERMISO",
    );
    expect([await cuantos(), await ultimoNumero()]).toEqual(antes);
    expect(await auditorias("PRESUPUESTO_ANULADO", enviado.id)).toBe(0);
    const los = await conRolPropio(["presupuestos.preparar", "presupuestos.ajustar_precio"]);
    expect(valor(await casos.crearPresupuesto(los, alta())).yaExistia).toBe(false);
  });

  it("cargar dos veces el mismo presupuesto deja uno solo, una auditoría y un número; con otro contenido, CLAVE_REUTILIZADA", async () => {
    const pedido = alta();
    const primero = valor(await casos.crearPresupuesto(m.ctx(), pedido));
    const numero = await ultimoNumero();
    const segundo = valor(await casos.crearPresupuesto(m.ctx(), pedido));
    expect(primero.yaExistia).toBe(false);
    expect(segundo.yaExistia).toBe(true);
    expect(segundo.presupuesto).toEqual(primero.presupuesto);
    expect(primero.presupuesto).toMatchObject({ estado: "BORRADOR", total: "200.00", version: 1 });
    expect(await auditorias("PRESUPUESTO_CREADO", pedido.id)).toBe(1);
    expect(await ultimoNumero()).toBe(numero);
    const distinto = { ...pedido, contenido: contenido({ titulo: "Otro" }) };
    expect(error(await casos.crearPresupuesto(m.ctx(), distinto))).toBe("CLAVE_REUTILIZADA");
  });

  it("el mismo alta mandada dos veces A LA VEZ deja una sola y un solo número", async () => {
    const pedido = alta();
    const antes = await ultimoNumero();
    const [a, b] = await Promise.all([
      casos.crearPresupuesto(m.ctx(), pedido),
      casos.crearPresupuesto(m.ctx(), pedido),
    ]);
    expect([valor(a).yaExistia, valor(b).yaExistia].sort()).toEqual([false, true]);
    expect(await ultimoNumero()).toBe(antes + 1);
    expect(await auditorias("PRESUPUESTO_CREADO", pedido.id)).toBe(1);
  });

  it("varias altas distintas a la vez numeran seguido, sin saltos ni repetidos", async () => {
    const antes = await ultimoNumero();
    const hechas = await Promise.all(
      Array.from({ length: 4 }, () => casos.crearPresupuesto(m.ctx(), alta())),
    );
    const numeros = hechas.map((r) => valor(r).presupuesto.numero).sort((x, y) => x - y);
    expect(numeros).toEqual([antes + 1, antes + 2, antes + 3, antes + 4]);
  });

  it("si la auditoría falla no queda nada y el número no se consume", async () => {
    const [antes, numero] = [await cuantos(), await ultimoNumero()];
    fallos.auditoria = true;
    try {
      await expect(casos.crearPresupuesto(m.ctx(), alta())).rejects.toThrow("auditoría");
    } finally {
      fallos.auditoria = false;
    }
    expect(await cuantos()).toBe(antes);
    expect(await ultimoNumero()).toBe(numero);
  });

  it("no acepta una parte que no es cliente de la empresa, ni al cargar ni al editar", async () => {
    const numero = await ultimoNumero();
    const ajeno = alta({ contenido: contenido({ parteId: clienteDeOtra }) });
    expect(error(await casos.crearPresupuesto(m.ctx(), ajeno))).toBe("CLIENTE_INVALIDO");
    expect(await ultimoNumero()).toBe(numero);
    const p = await crear();
    const editado = await casos.editarPresupuesto(m.ctx(), {
      presupuestoId: p.id,
      versionEsperada: p.version,
      contenido: contenido({ parteId: clienteDeOtra }),
    });
    expect(error(editado)).toBe("CLIENTE_INVALIDO");
  });

  it("editar escribe otra revisión y deja la anterior", async () => {
    const p = await crear();
    const r = valor(
      await casos.editarPresupuesto(m.ctx(), {
        presupuestoId: p.id,
        versionEsperada: 1,
        contenido: contenido({ titulo: "Corregido" }),
      }),
    );
    expect(r.presupuesto).toMatchObject({ titulo: "Corregido", version: 2, revision: 2 });
    expect(
      await contar("select count(*) as n from presupuesto_renglon where presupuesto_id = $1", [
        p.id,
      ]),
    ).toBe(2);
    const ficha = valor(await consultas.verPresupuesto(m.ctx(), { presupuestoId: p.id }));
    expect(ficha.renglones).toHaveLength(1);
    expect(ficha.secciones).toEqual([{ titulo: "Restaurante", descripcion: null }]);
  });

  it("editar con lo que ya dice devuelve yaEstaba sin escribir ni auditar, aunque la versión sea vieja", async () => {
    const p = await crear();
    const pedido = { presupuestoId: p.id, versionEsperada: 1, contenido: contenido() };
    const igual = valor(await casos.editarPresupuesto(m.ctx(), { ...pedido, versionEsperada: 9 }));
    expect(igual.yaEstaba).toBe(true);
    const cambio = { ...pedido, contenido: contenido({ titulo: "Nuevo" }) };
    valor(await casos.editarPresupuesto(m.ctx(), cambio));
    const repetido = valor(await casos.editarPresupuesto(m.ctx(), cambio));
    expect(repetido).toMatchObject({ yaEstaba: true, presupuesto: { version: 2 } });
    expect(await auditorias("PRESUPUESTO_EDITADO", p.id)).toBe(1);
  });

  it("dos ediciones distintas sobre la misma versión a la vez: entra una y la otra no deja nada", async () => {
    const p = await crear();
    const editar = (titulo: string) =>
      casos.editarPresupuesto(m.ctx(), {
        presupuestoId: p.id,
        versionEsperada: 1,
        contenido: contenido({ titulo }),
      });
    const resultados = await Promise.all([editar("De una"), editar("De otra")]);
    expect(resultados.map(error).sort()).toEqual(["VERSION_DESACTUALIZADA", null].sort());
    expect(await auditorias("PRESUPUESTO_EDITADO", p.id)).toBe(1);
  });

  it("anular dos veces: la segunda devuelve yaEstaba sin escribir ni auditar", async () => {
    const p = await crear();
    const pedido = { presupuestoId: p.id, versionEsperada: 1, motivo: "Se suspendió" };
    const primera = valor(await casos.anularPresupuesto(m.ctx(), pedido));
    expect(primera).toMatchObject({
      yaEstaba: false,
      presupuesto: { estado: "ANULADO", motivoDeAnulacion: "Se suspendió" },
    });
    expect(valor(await casos.anularPresupuesto(m.ctx(), pedido)).yaEstaba).toBe(true);
    expect(await auditorias("PRESUPUESTO_ANULADO", p.id)).toBe(1);
    const editar = await casos.editarPresupuesto(m.ctx(), {
      presupuestoId: p.id,
      versionEsperada: 2,
      contenido: contenido({ titulo: "No" }),
    });
    expect(error(editar)).toBe("ESTADO_NO_LO_PERMITE");
  });

  it("registrar dos veces la misma respuesta devuelve yaEstaba sin escribir ni auditar", async () => {
    const p = await crear();
    await enviar(p.id);
    const pedido = {
      presupuestoId: p.id,
      versionEsperada: 2,
      respuesta: "ACEPTADO",
      motivo: null,
      confirmaVencido: false,
    };
    expect(valor(await casos.registrarRespuesta(m.ctx(), pedido)).presupuesto.estado).toBe(
      "ACEPTADO",
    );
    expect(valor(await casos.registrarRespuesta(m.ctx(), pedido)).yaEstaba).toBe(true);
    expect(await auditorias("PRESUPUESTO_ACEPTADO", p.id)).toBe(1);
  });

  it("uno vencido se acepta solo confirmando, y queda escrito que estaba vencido, quién y cuándo", async () => {
    const p = await crear({ contenido: contenido({ validezHasta: "2000-01-01" }) });
    await enviar(p.id);
    const ficha = valor(await consultas.verPresupuesto(m.ctx(), { presupuestoId: p.id }));
    expect(ficha.presupuesto.vencido).toBe(true);
    const pedido = {
      presupuestoId: p.id,
      versionEsperada: 2,
      respuesta: "ACEPTADO",
      motivo: null,
      confirmaVencido: false,
    };
    expect(error(await casos.registrarRespuesta(m.ctx(), pedido))).toBe("FALTA_CONFIRMAR_VENCIDO");
    expect(await auditorias("PRESUPUESTO_ACEPTADO", p.id)).toBe(0);

    const confirmado = { ...pedido, confirmaVencido: true };
    const [uno, dos] = await Promise.all([
      casos.registrarRespuesta(m.ctx(), confirmado),
      casos.registrarRespuesta(m.ctx(), confirmado),
    ]);
    expect([valor(uno).yaEstaba, valor(dos).yaEstaba].sort()).toEqual([false, true]);
    expect(await auditorias("PRESUPUESTO_ACEPTADO", p.id)).toBe(1);
    const fila = await dueno.query(
      "select aceptado_vencido, respondido_por is not null as quien, respondido_en is not null as cuando from presupuesto where id = $1",
      [p.id],
    );
    expect(fila.rows[0]).toEqual({ aceptado_vencido: true, quien: true, cuando: true });
    const constancia = await dueno.query<{ v: string }>(
      "select despues->>'aceptadoVencido' as v from auditoria_empresa where entidad_id = $1 and accion = 'PRESUPUESTO_ACEPTADO'",
      [p.id],
    );
    expect(constancia.rows[0]?.v).toBe("true");
  });

  it("un borrador se acepta o se rechaza sin firmar, una sola vez, y queda escrito que no hubo PDF", async () => {
    const p = await crear();
    const pedido = {
      presupuestoId: p.id,
      versionEsperada: 1,
      respuesta: "ACEPTADO",
      motivo: null,
      confirmaVencido: false,
    };
    const [uno, dos] = await Promise.all([
      casos.registrarRespuesta(m.ctx(), pedido),
      casos.registrarRespuesta(m.ctx(), pedido),
    ]);
    expect([valor(uno).yaEstaba, valor(dos).yaEstaba].sort()).toEqual([false, true]);
    expect(valor(uno).presupuesto).toMatchObject({ estado: "ACEPTADO", enviado: false });
    expect(await auditorias("PRESUPUESTO_ACEPTADO", p.id)).toBe(1);
    const constancia = await dueno.query<{ sin: string; antes: string }>(
      "select despues->>'sinPdf' as sin, antes->>'estado' as antes from auditoria_empresa where entidad_id = $1 and accion = 'PRESUPUESTO_ACEPTADO'",
      [p.id],
    );
    expect(constancia.rows[0]).toEqual({ sin: "true", antes: "BORRADOR" });
    const otro = await crear();
    const rechazo = { ...pedido, presupuestoId: otro.id, respuesta: "RECHAZADO" };
    expect(valor(await casos.registrarRespuesta(m.ctx(), rechazo)).presupuesto.estado).toBe(
      "RECHAZADO",
    );
    // Vencido en borrador: también pide confirmar, y queda marcado.
    const viejo = await crear({ contenido: contenido({ validezHasta: "2000-01-01" }) });
    const ficha = valor(await consultas.verPresupuesto(m.ctx(), { presupuestoId: viejo.id }));
    expect(ficha.presupuesto).toMatchObject({ vencido: false, confirmarAlAceptar: true });
    const tarde = { ...pedido, presupuestoId: viejo.id };
    expect(error(await casos.registrarRespuesta(m.ctx(), tarde))).toBe("FALTA_CONFIRMAR_VENCIDO");
    valor(await casos.registrarRespuesta(m.ctx(), { ...tarde, confirmaVencido: true }));
    const fila = await dueno.query(
      "select estado, aceptado_vencido, enviado_en is null as sin_envio from presupuesto where id = $1",
      [viejo.id],
    );
    expect(fila.rows[0]).toEqual({ estado: "ACEPTADO", aceptado_vencido: true, sin_envio: true });
  });

  it("uno vigente se acepta sin preguntar y no queda marcado, aunque el pedido diga que confirma", async () => {
    const p = await crear({ contenido: contenido({ validezHasta: "2999-12-31" }) });
    await enviar(p.id);
    valor(
      await casos.registrarRespuesta(m.ctx(), {
        presupuestoId: p.id,
        versionEsperada: 2,
        respuesta: "ACEPTADO",
        motivo: null,
        confirmaVencido: true,
      }),
    );
    const fila = await dueno.query("select aceptado_vencido from presupuesto where id = $1", [
      p.id,
    ]);
    expect(fila.rows[0]).toEqual({ aceptado_vencido: false });
  });

  it("anular y responder a la vez: gana uno y el otro no deja nada", async () => {
    const p = await crear();
    await enviar(p.id);
    const [a, b] = await Promise.all([
      casos.anularPresupuesto(m.ctx(), { presupuestoId: p.id, versionEsperada: 2, motivo: "No" }),
      casos.registrarRespuesta(m.ctx(), {
        presupuestoId: p.id,
        versionEsperada: 2,
        respuesta: "RECHAZADO",
        motivo: "Caro",
        confirmaVencido: false,
      }),
    ]);
    expect([error(a), error(b)].sort()).toEqual(["VERSION_DESACTUALIZADA", null].sort());
    expect(
      (await auditorias("PRESUPUESTO_ANULADO", p.id)) +
        (await auditorias("PRESUPUESTO_RECHAZADO", p.id)),
    ).toBe(1);
  });

  const reemplazo = (anterior: string) => ({
    ...alta({ contenido: contenido({ titulo: "Corregido" }) }),
    reemplazaA: anterior,
    versionEsperada: 2,
    motivo: "Se corrigió la cantidad",
  });

  it("reemplazar dos veces con el mismo id anula uno y carga uno; la segunda devuelve yaExistia", async () => {
    const p = await crear();
    await enviar(p.id);
    const pedido = reemplazo(p.id);
    const primero = valor(await casos.reemplazarPresupuesto(m.ctx(), pedido));
    const segundo = valor(await casos.reemplazarPresupuesto(m.ctx(), pedido));
    expect(primero.presupuesto).toMatchObject({ estado: "BORRADOR", reemplazaA: p.id });
    expect(segundo).toEqual({ presupuesto: primero.presupuesto, yaExistia: true });
    expect(await auditorias("PRESUPUESTO_ANULADO", p.id)).toBe(1);
    expect(await auditorias("PRESUPUESTO_CREADO", pedido.id)).toBe(1);
  });

  it("dos reemplazos distintos del mismo presupuesto a la vez: entra uno", async () => {
    const p = await crear();
    await enviar(p.id);
    const antes = await cuantos();
    const resultados = await Promise.all([
      casos.reemplazarPresupuesto(m.ctx(), reemplazo(p.id)),
      casos.reemplazarPresupuesto(m.ctx(), reemplazo(p.id)),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(await cuantos()).toBe(antes + 1);
  });

  it("DOBLE CLIC: el mismo reemplazo dos veces a la vez (30 vueltas) responde lo mismo a los dos y carga uno solo", async () => {
    for (let vuelta = 0; vuelta < 30; vuelta += 1) {
      const p = await crear();
      await enviar(p.id);
      const pedido = reemplazo(p.id);
      const [a, b] = await Promise.all([
        casos.reemplazarPresupuesto(m.ctx(), pedido),
        casos.reemplazarPresupuesto(m.ctx(), pedido),
      ]);
      expect([valor(a).yaExistia, valor(b).yaExistia].sort()).toEqual([false, true]);
      expect(valor(a).presupuesto).toEqual(valor(b).presupuesto);
      expect(await auditorias("PRESUPUESTO_ANULADO", p.id)).toBe(1);
      expect(await auditorias("PRESUPUESTO_CREADO", pedido.id)).toBe(1);
    }
  });

  it("dos correcciones distintas a la vez (30 vueltas): una escribe, la otra recibe ESTADO_NO_LO_PERMITE y nunca hay un segundo reemplazo", async () => {
    for (let vuelta = 0; vuelta < 30; vuelta += 1) {
      const p = await crear();
      await enviar(p.id);
      const resultados = await Promise.all([
        casos.reemplazarPresupuesto(m.ctx(), reemplazo(p.id)),
        casos.reemplazarPresupuesto(m.ctx(), reemplazo(p.id)),
      ]);
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(resultados.map(error).filter((e) => e !== null)).toEqual(["ESTADO_NO_LO_PERMITE"]);
      expect(
        await contar(
          "select count(*) as n from presupuesto where empresa_id = $1 and reemplaza_a = $2",
          [m.empresa, p.id],
        ),
      ).toBe(1);
    }
  });

  it("un borrador no se reemplaza (se edita)", async () => {
    const p = await crear();
    const r = await casos.reemplazarPresupuesto(m.ctx(), {
      ...reemplazo(p.id),
      versionEsperada: 1,
    });
    expect(error(r)).toBe("ESTADO_NO_LO_PERMITE");
  });

  it("otra empresa no lo ve ni lo cambia, y su id no sirve para pisarlo", async () => {
    const p = await crear();
    expect(error(await consultas.verPresupuesto(otra.ctx(), { presupuestoId: p.id }))).toBe(
      "PRESUPUESTO_NO_ENCONTRADO",
    );
    const anular = await casos.anularPresupuesto(otra.ctx(), {
      presupuestoId: p.id,
      versionEsperada: 1,
      motivo: "x",
    });
    expect(error(anular)).toBe("PRESUPUESTO_NO_ENCONTRADO");
    const conElMismoId = await casos.crearPresupuesto(otra.ctx(), {
      id: p.id,
      sucursalId: otra.sucursal,
      contenido: contenido({ parteId: clienteDeOtra }),
    });
    expect(error(conElMismoId)).toBe("CLAVE_REUTILIZADA");
    expect(valor(await consultas.listarPresupuestos(otra.ctx(), {}))).toEqual([]);
  });

  it("la lista y la ficha dicen el nombre del cliente de esa empresa, y otra empresa no lo ve", async () => {
    const p = await crear();
    const nombre = (
      await dueno.query<{ nombre: string }>("select nombre from parte where id = $1", [cliente])
    ).rows[0]?.nombre;
    const lista = valor(await consultas.listarPresupuestos(m.ctx(), {}));
    expect(lista.find((x) => x.id === p.id)?.cliente).toBe(nombre);
    const ficha = valor(await consultas.verPresupuesto(m.ctx(), { presupuestoId: p.id }));
    expect(ficha.presupuesto.cliente).toBe(nombre);
    const ajena = valor(await consultas.listarPresupuestos(otra.ctx(), {}));
    expect(ajena.map((x) => x.cliente)).not.toContain(nombre);
  });

  it("una sucursal de otra empresa no se puede usar", async () => {
    const r = await casos.crearPresupuesto(m.ctx(), alta({ sucursalId: otra.sucursal }));
    expect(error(r)).toBe("SUCURSAL_NO_ENCONTRADA");
  });

  it("la lista filtra por estado y va del número más alto al más bajo", async () => {
    const p = await crear();
    const todos = valor(await consultas.listarPresupuestos(m.ctx(), {}));
    expect(todos[0]?.id).toBe(p.id);
    const numeros = todos.map((x) => x.numero);
    expect(numeros).toEqual([...numeros].sort((a, b) => b - a));
    const anulados = valor(await consultas.listarPresupuestos(m.ctx(), { estado: "ANULADO" }));
    expect(anulados.every((x) => x.estado === "ANULADO")).toBe(true);
    expect(error(await consultas.listarPresupuestos(m.ctx(), { estado: "X" }))).toBe(
      "FILTRO_INVALIDO",
    );
  });
});
