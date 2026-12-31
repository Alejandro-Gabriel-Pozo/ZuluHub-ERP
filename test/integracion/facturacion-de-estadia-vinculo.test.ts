import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  puntoDeVentaId,
  type ComprobanteId,
  type EntradaDeFacturaDeOrigen,
} from "../../src/modulos/fiscal/publico";
import { cantidadDesdeTexto } from "../../src/primitivas/cantidad/cantidad";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { precioUnitarioDesdeTexto } from "../../src/primitivas/dinero/precio-unitario";
import { sucursalId } from "../../src/primitivas/identificadores/marca";
import { fechaCivilDesdeTexto } from "../../src/primitivas/tiempo/fecha-civil";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { consumidorFinal, renglon } from "../utilidades/facturacion";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  notaManual,
  type EscenarioDeCasos,
} from "./facturacion-casos-apoyo";
import { crearEntornoDeConsultas } from "./facturacion-consultas-apoyo";
import { acepta } from "./fiscal-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { crearEstadia, crearParte, fallo } from "./reservas-estadia-cliente-apoyo";
import { SesionDePrueba, type Intento } from "./sesiones";

/**
 * 0301: el vínculo entre las noches de la cuenta de una estadía y su factura, por SQL con el rol de la aplicación y facturas emitidas por el caso de uso real (ARCA falsa).
 * También un consumo cargado a la habitación (acta A-89: un cargo facturado no se anula).
 * Previene: la misma noche en dos facturas (también a la vez), una factura que no suma sus noches, una noche facturada que se anula, una factura rechazada o acreditada que deja la noche
 * trabada para siempre, y una regla de «sigue valiendo» distinta en la base y en fiscal.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const HUELLA = "c".repeat(64);
const REVERSION = new URL(
  "../../migraciones/reversiones/0301_revertir_factura_de_estadia.sql",
  import.meta.url,
);
const MIGRACION = new URL("../../migraciones/0301_factura_de_estadia.sql", import.meta.url);
// 0303 se apoya en 0301: para bajar 0301 primero se baja 0303, y antes la factura de la penalidad (0323), que también cuelga del cobro.
const REVERSION_DE_0323 = new URL(
  "../../migraciones/reversiones/0323_revertir_factura_de_retencion.sql",
  import.meta.url,
);
const MIGRACION_0323 = new URL("../../migraciones/0323_factura_de_retencion.sql", import.meta.url);
const REVERSION_DE_0303 = new URL(
  "../../migraciones/reversiones/0303_revertir_sena_en_la_factura.sql",
  import.meta.url,
);
const MIGRACION_0303 = new URL("../../migraciones/0303_sena_en_la_factura.sql", import.meta.url);

const exito = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
  if (!r.ok) throw new Error(`tenía que ser un éxito: ${JSON.stringify(r.error)}`);
  return r.valor;
};
const fecha = (texto: string) => {
  const r = fechaCivilDesdeTexto(texto);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};

type Noche = Readonly<{ estadia: string; folio: string; renglon: string; cargo: string }>;
type Aislamiento = "read committed" | "serializable";

describe.skipIf(base === null)("0301: noches facturadas de una estadía", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: ReturnType<typeof crearEntornoDeFacturacion>;
  let consultasEntorno: ReturnType<typeof crearEntornoDeConsultas>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDeFacturacion(propia.base, 8);
    consultasEntorno = crearEntornoDeConsultas(propia.base);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await consultasEntorno.transacciones.cerrar();
    await propia.destruir();
  });

  async function preparar() {
    const e = await crearEscenarioDeCasos(dueno, propia.base);
    const reloj = new RelojDePrueba(ahoraDeLaCorrida());
    const falsa = new EmisionFalsa();
    const casos = casosDeFacturacion(
      entorno,
      { HOMOLOGACION: falsa, PRODUCCION: new EmisionFalsa() },
      reloj,
    );
    const como = () => e.como(reloj.ahora());
    const validar = (id: ComprobanteId) =>
      casos.validarComprobante(e.sistema(reloj.ahora()), { comprobanteId: id });
    const producto = await productoDeBase(dueno, e.empresa);
    const parte = await crearParte(dueno, e);
    return { e, falsa, casos, como, validar, producto, parte };
  }
  type Preparado = Awaited<ReturnType<typeof preparar>>;

  const abrir = (e: EscenarioDeCasos, aislamiento: Aislamiento = "serializable") =>
    SesionDePrueba.abrir(propia.base, "pedernal_app", e.como(ahoraDeLaCorrida()), aislamiento);

  const insertar = (s: SesionDePrueba, tabla: string, fila: Readonly<Record<string, unknown>>) => {
    const columnas = Object.keys(fila);
    return s.intentar(
      `insert into ${tabla} (${columnas.join(",")}) values (${columnas.map((_, i) => `$${i + 1}`).join(",")})`,
      Object.values(fila),
    );
  };
  const de = (e: EscenarioDeCasos) => ({ empresa_id: e.empresa, sucursal_id: e.sucursal });

  /** Una estadía en casa con una noche de $121,00 pasada a su cuenta, confirmada. */
  async function unaNoche(p: Preparado): Promise<Noche> {
    const s = await abrir(p.e, "read committed");
    try {
      const ahora = ahoraDeLaCorrida().toISOString();
      const estadia = await crearEstadia(s, { ...p.e, tenant: "", cuit: "" });
      acepta(
        await s.intentar("update estadia set importe_pactado = null where id = $1", [estadia]),
      );
      acepta(
        await s.intentar(
          "update estadia set estado = 'EN_CASA', entrada_registrada_por = $2, entrada_registrada_en = $3 where id = $1",
          [estadia, p.e.persona, ahora],
        ),
      );
      const pacto = randomUUID();
      acepta(
        await insertar(s, "pacto_de_precio", {
          id: pacto,
          ...de(p.e),
          estadia_id: estadia,
          tipo: "PACTAR",
          huella: HUELLA,
          hecho_por: p.e.persona,
          hecho_en: ahora,
        }),
      );
      acepta(
        await insertar(s, "renglon_pactado", {
          ...de(p.e),
          estadia_id: estadia,
          pacto_id: pacto,
          noche: "2026-12-20",
          producto_id: p.producto,
          cantidad: 1,
          importe: "121.00",
          origen: "MANUAL",
        }),
      );
      const filas = await s.intentar("select id from renglon_pactado where estadia_id = $1", [
        estadia,
      ]);
      acepta(filas);
      const renglonId = filas.ok ? String(filas.rows[0]?.["id"]) : "";
      const folio = randomUUID();
      acepta(
        await insertar(s, "folio", {
          id: folio,
          ...de(p.e),
          responsable_parte_id: p.parte,
          abierto_por: p.e.persona,
          abierto_en: ahora,
        }),
      );
      acepta(
        await insertar(s, "vinculo_folio_estadia", {
          ...de(p.e),
          folio_id: folio,
          estadia_id: estadia,
          principal: true,
        }),
      );
      const liquidacion = randomUUID();
      acepta(
        await insertar(s, "liquidacion", {
          id: liquidacion,
          ...de(p.e),
          folio_id: folio,
          estadia_id: estadia,
          huella: HUELLA,
          hecha_por: p.e.persona,
          hecha_en: ahora,
        }),
      );
      acepta(
        await s.intentar("update renglon_pactado set liquidacion_id = $2 where id = $1", [
          renglonId,
          liquidacion,
        ]),
      );
      const cargo = randomUUID();
      acepta(
        await insertar(s, "cargo_de_folio", {
          id: cargo,
          ...de(p.e),
          folio_id: folio,
          origen: "NOCHE_LIQUIDADA",
          estadia_id: estadia,
          renglon_id: renglonId,
          producto_id: p.producto,
          importe: "121.00",
          cargado_por: p.e.persona,
          cargado_en: ahora,
        }),
      );
      expect(fallo(await s.confirmar())).toBe("ok");
      return { estadia, folio, renglon: renglonId, cargo };
    } finally {
      await s.cerrar();
    }
  }

  const entradaDeEstadia = (
    e: EscenarioDeCasos,
    facturacion: string,
    precio = "121.00",
  ): EntradaDeFacturaDeOrigen => ({
    condicionDeVenta: ["CONTADO"],
    origen: { tipo: "RESERVA", id: facturacion },
    comprobanteId: randomUUID(),
    puntoDeVentaId: puntoDeVentaId(e.pv),
    sucursalEsperadaId: sucursalId(e.sucursal),
    receptor: consumidorFinal,
    renglones: [
      {
        descripcion: "Noche de alojamiento",
        cantidad: cantidadDesdeTexto("1"),
        unidad: null,
        codigo: null,
        precioUnitario: precioUnitarioDesdeTexto(precio),
        alicuota: "21",
      },
    ],
    totalEsperado: importeDesdeTexto(ARS, precio),
    servicio: {
      desde: fecha("2026-12-20"),
      hasta: fecha("2026-12-21"),
      vencimientoDePago: fecha("2099-12-31"),
    },
  });
  /** Emite la factura de una facturación nueva; devuelve los dos ids. */
  async function facturaDe(p: Preparado, precio?: string) {
    const facturacion = randomUUID();
    const salida = exito(
      await p.casos.emitirFacturaDeOrigen(p.como(), entradaDeEstadia(p.e, facturacion, precio)),
    );
    return { facturacion, comprobante: salida.comprobanteId };
  }
  type Factura = Awaited<ReturnType<typeof facturaDe>>;

  const filaDeFacturacion = (p: Preparado, n: Noche, f: Factura) => ({
    id: f.facturacion,
    ...de(p.e),
    folio_id: n.folio,
    estadia_id: n.estadia,
    comprobante_id: f.comprobante,
    huella: HUELLA,
    hecha_por: p.e.persona,
    hecha_en: ahoraDeLaCorrida().toISOString(),
  });
  const filaDeCargo = (p: Preparado, n: Noche, f: Factura) => ({
    ...de(p.e),
    facturacion_id: f.facturacion,
    folio_id: n.folio,
    estadia_id: n.estadia,
    cargo_id: n.cargo,
    origen_del_tipo: "HABITACION",
  });

  /** Registra la facturación con su noche en una transacción propia y confirma: `"ok"` o la restricción que la frenó. */
  async function vincular(
    p: Preparado,
    n: Noche,
    f: Factura,
    aislamiento: Aislamiento = "serializable",
  ): Promise<string> {
    const s = await abrir(p.e, aislamiento);
    try {
      for (const [tabla, fila] of [
        ["facturacion_de_estadia", filaDeFacturacion(p, n, f)],
        ["cargo_facturado", filaDeCargo(p, n, f)],
      ] as const) {
        const r = await insertar(s, tabla, fila);
        if (!r.ok) return fallo(r);
      }
      return fallo(await s.confirmar());
    } finally {
      await s.cerrar();
    }
  }

  const inverso = (p: Preparado, n: Noche) => ({
    id: randomUUID(),
    ...de(p.e),
    folio_id: n.folio,
    origen: "NOCHE_LIQUIDADA",
    estadia_id: n.estadia,
    renglon_id: n.renglon,
    producto_id: p.producto,
    importe: "-121.00",
    cargado_por: p.e.persona,
    cargado_en: ahoraDeLaCorrida().toISOString(),
    anula_cargo_id: n.cargo,
  });
  /** Intenta anular la noche (solo el inverso, sin confirmar): es donde frena. */
  async function intentarAnular(p: Preparado, n: Noche): Promise<string> {
    const s = await abrir(p.e);
    try {
      return fallo(await insertar(s, "cargo_de_folio", inverso(p, n)));
    } finally {
      await s.cerrar();
    }
  }

  const contar = async (tabla: string, cargo: string) =>
    Number(
      (
        await dueno.query<{ n: string }>(`select count(*) as n from ${tabla} where cargo_id = $1`, [
          cargo,
        ])
      ).rows[0]?.n,
    );

  it("una noche viva se factura; repetir la misma clave o usar otra factura no la factura de nuevo", async () => {
    const p = await preparar();
    const n = await unaNoche(p);
    const primera = await facturaDe(p);
    expect(await vincular(p, n, primera)).toBe("ok");
    expect(await vincular(p, n, primera)).toBe("facturacion_de_estadia_pkey");
    expect(await vincular(p, n, await facturaDe(p))).toBe("cargo_facturado_un_vigente_uk");
    expect(await contar("cargo_facturado", n.cargo)).toBe(1);
    expect(await intentarAnular(p, n)).toBe("cargo_facturado_no_se_anula");
  });

  it("dos a la vez sobre la misma noche, con dos facturas distintas: entra una sola", async () => {
    const p = await preparar();
    for (let ronda = 0; ronda < 10; ronda += 1) {
      const n = await unaNoche(p);
      const [una, otra] = [await facturaDe(p), await facturaDe(p)];
      const r = await Promise.all([vincular(p, n, una), vincular(p, n, otra)]);
      expect(r.filter((x) => x === "ok")).toHaveLength(1);
      expect(await contar("cargo_facturado", n.cargo)).toBe(1);
    }
  });

  it.each(["read committed", "serializable"] as const)(
    "facturar y anular a la vez (anulación %s): la anulación espera y no entra",
    async (aislamiento) => {
      const p = await preparar();
      const n = await unaNoche(p);
      const f = await facturaDe(p);
      const facturando = await abrir(p.e);
      const anulando = await abrir(p.e, aislamiento);
      try {
        // La foto de la anulación es anterior a la factura.
        acepta(await anulando.intentar("select 1 from cargo_facturado"));
        acepta(await insertar(facturando, "facturacion_de_estadia", filaDeFacturacion(p, n, f)));
        acepta(await insertar(facturando, "cargo_facturado", filaDeCargo(p, n, f)));
        const fila = inverso(p, n);
        const columnas = Object.keys(fila);
        const pendiente = anulando.directo(
          `insert into cargo_de_folio (${columnas.join(",")}) values (${columnas.map((_, i) => `$${i + 1}`).join(",")})`,
          Object.values(fila),
        );
        expect(fallo(await facturando.confirmar())).toBe("ok");
        const r: Intento = await pendiente;
        // Según el aislamiento la frena el disparador o la base por conflicto de serialización: nunca entra.
        expect(["cargo_facturado_no_se_anula", "40001"]).toContain(
          r.ok ? "ok" : (r.restriccion ?? r.codigo),
        );
      } finally {
        await facturando.cerrar();
        await anulando.cerrar();
      }
    },
  );

  /**
   * Un cargo de CONSUMO para la misma cuenta. El ticket y su carga a la habitación los prueban los archivos de consumos: acá se escribe el cargo con el dueño y los disparadores apagados,
   * que es lo que 0301 mira.
   */
  async function unConsumo(p: Preparado, n: Noche) {
    const cargo = randomUUID();
    const ticket = randomUUID();
    await dueno.query("begin");
    await dueno.query("set local session_replication_role = replica");
    await dueno.query(
      `insert into cargo_de_folio (id, empresa_id, sucursal_id, folio_id, origen, estadia_id, ticket_id, importe, fecha_negocio, cargado_por, cargado_en)
       values ($1, $2, $3, $4, 'CONSUMO', $5, $6, '121.00', '2026-12-20', $7, $8)`,
      [
        cargo,
        p.e.empresa,
        p.e.sucursal,
        n.folio,
        n.estadia,
        ticket,
        p.e.persona,
        ahoraDeLaCorrida(),
      ],
    );
    await dueno.query("commit");
    return { cargo, ticket };
  }

  it("un consumo entra en la misma factura que la noche, suman el total, y facturado no se factura de nuevo ni se anula", async () => {
    const p = await preparar();
    const n = await unaNoche(p);
    const { cargo: consumo, ticket } = await unConsumo(p, n);
    const f = await facturaDe(p, "242.00");
    const s = await abrir(p.e);
    try {
      acepta(await insertar(s, "facturacion_de_estadia", filaDeFacturacion(p, n, f)));
      acepta(await insertar(s, "cargo_facturado", filaDeCargo(p, n, f)));
      // El tipo de habitación va en las noches y no en los consumos.
      expect(
        fallo(await insertar(s, "cargo_facturado", { ...filaDeCargo(p, n, f), cargo_id: consumo })),
      ).toBe("cargo_facturado_tipo_ck");
      acepta(
        await insertar(s, "cargo_facturado", {
          ...filaDeCargo(p, n, f),
          cargo_id: consumo,
          origen_del_tipo: null,
        }),
      );
      expect(fallo(await s.confirmar())).toBe("ok");
    } finally {
      await s.cerrar();
    }
    const otra = await facturaDe(p);
    const t = await abrir(p.e);
    try {
      acepta(await insertar(t, "facturacion_de_estadia", filaDeFacturacion(p, n, otra)));
      expect(
        fallo(
          await insertar(t, "cargo_facturado", {
            ...filaDeCargo(p, n, otra),
            cargo_id: consumo,
            origen_del_tipo: null,
          }),
        ),
      ).toBe("cargo_facturado_un_vigente_uk");
      expect(
        fallo(
          await insertar(t, "cargo_de_folio", {
            ...inverso(p, n),
            origen: "CONSUMO",
            ticket_id: ticket,
            renglon_id: null,
            producto_id: null,
            anula_cargo_id: consumo,
          }),
        ),
      ).toBe("cargo_facturado_no_se_anula");
    } finally {
      await t.cerrar();
    }
  });

  it("facturar exige serializable: con read committed no entra", async () => {
    const p = await preparar();
    const n = await unaNoche(p);
    expect(await vincular(p, n, await facturaDe(p), "read committed")).toBe(
      "cargo_facturado_aislamiento",
    );
  });

  it("la factura suma exactamente sus noches y es la que se pidió para esta facturación", async () => {
    const p = await preparar();
    const n = await unaNoche(p);
    expect(await vincular(p, n, await facturaDe(p, "242.00"))).toBe(
      "facturacion_total_de_sus_noches",
    );
    const sinNoches = await facturaDe(p);
    const s = await abrir(p.e);
    try {
      acepta(await insertar(s, "facturacion_de_estadia", filaDeFacturacion(p, n, sinNoches)));
      expect(fallo(await s.confirmar())).toBe("facturacion_total_de_sus_noches");
    } finally {
      await s.cerrar();
    }
    const ajena = await facturaDe(p);
    expect(await vincular(p, n, { ...ajena, facturacion: randomUUID() })).toBe(
      "facturacion_de_su_comprobante",
    );
    expect(await contar("cargo_facturado", n.cargo)).toBe(0);
  });

  it("«sigue valiendo» dice lo mismo que fiscal, y al dejar de valer la noche se puede anular y volver a facturar", async () => {
    const p = await preparar();
    const sigue = async (id: string) => {
      const enBase = (
        await dueno.query<{ v: boolean }>("select factura_de_estadia_sigue_valiendo($1, $2) as v", [
          p.e.empresa,
          id,
        ])
      ).rows[0]?.v;
      const enFiscal = exito(
        await consultasEntorno
          .consultas()
          .vigenciaDeComprobantes(p.como(), { comprobanteIds: [id as ComprobanteId] }),
      )[0]?.vigente;
      expect(enBase).toBe(enFiscal);
      return enBase;
    };
    const nota = async (id: ComprobanteId, total: string) =>
      exito(
        await p.validar(
          exito(
            await p.casos.emitirNotaDeCredito(
              p.como(),
              notaManual(id, { renglones: [renglon(total, "1", "21")] }),
            ),
          ).comprobanteId,
        ),
      );
    // Rechazada por ARCA: libera.
    const rechazada = await unaNoche(p);
    const f1 = await facturaDe(p);
    expect(await vincular(p, rechazada, f1)).toBe("ok");
    expect(await sigue(f1.comprobante)).toBe(true);
    p.falsa.programar("RECHAZA");
    exito(await p.validar(f1.comprobante));
    expect(await sigue(f1.comprobante)).toBe(false);
    expect(await intentarAnular(p, rechazada)).toBe("ok");
    expect(await vincular(p, rechazada, await facturaDe(p))).toBe("ok");
    expect(await contar("cargo_facturado", rechazada.cargo)).toBe(2);
    // Acreditada: parcial no libera, total sí.
    const acreditada = await unaNoche(p);
    const f2 = await facturaDe(p);
    expect(await vincular(p, acreditada, f2)).toBe("ok");
    exito(await p.validar(f2.comprobante));
    await nota(f2.comprobante, "60.50");
    expect(await sigue(f2.comprobante)).toBe(true);
    expect(await intentarAnular(p, acreditada)).toBe("cargo_facturado_no_se_anula");
    await nota(f2.comprobante, "60.50");
    expect(await sigue(f2.comprobante)).toBe(false);
    expect(await intentarAnular(p, acreditada)).toBe("ok");
    expect(await vincular(p, acreditada, await facturaDe(p))).toBe("ok");
  });

  it("solo alta, y otra empresa no ve nada", async () => {
    const p = await preparar();
    const n = await unaNoche(p);
    expect(await vincular(p, n, await facturaDe(p))).toBe("ok");
    const otra = await preparar();
    const ajena = await abrir(otra.e);
    const propiaSesion = await abrir(p.e);
    try {
      for (const tabla of ["facturacion_de_estadia", "cargo_facturado"]) {
        const vista = await ajena.intentar(`select 1 from ${tabla} where empresa_id = $1`, [
          p.e.empresa,
        ]);
        expect(vista.ok && vista.filas).toBe(0);
        expect(fallo(await propiaSesion.intentar(`delete from ${tabla}`))).toBe("42501");
        expect(fallo(await propiaSesion.intentar(`update ${tabla} set folio_id = folio_id`))).toBe(
          "42501",
        );
      }
    } finally {
      await ajena.cerrar();
      await propiaSesion.cerrar();
    }
  });

  it("0303 aplicada SOBRE facturas de 0301 ya existentes: todas siguen valiendo igual que antes", async () => {
    const [reversionDe0303, migracion] = await Promise.all([
      readFile(REVERSION_DE_0303, "utf8"),
      readFile(MIGRACION_0303, "utf8"),
    ]);
    const contar = async (funcion: string) =>
      (
        await dueno.query<{ total: string; vigentes: string }>(
          `select count(*)::text as total, count(*) filter (where ${funcion})::text as vigentes from facturacion_de_estadia f`,
        )
      ).rows[0];
    await dueno.query("begin");
    try {
      // 0303 es anterior al renombre de 0364: las facturas vuelven, solo en esta transacción, al origen que tenían entonces.
      await dueno.query(`set local session_replication_role = replica;
        alter table comprobante drop constraint comprobante_origen_tipo_ck;
        update comprobante set origen_tipo = 'ESTADIA' where origen_tipo = 'RESERVA';
        alter table comprobante add constraint comprobante_origen_tipo_ck check (true);
        set local session_replication_role = origin`);
      await dueno.query(await readFile(REVERSION_DE_0323, "utf8"));
      await dueno.query(reversionDe0303);
      const antes = await contar(
        "factura_de_estadia_sigue_valiendo(f.empresa_id, f.comprobante_id)",
      );
      expect(Number(antes?.total)).toBeGreaterThan(0);
      await dueno.query(migracion);
      expect(await contar("facturacion_de_estadia_sigue_valiendo(f.empresa_id, f.id)")).toEqual(
        antes,
      );
    } finally {
      await dueno.query("rollback");
    }
  });

  it("la reversión frena con noches facturadas y, sin datos, baja y vuelve a subir", async () => {
    const reversion = await readFile(REVERSION, "utf8");
    await expect(dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
    const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
    const cliente = new pg.Client({ connectionString: aparte.base.dueno });
    await cliente.connect();
    try {
      const reversionDe0303 = await readFile(REVERSION_DE_0303, "utf8");
      await cliente.query(await readFile(REVERSION_DE_0323, "utf8"));
      await cliente.query(`begin; ${reversionDe0303} commit;`);
      await expect(cliente.query(reversionDe0303)).rejects.toMatchObject({ code: "55000" });
      await cliente.query(`begin; ${reversion} commit;`);
      await expect(cliente.query(reversion)).rejects.toMatchObject({ code: "55000" });
      await cliente.query(await readFile(MIGRACION, "utf8"));
      await cliente.query(await readFile(MIGRACION_0303, "utf8"));
      await cliente.query(await readFile(MIGRACION_0323, "utf8"));
      const hay = await cliente.query<{ t: string }>(
        "select to_regclass('public.cargo_facturado')::text as t",
      );
      expect(hay.rows[0]?.t).toBe("cargo_facturado");
    } finally {
      await cliente.end();
      await aparte.destruir();
    }
  });
});
