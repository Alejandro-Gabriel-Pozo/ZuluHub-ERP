import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { productoDeBase } from "./catalogo-apoyo";
import { comoEmpresa, crearBaseAparte } from "./entorno";
import { acepta, conAppDe, crearMundo, type Mundo } from "./fiscal-apoyo";
import {
  AHORA,
  aplicarLosPresupuestos,
  crearCliente,
  darDeAlta,
  encabezado,
  insertar,
  renglon,
  revertirLosPresupuestos,
  sembrarEmision,
  seccion,
  siguienteNumero,
} from "./presupuestos-apoyo";
import { crearParte } from "./reservas-estadia-cliente-apoyo";
import { fallo } from "./reservas-estadia-cliente-apoyo";
import { SesionDePrueba, esperarBloqueo } from "./sesiones";

/**
 * La migración de los presupuestos (P1), por SQL directo con los roles reales: el número correlativo (también con dos altas a la vez), la idempotencia del alta, los estados, que un enviado no se
 * edita, que el total es la suma de los renglones, que nada se borra, el aislamiento entre empresas y la reversión. Previene: dos presupuestos con el mismo número o huecos por un alta fallida,
 * un doble envío que crea dos, un total que miente, un presupuesto editado después de enviado y una reversión que descarta ofertas hechas. NO corre sin Postgres 18 (`uuidv7()`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("migración de presupuestos (SQL directo)", () => {
  let aparte: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let mundo: Mundo;
  let otro: Mundo;
  let cliente: string;
  let ajeno: string;

  beforeAll(async () => {
    if (base === null) return;
    aparte = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: aparte.base.dueno });
    await dueno.connect();
    mundo = await crearMundo(dueno);
    otro = await crearMundo(dueno);
    cliente = await crearCliente(dueno, mundo);
    ajeno = await crearCliente(dueno, otro);
    // Quien arma la plantilla para firmar es el gerente de la empresa, como en el producto (la base lo exige desde 0241).
    await dueno.query(
      "insert into membresia (empresa_id, persona_id, rol, activo) values ($1, $2, 'GERENTE', true)",
      [mundo.empresa, mundo.persona],
    );
  });
  afterAll(async () => {
    await dueno.end();
    await aparte.destruir();
  });

  /** Todo en una transacción que se deshace al terminar. */
  const enUnaTx = (trabajo: (s: SesionDePrueba) => Promise<void>) =>
    conAppDe(aparte.base, mundo, trabajo);
  const alConfirmar = (s: SesionDePrueba) => s.intentar("set constraints all immediate");
  const abrir = () =>
    SesionDePrueba.abrir(
      aparte.base,
      "pedernal_app",
      comoEmpresa(empresaId(mundo.empresa), personaId(mundo.persona)),
    );
  const enviar = (s: SesionDePrueba, id: string, extra: Record<string, unknown> = {}) =>
    s.intentar(
      "update presupuesto set estado = 'ENVIADO', version = version + 1, enviado_por = $2, enviado_en = $3 where id = $1",
      [id, extra["persona"] ?? mundo.persona, AHORA],
    );
  const anular = (s: SesionDePrueba, id: string) =>
    s.intentar(
      "update presupuesto set estado = 'ANULADO', version = version + 1, anulado_por = $2, anulado_en = $3, motivo_de_anulacion = 'Se rehace' where id = $1",
      [id, mundo.persona, AHORA],
    );

  it("el alta numera de a uno por empresa y la confirmación cuadra el total", async () => {
    await enUnaTx(async (s) => {
      const uno = await darDeAlta(s, mundo, cliente);
      const dos = await darDeAlta(s, mundo, cliente);
      acepta(await alConfirmar(s));
      const r = await s.intentar(
        "select numero from presupuesto where id in ($1, $2) order by numero",
        [uno, dos],
      );
      expect(r.ok ? r.rows.map((f) => f["numero"]) : []).toEqual([1, 2]);
    });
  });

  it("dos altas a la vez se turnan en el contador: números distintos y correlativos", async () => {
    const a = await abrir();
    const b = await abrir();
    try {
      await darDeAlta(a, mundo, cliente);
      const esperando = b.directo(
        "insert into contador_de_presupuesto (empresa_id, ultimo) values ($1, 0) on conflict (empresa_id) do nothing",
        [mundo.empresa],
      );
      // La segunda queda trabada en la fila del contador hasta que la primera confirme.
      expect(await esperarBloqueo(dueno, b.pid)).toBe(true);
      acepta(await a.confirmar());
      acepta(await esperando);
      await darDeAlta(b, mundo, cliente);
      acepta(await b.confirmar());
    } finally {
      await a.cerrar();
      await b.cerrar();
    }
    const { rows } = await dueno.query<{ numero: number }>(
      "select numero from presupuesto where empresa_id = $1 order by numero",
      [mundo.empresa],
    );
    expect(rows.map((f) => f.numero)).toEqual([1, 2]);
  });

  it("el alta repetida con el mismo id no crea otro ni consume número", async () => {
    const id = randomUUID();
    const una = await abrir();
    await darDeAlta(una, mundo, cliente, { id });
    acepta(await una.confirmar());
    await una.cerrar();
    const contador = async () =>
      (
        await dueno.query<{ ultimo: number }>(
          "select ultimo from contador_de_presupuesto where empresa_id = $1",
          [mundo.empresa],
        )
      ).rows[0]?.ultimo;
    const antes = await contador();
    await enUnaTx(async (s) => {
      const fila = encabezado(mundo, cliente, await siguienteNumero(s, mundo.empresa), { id });
      expect(fallo(await insertar(s, "presupuesto", fila))).toBe("presupuesto_pkey");
    });
    expect(await contador()).toBe(antes);
  });

  it("el número es el del contador: ni saltearlo ni repetirlo", async () => {
    await enUnaTx(async (s) => {
      const numero = await siguienteNumero(s, mundo.empresa);
      expect(fallo(await insertar(s, "presupuesto", encabezado(mundo, cliente, numero + 1)))).toBe(
        "presupuesto_numero_correlativo",
      );
      expect(
        fallo(
          await s.intentar(
            "update contador_de_presupuesto set ultimo = ultimo + 2 where empresa_id = $1",
            [mundo.empresa],
          ),
        ),
      ).toBe("contador_de_presupuesto_sube_de_a_uno");
    });
  });

  it.each([
    ["modo desconocido", { modo_de_precio: "OTRO" }, "presupuesto_modo_ck"],
    ["total cero", { total: "0" }, "presupuesto_total_ck"],
    ["huella corta", { huella: "ab" }, "presupuesto_huella_ck"],
  ])("rechaza %s", async (_n, extra, restriccion) => {
    await enUnaTx(async (s) => {
      const numero = await siguienteNumero(s, mundo.empresa);
      expect(
        fallo(await insertar(s, "presupuesto", encabezado(mundo, cliente, numero, extra))),
      ).toBe(restriccion);
    });
  });

  it("solo a un cliente de la empresa, cargado por la persona del contexto, y nace en borrador", async () => {
    await enUnaTx(async (s) => {
      const numero = await siguienteNumero(s, mundo.empresa);
      expect(fallo(await insertar(s, "presupuesto", encabezado(mundo, ajeno, numero)))).toBe(
        "presupuesto_cliente",
      );
      expect(
        fallo(
          await insertar(
            s,
            "presupuesto",
            encabezado(mundo, cliente, numero, { creado_por: otro.persona }),
          ),
        ),
      ).toBe("presupuesto_persona_del_contexto");
    });
  });

  it.each([
    ["libre con producto", { producto_id: randomUUID() }],
    ["carta sin precio", { origen: "CARTA", producto_id: randomUUID() }],
    [
      "tarifa sin fechas",
      {
        origen: "TARIFA",
        producto_id: randomUUID(),
        tarifa_id: randomUUID(),
        categoria_id: randomUUID(),
      },
    ],
    ["origen desconocido", { origen: "OTRO" }],
  ])("rechaza un renglón %s", async (_n, extra) => {
    await enUnaTx(async (s) => {
      const id = await darDeAlta(s, mundo, cliente);
      const r = await insertar(
        s,
        "presupuesto_renglon",
        renglon(mundo, id, { posicion: 2, ...extra }),
      );
      expect(fallo(r)).toBe("presupuesto_renglon_origen_ck");
    });
  });

  it("un renglón cuelga de una sección de su revisión; una tarifa o un tipo inexistentes se rechazan", async () => {
    await enUnaTx(async (s) => {
      const id = await darDeAlta(s, mundo, cliente);
      expect(
        fallo(
          await insertar(
            s,
            "presupuesto_renglon",
            renglon(mundo, id, { posicion: 2, seccion_posicion: 9 }),
          ),
        ),
      ).toBe("presupuesto_renglon_seccion_fkey");
      const tarifa = renglon(mundo, id, {
        posicion: 2,
        origen: "TARIFA",
        producto_id: await productoDeBase(dueno, mundo.empresa),
        tarifa_id: randomUUID(),
        categoria_id: randomUUID(),
        entrada: "2027-03-07",
        salida: "2027-03-09",
        adultos: 2,
        menores: 0,
      });
      expect(fallo(await insertar(s, "presupuesto_renglon", tarifa))).toMatch(
        /presupuesto_renglon_(tarifa|categoria)_fkey/,
      );
    });
  });

  it("el período del servicio va completo y en orden", async () => {
    await enUnaTx(async (s) => {
      const numero = await siguienteNumero(s, mundo.empresa);
      for (const extra of [
        { servicio_desde: "2027-03-07" },
        { servicio_desde: "2027-03-08", servicio_hasta: "2027-03-07" },
      ]) {
        expect(
          fallo(await insertar(s, "presupuesto", encabezado(mundo, cliente, numero, extra))),
        ).toBe("presupuesto_servicio_ck");
      }
    });
  });

  it("el total es la suma de los renglones de la revisión vigente, que tiene al menos uno", async () => {
    await enUnaTx(async (s) => {
      const numero = await siguienteNumero(s, mundo.empresa);
      const fila = encabezado(mundo, cliente, numero);
      acepta(await insertar(s, "presupuesto", fila));
      expect(fallo(await alConfirmar(s))).toBe("presupuesto_total_coherente");
    });
    await enUnaTx(async (s) => {
      const id = await darDeAlta(s, mundo, cliente);
      acepta(await insertar(s, "presupuesto_renglon", renglon(mundo, id, { posicion: 2 })));
      expect(fallo(await alConfirmar(s))).toMatch(/total_coherente/);
    });
  });

  it("editar un borrador sube la revisión y deja los renglones anteriores", async () => {
    await enUnaTx(async (s) => {
      const id = await darDeAlta(s, mundo, cliente);
      acepta(await alConfirmar(s));
      acepta(await s.intentar("set constraints all deferred"));
      acepta(
        await s.intentar(
          "update presupuesto set total = '242.00', revision = 2, version = version + 1 where id = $1",
          [id],
        ),
      );
      acepta(await insertar(s, "presupuesto_seccion", seccion(mundo, id, { revision: 2 })));
      acepta(
        await insertar(
          s,
          "presupuesto_renglon",
          renglon(mundo, id, { revision: 2, cantidad: "2", importe: "242.00" }),
        ),
      );
      acepta(await alConfirmar(s));
      const r = await s.intentar(
        "select revision, importe::text from presupuesto_renglon where presupuesto_id = $1 order by revision",
        [id],
      );
      expect(r.ok ? r.rows : []).toEqual([
        { revision: 1, importe: "121.00" },
        { revision: 2, importe: "242.00" },
      ]);
    });
  });

  it("editar también exige un cliente activo de la empresa: la base no depende de la aplicación", async () => {
    await enUnaTx(async (s) => {
      const id = await darDeAlta(s, mundo, cliente);
      acepta(await alConfirmar(s));
      const editar = (parte: string) =>
        s.intentar(
          "update presupuesto set parte_id = $2, revision = revision + 1, version = version + 1 where id = $1",
          [id, parte],
        );
      const proveedor = await crearParte(dueno, mundo);
      expect(fallo(await editar(proveedor))).toBe("presupuesto_cliente");
      acepta(
        await s.intentar(
          "update parte_rol set activo = false where parte_id = $1 and rol = 'CUSTOMER'",
          [cliente],
        ),
      );
      expect(fallo(await editar(cliente))).toBe("presupuesto_cliente");
    });
  });

  it("aceptar dice si estaba vencido según el día de Argentina, y la marca no se reescribe (0220)", async () => {
    await enUnaTx(async (s) => {
      const id = await darDeAlta(s, mundo, cliente, { validez_hasta: "2026-12-22" });
      await sembrarEmision(s, mundo, id);
      acepta(await enviar(s, id));
      const aceptar = (cuando: string, vencido: boolean) =>
        s.intentar(
          "update presupuesto set estado = 'ACEPTADO', version = version + 1, respondido_por = $2, respondido_en = $3, aceptado_vencido = $4 where id = $1",
          [id, mundo.persona, cuando, vencido],
        );
      // 02:59 UTC del 23 todavía es el 22 en Argentina: no venció; 03:00 ya es el 23.
      expect(fallo(await aceptar("2026-12-23T02:59:00Z", true))).toBe(
        "presupuesto_vencido_al_aceptar",
      );
      expect(fallo(await aceptar("2026-12-23T03:00:00Z", false))).toBe(
        "presupuesto_vencido_al_aceptar",
      );
      acepta(await aceptar("2026-12-23T03:00:00Z", true));
      expect(
        fallo(
          await s.intentar(
            "update presupuesto set aceptado_vencido = false, version = version + 1 where id = $1",
            [id],
          ),
        ),
      ).not.toBe("");
      acepta(await anular(s, id));
    });
  });

  it("un borrador se contesta sin firmar (0236), sin quedar marcado como enviado; enviar sigue pidiendo el PDF", async () => {
    await enUnaTx(async (s) => {
      const contestar = (id: string, estado: string, extra = "") =>
        s.intentar(
          `update presupuesto set estado = '${estado}', version = version + 1, respondido_por = $2, respondido_en = $3${extra} where id = $1`,
          [id, mundo.persona, AHORA],
        );
      const aceptado = await darDeAlta(s, mundo, cliente);
      expect(
        fallo(await contestar(aceptado, "ACEPTADO", ", enviado_por = $2, enviado_en = $3")),
      ).toBe("presupuesto_respuesta_sin_envio");
      acepta(await contestar(aceptado, "ACEPTADO"));
      const rechazado = await darDeAlta(s, mundo, cliente);
      acepta(await contestar(rechazado, "RECHAZADO"));
      // Contestado, ya no se firma, no se envía ni se edita.
      expect(fallo(await enviar(s, aceptado))).toBe("presupuesto_transicion");
      expect(
        fallo(
          await s.intentar(
            "update presupuesto set total = '1', version = version + 1, revision = 2 where id = $1",
            [aceptado],
          ),
        ),
      ).toBe("presupuesto_solo_borrador_se_edita");
      acepta(await anular(s, aceptado));
      const sinPdf = await darDeAlta(s, mundo, cliente);
      expect(fallo(await enviar(s, sinPdf))).toBe("presupuesto_envio_sin_emision");
    });
  });

  it("enviado no se edita, y las transiciones que no existen se rechazan", async () => {
    await enUnaTx(async (s) => {
      const id = await darDeAlta(s, mundo, cliente);
      // Desde BORRADOR se contesta (0236) pero no se vuelve atrás: un aceptado no pasa a rechazado ni a enviado.
      const otroId = await darDeAlta(s, mundo, cliente);
      acepta(
        await s.intentar(
          "update presupuesto set estado = 'ACEPTADO', version = version + 1, respondido_por = $2, respondido_en = $3 where id = $1",
          [otroId, mundo.persona, AHORA],
        ),
      );
      expect(
        fallo(
          await s.intentar(
            "update presupuesto set estado = 'RECHAZADO', version = version + 1 where id = $1",
            [otroId],
          ),
        ),
      ).toBe("presupuesto_transicion");
      expect(
        fallo(await s.intentar("update presupuesto set estado = 'ENVIADO' where id = $1", [id])),
      ).toBe("presupuesto_version_correlativa");
      expect(fallo(await enviar(s, id, { persona: otro.persona }))).toBe(
        "presupuesto_marca_de_persona",
      );
      await sembrarEmision(s, mundo, id);
      acepta(await enviar(s, id));
      expect(
        fallo(
          await s.intentar(
            "update presupuesto set total = '1', version = version + 1, revision = 2 where id = $1",
            [id],
          ),
        ),
      ).toBe("presupuesto_solo_borrador_se_edita");
      expect(
        fallo(await insertar(s, "presupuesto_renglon", renglon(mundo, id, { posicion: 2 }))),
      ).toBe("presupuesto_renglon_de_borrador");
      acepta(await anular(s, id));
      expect(fallo(await anular(s, id))).toBe("presupuesto_final");
    });
  });

  it("un reemplazo anula antes al que reemplaza, y cada uno se reemplaza a lo sumo una vez", async () => {
    await enUnaTx(async (s) => {
      const viejo = await darDeAlta(s, mundo, cliente);
      // Cada alta sube el contador una vez: el número se toma UNA vez y se usa en los intentos que fallan y en el que entra.
      const numero = await siguienteNumero(s, mundo.empresa);
      const reemplazo = (n: number) => encabezado(mundo, cliente, n, { reemplaza_a: viejo });
      expect(fallo(await insertar(s, "presupuesto", reemplazo(numero)))).toBe(
        "presupuesto_reemplaza_anulado",
      );
      acepta(await anular(s, viejo));
      const nuevo = reemplazo(numero);
      acepta(await insertar(s, "presupuesto", nuevo));
      acepta(await insertar(s, "presupuesto_seccion", seccion(mundo, String(nuevo["id"]))));
      acepta(await insertar(s, "presupuesto_renglon", renglon(mundo, String(nuevo["id"]))));
      const otroNumero = await siguienteNumero(s, mundo.empresa);
      expect(fallo(await insertar(s, "presupuesto", reemplazo(otroNumero)))).toBe(
        "presupuesto_reemplaza_uk",
      );
    });
  });

  it("nada se borra ni se corta, los renglones no se tocan y otra empresa no ve ni escribe", async () => {
    const s = await abrir();
    const id = await darDeAlta(s, mundo, cliente);
    acepta(await s.confirmar());
    await s.cerrar();
    for (const tabla of [
      "presupuesto",
      "presupuesto_seccion",
      "presupuesto_renglon",
      "contador_de_presupuesto",
    ]) {
      await enUnaTx(async (x) => {
        expect(fallo(await x.intentar(`delete from ${tabla}`))).toBe("42501");
      });
      expect(
        await dueno.query(`delete from ${tabla}`).then(
          () => "ok",
          (e: { code?: string }) => e.code,
        ),
      ).not.toBe("ok");
    }
    await enUnaTx(async (x) => {
      expect(fallo(await x.intentar("update presupuesto_renglon set importe = '1'"))).toBe("42501");
    });
    await conAppDe(aparte.base, otro, async (x) => {
      const r = await x.intentar("select count(*)::int as n from presupuesto where id = $1", [id]);
      expect(r.ok ? r.rows[0]?.["n"] : -1).toBe(0);
      const numero = 1;
      expect(fallo(await insertar(x, "presupuesto", encabezado(mundo, cliente, numero)))).not.toBe(
        "ok",
      );
    });
  });

  it("la reversión frena con datos y, vacía, quita todo y se puede volver a aplicar", async () => {
    await expect(dueno.query(await revertirLosPresupuestos())).rejects.toMatchObject({
      code: "55000",
    });
    const limpia = await crearBaseAparte(base as NonNullable<typeof base>);
    const c = new pg.Client({ connectionString: limpia.base.dueno });
    await c.connect();
    try {
      await c.query(await revertirLosPresupuestos());
      const { rows } = await c.query(
        "select to_regclass('public.presupuesto') as t, to_regprocedure('public.presupuesto_validar_alta()') as f",
      );
      expect(rows[0]).toEqual({ t: null, f: null });
      await expect(c.query(await revertirLosPresupuestos())).rejects.toMatchObject({
        code: "55000",
      });
      await c.query(await aplicarLosPresupuestos());
    } finally {
      await c.end();
      await limpia.destruir();
    }
  });
});
