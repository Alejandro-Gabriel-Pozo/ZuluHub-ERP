import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearTransacciones } from "../../src/adaptadores/postgres/transacciones";
import { armarTxDeSaldos } from "../../src/composicion/libro-de-saldos";
import {
  CLASE_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_CARGO_DE_FACTURA,
  claveDelCargoDeFactura,
} from "../../src/modulos/cuenta_corriente/dominio/cargo-de-factura";
import { registrarAsientoEnTx, type TxDeSaldos } from "../../src/modulos/saldos_de_partes/publico";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { empresaId, personaId } from "../../src/primitivas/identificadores/marca";
import { crearBaseAparte, comoEmpresa } from "./entorno";
import {
  asegurarSerie,
  cerrarSerie,
  crearComprobante,
  crearEscenario,
  datosDeComprobante,
  entrarEnValidacion,
  insertarComprobante,
  marcarAutorizado,
  reservarSerie,
  serieDe,
  viaDueno,
  viaSesion,
} from "./facturacion-apoyo";
import { acepta, conAppDe } from "./fiscal-apoyo";
import { crearMembresiaDeBase } from "./fixtures-identidad";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { cuitUnico, sufijoUnico } from "./unicos";

/**
 * A (0209; dueño, 18/12/2026: «Un cargo en cuenta corriente»): la marca `factura_cargada_a_cuenta` y las cerraduras que la base impone por su cuenta, contra una base real y con el rol real de la aplicación (RLS).
 * Cubre: la clase sembrada; una marca válida; la IDEMPOTENCIA (la misma factura dos veces: la única la rechaza) y la CONCURRENCIA (dos sesiones a la vez sobre la misma factura: una sola marca y un solo asiento); cada cerradura
 * (una nota de crédito, una factura de ticket, una factura sin autorizar o sin cliente, un asiento de otra clase, de otra parte, por otro importe o de otro origen); solo inserción; y el aislamiento por empresa.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

const ars = (t: string) => importeDesdeTexto(ARS, t);

describe.skipIf(base === null)("cuenta corriente: la factura cargada a la cuenta (0209)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let transacciones: ReturnType<typeof crearTransacciones<TxDeSaldos>>;

  type Mundo = {
    empresa: string;
    sucursal: string;
    persona: string;
    e: Awaited<ReturnType<typeof crearEscenario>>;
  };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    transacciones = crearTransacciones<TxDeSaldos>({
      urls: { OPERATIVO: propia.base.app },
      armar: (db) => armarTxDeSaldos(db),
      maximoDeConexiones: 8,
      clave: propia.base.clave,
    });
  });
  afterAll(async () => {
    await dueno.end();
    await propia.destruir();
  });

  const mundo = async (): Promise<Mundo> => {
    const e = await crearEscenario(dueno);
    await crearMembresiaDeBase(dueno, e.empresa, e.persona, "GERENTE");
    return { empresa: e.empresa, sucursal: e.sucursal, persona: e.persona, e };
  };
  const ctx = (m: Mundo) => ({
    ...comoEmpresa(empresaId(m.empresa), personaId(m.persona)),
    ahora: ahoraDeLaCorrida(),
  });
  const cliente = async (m: Mundo): Promise<string> => {
    const { rows } = await dueno.query<{ id: string }>(
      `insert into parte (empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, creado_por)
       values ($1, gen_random_uuid(), 'JURIDICA', $2, 'CUIT', $3, $4) returning id`,
      [m.empresa, `Cliente ${sufijoUnico()}`, cuitUnico(), m.persona],
    );
    const id = rows[0]?.id as string;
    await dueno.query(
      "insert into parte_rol (empresa_id, parte_id, rol) values ($1, $2, 'CUSTOMER')",
      [m.empresa, id],
    );
    return id;
  };
  const facturasDe = new Map<string, number>();
  /** Una factura B AUTORIZADA (la serie, el número y el CAE reales) a `parte`, de origen `origen` (por omisión, a mano). */
  const facturaAutorizada = async (
    m: Mundo,
    cambios: Record<string, unknown> = {},
  ): Promise<string> => {
    const ej = viaDueno(dueno);
    const datos = datosDeComprobante(m.e, {
      condicion_de_venta: ["CUENTA_CORRIENTE"],
      ...cambios,
    });
    const id = datos["id"] as string;
    const numero = (facturasDe.get(m.empresa) ?? 0) + 1;
    facturasDe.set(m.empresa, numero);
    const serie = serieDe(m.e, datos["tipo_comprobante"] as string);
    await dueno.query("begin");
    acepta(await insertarComprobante(ej, datos));
    acepta(await asegurarSerie(ej, serie));
    acepta(await reservarSerie(ej, serie, id));
    acepta(await entrarEnValidacion(ej, id, String(numero)));
    acepta(await marcarAutorizado(ej, id));
    acepta(await cerrarSerie(ej, serie, true));
    await dueno.query("commit");
    return id;
  };
  /**
   * Un asiento en el libro. Sin `cambios` es el cargo de la factura tal como lo hará el caso de uso (con SU clave determinista: repetirlo devuelve el mismo); con `cambios`
   * es uno que se aparta en UNA cosa (clase, parte, importe u origen) y lleva clave al azar, para probar que la base lo rechaza al marcarlo.
   */
  const cargo = async (
    m: Mundo,
    parte: string,
    origenId: string,
    cambios: { clase?: string; importe?: string; origenTipo?: string } = {},
  ): Promise<string> => {
    const importe = ars(cambios.importe ?? "121.00");
    const propio = Object.keys(cambios).length === 0;
    const r = await transacciones.ejecutar({ contexto: ctx(m) }, (tx) =>
      registrarAsientoEnTx(tx, ctx(m), {
        parteId: parte,
        sentido: "A_COBRAR",
        clase: cambios.clase ?? CLASE_DEL_CARGO_DE_FACTURA,
        importe,
        origen: { tipo: cambios.origenTipo ?? ORIGEN_DEL_CARGO_DE_FACTURA, id: origenId, orden: 1 },
        venceEl: null,
        clave: propio ? claveDelCargoDeFactura(origenId) : randomUUID(),
        hechoEn: ahoraDeLaCorrida(),
        distribucion: [{ centroDeCosto: m.sucursal, importe }],
      }),
    );
    if (!r.ok) throw new Error(`no se pudo cargar: ${JSON.stringify(r.error)}`);
    return r.valor.asientoId;
  };
  /**
   * Inserta la marca con el rol real de la aplicación y devuelve el intento (con el código y la restricción si la base la rechaza). `persona` es la del contexto firmado de la sesión (por omisión,
   * la del mundo) y `cargadaPor` lo que se escribe en la columna (por omisión, esa misma persona).
   */
  const marcar = (
    m: Mundo,
    datos: {
      factura: string;
      asiento?: string | null;
      resultado?: "CARGADA" | "SIN_EFECTO";
      motivo?: string | null;
      importe?: string;
      persona?: string;
      cargadaPor?: string;
    },
  ) =>
    conAppDe(
      propia.base,
      m,
      async (s) => {
        const resultado = datos.resultado ?? "CARGADA";
        const r = await viaSesion(s)(
          `insert into factura_cargada_a_cuenta (empresa_id, comprobante_id, resultado, motivo_sin_efecto, importe, asiento_id, cargada_por, cargada_en)
         values ($1, $2, $3, $4, $5, $6, $7, now())`,
          [
            m.empresa,
            datos.factura,
            resultado,
            datos.motivo ?? null,
            datos.importe ?? (resultado === "CARGADA" ? "121.00" : "0.00"),
            datos.asiento ?? null,
            datos.cargadaPor ?? datos.persona ?? m.persona,
          ],
        );
        if (r.ok) acepta(await s.confirmar());
        return r;
      },
      datos.persona ?? m.persona,
    );
  /** Una persona más de la empresa (administradora: la gerencia es una sola), con membresía (puede actuar en su contexto). */
  const otraPersona = async (m: Mundo): Promise<string> => {
    const { rows } = await dueno.query<{ id: string }>(
      "insert into persona (email) values ($1) returning id",
      [`${sufijoUnico()}@prueba.test`],
    );
    const id = rows[0]?.id as string;
    await crearMembresiaDeBase(dueno, m.empresa, id, "ADMINISTRADOR");
    return id;
  };
  const contar = async (tabla: string, m: Mundo, donde = "true"): Promise<number> =>
    Number(
      (
        await dueno.query<{ n: string }>(
          `select count(*) as n from ${tabla} where empresa_id = $1 and ${donde}`,
          [m.empresa],
        )
      ).rows[0]?.n,
    );
  const rechazadaPor = (r: Awaited<ReturnType<typeof marcar>>) =>
    r.ok ? "aceptada" : (r.restriccion ?? r.codigo);

  it("la clase CARGO_DE_FACTURA_A_CUENTA está sembrada: A_COBRAR, suma y admite vencimiento", async () => {
    const { rows } = await dueno.query(
      "select sentido, clase, signo, exige_detalle, admite_vencimiento from clase_de_asiento where clase = 'CARGO_DE_FACTURA_A_CUENTA'",
    );
    expect(rows).toEqual([
      {
        sentido: "A_COBRAR",
        clase: "CARGO_DE_FACTURA_A_CUENTA",
        signo: "+",
        exige_detalle: false,
        admite_vencimiento: true,
      },
    ]);
  });

  it("una marca CARGADA válida entra: la factura a mano, autorizada, con cliente y su cargo por el total", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const factura = await facturaAutorizada(m, { receptor_parte_id: parte });
    const asiento = await cargo(m, parte, factura);
    expect(rechazadaPor(await marcar(m, { factura, asiento }))).toBe("aceptada");
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(1);
  });

  it("0276: la factura de una estadía a cuenta corriente se carga como la hecha a mano", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const factura = await facturaAutorizada(m, {
      receptor_parte_id: parte,
      origen_tipo: "ESTADIA",
    });
    const asiento = await cargo(m, parte, factura);
    expect(rechazadaPor(await marcar(m, { factura, asiento }))).toBe("aceptada");
  });

  it("0276: sin la condición «cuenta corriente» no se carga, y la marca sin efecto lo dice", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const factura = await facturaAutorizada(m, {
      receptor_parte_id: parte,
      condicion_de_venta: ["CONTADO"],
    });
    const asiento = await cargo(m, parte, factura);
    expect(rechazadaPor(await marcar(m, { factura, asiento }))).toBe(
      "factura_cargada_factura_valida",
    );
    const sinEfecto = { factura, resultado: "SIN_EFECTO" as const };
    expect(rechazadaPor(await marcar(m, { ...sinEfecto, motivo: "SIN_CUENTA_CORRIENTE" }))).toBe(
      "aceptada",
    );
  });

  it("0276: con una parte cobrada se carga solo lo que va a la cuenta, ni el total ni otra cosa", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const factura = await facturaAutorizada(m, {
      receptor_parte_id: parte,
      importe_a_cuenta: "21.00",
    });
    const porElTotal = await cargo(m, parte, factura, { importe: "121.00" });
    expect(rechazadaPor(await marcar(m, { factura, asiento: porElTotal }))).toBe(
      "factura_cargada_factura_valida",
    );
    const otra = await facturaAutorizada(m, {
      receptor_parte_id: parte,
      importe_a_cuenta: "21.00",
    });
    const porLoQueFalta = await cargo(m, parte, otra, { importe: "21.00" });
    expect(
      rechazadaPor(await marcar(m, { factura: otra, asiento: porLoQueFalta, importe: "21.00" })),
    ).toBe("aceptada");
    await dueno.query("begin");
    const rechazada = await insertarComprobante(
      viaDueno(dueno),
      datosDeComprobante(m.e, {
        receptor_parte_id: parte,
        condicion_de_venta: ["CONTADO"],
        importe_a_cuenta: "21.00",
      }),
    );
    await dueno.query("rollback");
    expect(rechazadaPor(rechazada)).toBe("comprobante_importe_a_cuenta_ck");
  });

  it("IDEMPOTENCIA: marcar dos veces la misma factura la rechaza la única (una sola marca y un solo asiento)", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const factura = await facturaAutorizada(m, { receptor_parte_id: parte });
    const asiento = await cargo(m, parte, factura);
    expect(rechazadaPor(await marcar(m, { factura, asiento }))).toBe("aceptada");
    expect(rechazadaPor(await marcar(m, { factura, asiento }))).toBe(
      "factura_cargada_comprobante_uk",
    );
    // El libro tampoco duplica el cargo con la misma clave: devuelve el ya hecho.
    expect(await cargo(m, parte, factura)).toBe(asiento);
    expect(await contar("asiento_de_saldo", m, "clase = 'CARGO_DE_FACTURA_A_CUENTA'")).toBe(1);
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(1);
  });

  it("CONCURRENCIA: dos sesiones marcan la misma factura a la vez y entra una sola", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const factura = await facturaAutorizada(m, { receptor_parte_id: parte });
    const asiento = await cargo(m, parte, factura);
    const resultados = await Promise.all([
      marcar(m, { factura, asiento }),
      marcar(m, { factura, asiento }),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.filter((r) => !r.ok).map(rechazadaPor)).toEqual([
      "factura_cargada_comprobante_uk",
    ]);
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(1);
  });

  it("una nota de crédito (o de débito) no se carga a la cuenta como factura", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const asociada = await facturaAutorizada(m, { receptor_parte_id: parte });
    const nota = await crearComprobante(dueno, m.e, {
      clase: "NOTA_CREDITO",
      tipo_comprobante: "NOTA_CREDITO_B",
      comprobante_asociado_id: asociada,
      motivo: "devolución",
      receptor_parte_id: parte,
    });
    const asiento = await cargo(m, parte, nota);
    expect(rechazadaPor(await marcar(m, { factura: nota, asiento }))).toBe(
      "factura_cargada_solo_facturas",
    );
    expect(
      rechazadaPor(
        await marcar(m, { factura: nota, resultado: "SIN_EFECTO", motivo: "NO_ES_FACTURA" }),
      ),
    ).toBe("factura_cargada_solo_facturas");
  });

  it("una factura que nace de un ticket, una sin autorizar y una sin cliente no se cargan (CARGADA), pero sí pueden marcarse SIN_EFECTO", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const deTicket = await facturaAutorizada(m, {
      receptor_parte_id: parte,
      origen_tipo: "EJEMPLAR_DE_TICKET",
      origen_id: randomUUID(),
    });
    const pendiente = await crearComprobante(dueno, m.e, { receptor_parte_id: parte });
    const sinCliente = await facturaAutorizada(m, {});
    for (const factura of [deTicket, pendiente, sinCliente]) {
      const asiento = await cargo(m, parte, factura);
      expect(rechazadaPor(await marcar(m, { factura, asiento }))).toBe(
        "factura_cargada_factura_valida",
      );
    }
    expect(
      rechazadaPor(
        await marcar(m, {
          factura: deTicket,
          resultado: "SIN_EFECTO",
          motivo: "ORIGEN_NO_MANUAL",
        }),
      ),
    ).toBe("aceptada");
    expect(
      rechazadaPor(
        await marcar(m, { factura: sinCliente, resultado: "SIN_EFECTO", motivo: "SIN_CLIENTE" }),
      ),
    ).toBe("aceptada");
  });

  it("el asiento tiene que ser el cargo de ESA factura: de otra clase, de otra parte, por otro importe, de otro origen o de otra factura se rechaza", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const otraParte = await cliente(m);
    const nueva = () => facturaAutorizada(m, { receptor_parte_id: parte });
    const deOtraClase = await nueva();
    expect(
      rechazadaPor(
        await marcar(m, {
          factura: deOtraClase,
          asiento: await cargo(m, parte, deOtraClase, { clase: "CARGO_DE_VENTA_A_CUENTA" }),
        }),
      ),
    ).toBe("factura_cargada_asiento_valido");
    const deOtraParte = await nueva();
    expect(
      rechazadaPor(
        await marcar(m, {
          factura: deOtraParte,
          asiento: await cargo(m, otraParte, deOtraParte, { importe: "121.00" }),
        }),
      ),
    ).toBe("factura_cargada_asiento_valido");
    const conOtroImporte = await nueva();
    expect(
      rechazadaPor(
        await marcar(m, {
          factura: conOtroImporte,
          asiento: await cargo(m, parte, conOtroImporte, { importe: "100.00" }),
        }),
      ),
    ).toBe("factura_cargada_asiento_valido");
    const deOtroOrigen = await nueva();
    expect(
      rechazadaPor(
        await marcar(m, {
          factura: deOtroOrigen,
          asiento: await cargo(m, parte, deOtroOrigen, { origenTipo: "ventas.ticket" }),
        }),
      ),
    ).toBe("factura_cargada_asiento_valido");
    const citada = await nueva();
    const deOtraFactura = await nueva();
    expect(
      rechazadaPor(
        await marcar(m, { factura: citada, asiento: await cargo(m, parte, deOtraFactura) }),
      ),
    ).toBe("factura_cargada_asiento_valido");
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(0);
  });

  it("la forma por resultado: CARGADA exige asiento e importe por el total; SIN_EFECTO no admite ni asiento ni importe y pide un motivo de la lista (el disparador mira primero quién, la factura y el asiento, y después las restricciones de la tabla)", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const factura = await facturaAutorizada(m, { receptor_parte_id: parte });
    const asiento = await cargo(m, parte, factura);
    expect(rechazadaPor(await marcar(m, { factura, asiento: null }))).toBe(
      "factura_cargada_asiento_valido",
    );
    expect(rechazadaPor(await marcar(m, { factura, asiento, importe: "0.00" }))).toBe(
      "factura_cargada_factura_valida",
    );
    // SIN_EFECTO sobre una factura sin cliente (condición permanente): con asiento, con importe o sin motivo, la tabla lo rechaza.
    const sinCliente = await facturaAutorizada(m, {});
    const otroAsiento = await cargo(m, parte, sinCliente);
    const conMotivo = {
      factura: sinCliente,
      resultado: "SIN_EFECTO" as const,
      motivo: "SIN_CLIENTE",
    };
    expect(rechazadaPor(await marcar(m, { ...conMotivo, asiento: otroAsiento }))).toBe(
      "factura_cargada_forma_ck",
    );
    expect(rechazadaPor(await marcar(m, { ...conMotivo, importe: "10.00" }))).toBe(
      "factura_cargada_forma_ck",
    );
    expect(
      rechazadaPor(await marcar(m, { factura: sinCliente, resultado: "SIN_EFECTO", motivo: null })),
    ).toBe("factura_cargada_forma_ck");
    // Un motivo que no es de la lista (en minúscula o inventado) no entra: la lista solo se amplía con otra migración.
    for (const motivo of ["sin_cuenta", "SIN_CUENTA_HABILITADA", "OTRO"]) {
      expect(rechazadaPor(await marcar(m, { ...conMotivo, motivo }))).toBe(
        "factura_cargada_motivo_ck",
      );
    }
    expect(rechazadaPor(await marcar(m, conMotivo))).toBe("aceptada");
  });

  it("SIN_EFECTO es PERMANENTE, así que solo vale por condiciones que no cambian: una factura sin autorizar, aunque tenga cliente, NO se puede marcar", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    // Pendiente de ARCA y manual con cliente: si después se autoriza tiene que poder cargarse; una marca sin efecto lo impediría para siempre.
    const pendiente = await crearComprobante(dueno, m.e, { receptor_parte_id: parte });
    for (const motivo of ["SIN_CLIENTE", "ORIGEN_NO_MANUAL"]) {
      expect(
        rechazadaPor(await marcar(m, { factura: pendiente, resultado: "SIN_EFECTO", motivo })),
      ).toBe("factura_cargada_motivo_permanente");
    }
    // Una autorizada manual con cliente tampoco (la cuenta del cliente puede habilitarse después).
    const autorizada = await facturaAutorizada(m, { receptor_parte_id: parte });
    expect(
      rechazadaPor(
        await marcar(m, { factura: autorizada, resultado: "SIN_EFECTO", motivo: "SIN_CLIENTE" }),
      ),
    ).toBe("factura_cargada_motivo_permanente");
    // Sin cliente (el receptor no se modifica) sí, aunque siga pendiente; y la factura sin cliente no tiene otro destino.
    const pendienteSinCliente = await crearComprobante(dueno, m.e, {});
    expect(
      rechazadaPor(
        await marcar(m, {
          factura: pendienteSinCliente,
          resultado: "SIN_EFECTO",
          motivo: "SIN_CLIENTE",
        }),
      ),
    ).toBe("aceptada");
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(1);
  });

  it("quién carga: la persona del contexto firmado, que además emitió la factura y registró el asiento; nunca un dato libre", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const factura = await facturaAutorizada(m, { receptor_parte_id: parte });
    const asiento = await cargo(m, parte, factura);
    const otra = await otraPersona(m);
    // El navegador (o quien arme el insert) escribe a otra persona: no es la del contexto.
    expect(rechazadaPor(await marcar(m, { factura, asiento, cargadaPor: otra }))).toBe(
      "factura_cargada_persona_del_contexto",
    );
    // Actúa otra persona de la empresa con su propio contexto, pero la factura la emitió otra: no es quien la emitió.
    expect(rechazadaPor(await marcar(m, { factura, asiento, persona: otra }))).toBe(
      "factura_cargada_emisor",
    );
    // Y una marca sin efecto tampoco puede decir cualquier persona.
    expect(
      rechazadaPor(
        await marcar(m, {
          factura,
          resultado: "SIN_EFECTO",
          motivo: "SIN_CLIENTE",
          cargadaPor: otra,
        }),
      ),
    ).toBe("factura_cargada_persona_del_contexto");
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(0);
    expect(rechazadaPor(await marcar(m, { factura, asiento }))).toBe("aceptada");
  });

  it("MONEDA: solo pesos. La marca en otra moneda la rechaza la tabla, y una factura en otra moneda no puede existir (la base ya lo impide); el disparador lo repite por si algún día se afloja", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const factura = await facturaAutorizada(m, { receptor_parte_id: parte });
    const asiento = await cargo(m, parte, factura);
    const enDolares = await conAppDe(
      propia.base,
      m,
      async (s) => {
        const r = await viaSesion(s)(
          `insert into factura_cargada_a_cuenta (empresa_id, comprobante_id, resultado, importe, moneda, asiento_id, cargada_por, cargada_en)
           values ($1, $2, 'CARGADA', '121.00', 'USD', $3, $4, now())`,
          [m.empresa, factura, asiento, m.persona],
        );
        if (r.ok) acepta(await s.confirmar());
        return r;
      },
      m.persona,
    );
    expect(rechazadaPor(enDolares)).toBe("factura_cargada_moneda_ck");
    const ej = viaDueno(dueno);
    await dueno.query("begin");
    const usd = await insertarComprobante(ej, datosDeComprobante(m.e, { moneda: "USD" }));
    await dueno.query("rollback");
    expect(usd.ok ? "aceptada" : (usd.restriccion ?? usd.codigo)).toBe("comprobante_moneda_ck");
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(0);
    expect(rechazadaPor(await marcar(m, { factura, asiento }))).toBe("aceptada");
  });

  it("es de SOLO INSERCIÓN: ni la aplicación ni el dueño de la base pueden cambiar o borrar una marca, ni vaciar la tabla", async () => {
    const m = await mundo();
    const parte = await cliente(m);
    const factura = await facturaAutorizada(m, { receptor_parte_id: parte });
    const asiento = await cargo(m, parte, factura);
    expect(rechazadaPor(await marcar(m, { factura, asiento }))).toBe("aceptada");
    const delApp = await conAppDe(propia.base, m, (s) =>
      viaSesion(s)("update factura_cargada_a_cuenta set importe = 1 where empresa_id = $1", [
        m.empresa,
      ]),
    );
    expect(delApp.ok).toBe(false);
    for (const sentencia of [
      "update factura_cargada_a_cuenta set importe = 1 where empresa_id = $1",
      "delete from factura_cargada_a_cuenta where empresa_id = $1",
    ]) {
      await expect(dueno.query(sentencia, [m.empresa])).rejects.toThrow();
    }
    await expect(dueno.query("truncate factura_cargada_a_cuenta")).rejects.toThrow();
    expect(await contar("factura_cargada_a_cuenta", m)).toBe(1);
  });

  it("AISLAMIENTO: otra empresa no ve la marca ni puede marcar una factura ajena", async () => {
    const a = await mundo();
    const b = await mundo();
    const parte = await cliente(a);
    const factura = await facturaAutorizada(a, { receptor_parte_id: parte });
    const asiento = await cargo(a, parte, factura);
    expect(rechazadaPor(await marcar(a, { factura, asiento }))).toBe("aceptada");
    const vistaDeB = await conAppDe(propia.base, b, (s) =>
      viaSesion(s)("select * from factura_cargada_a_cuenta"),
    );
    expect(vistaDeB.ok && vistaDeB.rows.length).toBe(0);
    // B intenta marcar la factura de A como propia: la RLS y la clave foránea compuesta no lo dejan.
    expect(rechazadaPor(await marcar(b, { factura, asiento }))).not.toBe("aceptada");
    expect(await contar("factura_cargada_a_cuenta", b)).toBe(0);
  });

  describe("la reversión (reversiones/0209_revertir_cargo_de_factura_a_cuenta.sql)", () => {
    const REVERSION = join(
      import.meta.dirname,
      "../../migraciones/reversiones/0209_revertir_cargo_de_factura_a_cuenta.sql",
    );
    const correr = async (c: pg.Client, texto: string): Promise<string | null> => {
      try {
        await c.query(`begin; ${texto}; commit;`);
        return null;
      } catch (e) {
        await c.query("rollback");
        return (e as { message: string }).message;
      }
    };

    it("con una marca cargada FRENA (55000) y no toca nada", async () => {
      const m = await mundo();
      const parte = await cliente(m);
      const factura = await facturaAutorizada(m, { receptor_parte_id: parte });
      const asiento = await cargo(m, parte, factura);
      expect(rechazadaPor(await marcar(m, { factura, asiento }))).toBe("aceptada");
      const texto = await readFile(REVERSION, "utf8");
      expect(await correr(dueno, texto)).toMatch(/facturas cargadas a cuentas de clientes/);
      expect(await contar("factura_cargada_a_cuenta", m)).toBe(1);
      expect(await contar("asiento_de_saldo", m, "clase = 'CARGO_DE_FACTURA_A_CUENTA'")).toBe(1);
    });

    it("sin datos revierte (la tabla y la clase se van), repetirla avisa sin cambiar nada y volver a aplicar 0209 la restituye", async () => {
      const aparte = await crearBaseAparte(base!);
      const c = new pg.Client({ connectionString: aparte.base.dueno });
      await c.connect();
      try {
        const texto = await readFile(REVERSION, "utf8");
        const migracion = await readFile(
          join(import.meta.dirname, "../../migraciones/0209_cargo_de_factura_a_cuenta.sql"),
          "utf8",
        );
        const hay = async (): Promise<[boolean, boolean]> => [
          (
            await c.query<{ t: string | null }>(
              "select to_regclass('public.factura_cargada_a_cuenta')::text as t",
            )
          ).rows[0]?.t !== null,
          (
            await c.query(
              "select 1 from clase_de_asiento where clase = 'CARGO_DE_FACTURA_A_CUENTA'",
            )
          ).rowCount === 1,
        ];
        expect(await hay()).toEqual([true, true]);
        // 0210 (nota sobre factura cargada) depende de 0209: con ella aplicada, 0209 no se revierte.
        expect(await correr(c, texto)).toMatch(/0210 .* revertila primero/);
        expect(
          await correr(
            c,
            await readFile(
              join(
                import.meta.dirname,
                "../../migraciones/reversiones/0210_revertir_nota_de_credito_sobre_factura_cargada.sql",
              ),
              "utf8",
            ),
          ),
        ).toBeNull();
        expect(await correr(c, texto)).toBeNull();
        expect(await hay()).toEqual([false, false]);
        expect(
          (
            await c.query(
              "select 1 from migracion where nombre = '0209_cargo_de_factura_a_cuenta.sql'",
            )
          ).rowCount,
        ).toBe(0);
        expect(await correr(c, texto)).toMatch(/0209 no está aplicada/);
        await c.query(migracion);
        expect(await hay()).toEqual([true, true]);
      } finally {
        await c.end();
        await aparte.destruir();
      }
    });
  });
});
