import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { esErrorDePersistencia } from "../../src/puertos/transacciones";
import { ok } from "../../src/primitivas/resultado/resultado";
import {
  armarCierreConCaja,
  conteoDe,
  empezarElCierre,
  jornadaConCobros,
  ticketsFalsos,
  type JornadaLista,
} from "./caja-cierre-del-dia-apoyo";
import { crearMundoDeCobro, origenNuevo, type MundoDeCobro } from "./caja-cobrar-apoyo";
import { armarCaja, crearEntornoDeCaja, REGLAS_DE_CAJA } from "./caja-configuracion-apoyo";
import { claveNueva, pesos } from "./caja-operacion-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";

/**
 * 0230: la base no deja corregir el medio de un cobro sin efecto. La regla de la base se compara, caso por caso, con la de la aplicación (`efecto-del-cobro.ts`, leída por `cobroACorregir`):
 * el alta directa en `correccion_de_medio` falla exactamente cuando el efecto no es VIGENTE. Si cambia una de las dos, esta prueba lo delata.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const CARPETA = join(import.meta.dirname, "../../migraciones");
const RESTRICCION = "correccion_de_medio_cobro_sin_efecto";
const ORIGEN_INGRESO = "caja.movimiento_de_dinero";

describe.skipIf(base === null)("corregir el medio solo de un cobro vigente (0230)", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeCaja>;
  let dueno: pg.Client;
  let caja: ReturnType<typeof armarCaja>;
  let cierre: ReturnType<typeof armarCierreConCaja>;
  const tickets = ticketsFalsos();

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeCaja(propia.base, 8);
    caja = armarCaja(entorno, REGLAS_DE_CAJA, tickets);
    cierre = armarCierreConCaja(entorno, tickets);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const exito = async <T>(p: Promise<{ ok: true; valor: T } | { ok: false; error: unknown }>) => {
    const r = await p;
    if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
    return r.valor;
  };
  const contar = async (m: MundoDeCobro) =>
    Number(
      (
        await dueno.query<{ n: string }>(
          "select count(*) as n from correccion_de_medio where empresa_id = $1",
          [m.empresa],
        )
      ).rows[0]?.n,
    );

  /** Una jornada con la sesión ABIERTA y un cobro de ticket de 1000 en efectivo, o un ingreso de 1000 en efectivo. */
  const armar = async (tipo: "TICKET" | "INGRESO") => {
    const m = await crearMundoDeCobro(entornoBase, dueno, caja, { rol: "GERENTE" });
    const origen = origenNuevo();
    const j = await jornadaConCobros(
      entorno,
      caja,
      m,
      tipo === "TICKET" ? [{ medio: "EFECTIVO", importe: "1000.00", origen }] : [],
      { tickets, sinCerrar: true },
    );
    if (tipo === "TICKET") return { m, j, origenId: origen.id, cobroId: j.cobroIds[0] as string };
    const ingreso = await exito(
      caja.casos.registrarIngresoDeDinero(j.ctx(5), {
        claveDeIdempotencia: claveNueva(),
        cajaId: m.cajaId,
        concepto: "Seña",
        tercero: { nombre: "Persona de ejemplo" },
        cobros: [
          {
            medioDePagoId: m.medios.EFECTIVO,
            cuentaDeCobroId: null,
            importe: pesos("1000.00"),
          },
        ],
      }),
    );
    const cobroId = (
      await dueno.query<{ id: string }>(
        "select movimiento_id as id from cobro where empresa_id = $1 and origen_tipo = $2",
        [m.empresa, ORIGEN_INGRESO],
      )
    ).rows[0]?.id as string;
    return { m, j, origenId: ingreso.movimientoDeDineroId, cobroId };
  };
  type Armado = Awaited<ReturnType<typeof armar>>;

  const devolver = (
    a: Armado,
    tipo: "TICKET" | "INGRESO",
    monto: string,
    j: JornadaLista = a.j,
  ): Promise<{ ok: true; valor: unknown } | { ok: false; error: unknown }> =>
    tipo === "TICKET"
      ? caja.casos.devolverDinero(j.ctx(10), {
          claveDeIdempotencia: claveNueva(),
          cajaId: a.m.cajaId,
          cobranzaId: a.origenId,
          lineas: [
            { medioDePagoId: a.m.medios.EFECTIVO, cuentaDeCobroId: null, importe: pesos(monto) },
          ],
          motivo: "Producto en mal estado",
        })
      : caja.casos.devolverIngresoDeDinero(j.ctx(10), {
          claveDeIdempotencia: claveNueva(),
          cajaId: a.m.cajaId,
          ingresoId: a.origenId,
          medioDePagoId: a.m.medios.EFECTIVO,
          cuentaDeCobroId: null,
          importe: pesos(monto),
          motivo: "Se cancela",
        });
  const anularIngreso = (a: Armado) =>
    caja.casos.anularIngresoDeDinero(a.j.ctx(12), {
      claveDeIdempotencia: claveNueva(),
      movimientoDeDineroId: a.origenId,
      motivo: "Error de carga",
    });

  const enAuditoria = async (a: Armado) => {
    await exito(
      caja.casos.cerrarSesion(a.j.ctx(30), {
        sesionId: a.j.sesionId,
        conteo: conteoDe(
          (
            await dueno.query<{ t: string }>(
              "select sum(importe)::numeric(18,2)::text as t from movimiento_caja where empresa_id = $1 and sesion_id = $2 and medio_de_pago_id = $3",
              [a.m.empresa, a.j.sesionId, a.m.medios.EFECTIVO],
            )
          ).rows[0]?.t as string,
        ),
        otros: [],
        conformeGeneral: true,
        observacion: null,
      }),
    );
    await empezarElCierre(cierre, a.j);
  };

  /** El alta DIRECTA en la tabla, con el rol de la aplicación y sin pasar por la decisión del caso de uso: mide solo lo que impone la base. */
  const corregirEnLaBase = async (a: Armado) => {
    const r = await entorno.ejecutar({ contexto: a.j.ctx(45) }, async (tx) => {
      const cobro = await tx.correcciones.cobroACorregir(a.m.empresa, a.cobroId);
      if (cobro === null) throw new Error("no está el cobro");
      await tx.correcciones.insertar({
        empresa: a.m.empresa,
        cobroId: a.cobroId,
        secuencia: 1,
        sucursalId: cobro.sucursalId,
        fechaDeNegocio: cobro.fechaDeNegocio,
        antes: cobro.original,
        despues: { medioDePagoId: a.m.medios.TRANSFERENCIA, cuentaDeCobroId: a.m.cuentas.banco },
        motivo: "Era otro medio",
        corregidoEn: a.j.ctx(45).ahora,
        corregidoPor: a.m.ctx().personaId as NonNullable<
          ReturnType<MundoDeCobro["ctx"]>["personaId"]
        >,
        claveDeIdempotencia: claveNueva(),
        huella: "0".repeat(64),
      });
      return ok(cobro.efecto);
    });
    if (r.ok) return { entro: true as const };
    if (!esErrorDePersistencia(r.error) || !("restriccion" in r.error)) {
      throw new Error(`error inesperado: ${JSON.stringify(r.error)}`);
    }
    return { entro: false as const, restriccion: r.error.restriccion };
  };
  const efectoSegunLaAplicacion = async (a: Armado) =>
    exito(
      entorno.ejecutar({ contexto: a.j.ctx(44) }, async (tx) =>
        ok((await tx.correcciones.cobroACorregir(a.m.empresa, a.cobroId))?.efecto),
      ),
    );

  const casos: readonly Readonly<{
    nombre: string;
    tipo: "TICKET" | "INGRESO";
    hacer: (a: Armado) => Promise<unknown>;
    efecto: "VIGENTE" | "CON_DEVOLUCION" | "SIN_EFECTO";
  }>[] = [
    { nombre: "ticket sin tocar", tipo: "TICKET", hacer: async () => {}, efecto: "VIGENTE" },
    { nombre: "ingreso sin tocar", tipo: "INGRESO", hacer: async () => {}, efecto: "VIGENTE" },
    {
      nombre: "ticket devuelto en parte",
      tipo: "TICKET",
      hacer: (a) => exito(devolver(a, "TICKET", "100.00")),
      efecto: "CON_DEVOLUCION",
    },
    {
      nombre: "ticket devuelto entero",
      tipo: "TICKET",
      hacer: (a) => exito(devolver(a, "TICKET", "1000.00")),
      efecto: "SIN_EFECTO",
    },
    {
      nombre: "ingreso devuelto en parte",
      tipo: "INGRESO",
      hacer: (a) => exito(devolver(a, "INGRESO", "100.00")),
      efecto: "CON_DEVOLUCION",
    },
    {
      nombre: "ingreso anulado",
      tipo: "INGRESO",
      hacer: (a) => exito(anularIngreso(a)),
      efecto: "SIN_EFECTO",
    },
    {
      nombre: "ingreso con la devolución anulada: vuelve a estar vigente",
      tipo: "INGRESO",
      hacer: async (a) => {
        const d = await exito(
          caja.casos.devolverIngresoDeDinero(a.j.ctx(10), {
            claveDeIdempotencia: claveNueva(),
            cajaId: a.m.cajaId,
            ingresoId: a.origenId,
            medioDePagoId: a.m.medios.EFECTIVO,
            cuentaDeCobroId: null,
            importe: pesos("100.00"),
            motivo: "Se cancela",
          }),
        );
        await exito(
          caja.casos.anularDevolucion(a.j.ctx(11), {
            claveDeIdempotencia: claveNueva(),
            devolucionId: d.devolucionId,
            motivo: "No correspondía",
          }),
        );
      },
      efecto: "VIGENTE",
    },
  ];

  it.each(casos)("$nombre: la base y la aplicación dicen lo mismo", async (caso) => {
    const a = await armar(caso.tipo);
    await caso.hacer(a);
    await enAuditoria(a);
    expect(await efectoSegunLaAplicacion(a)).toBe(caso.efecto);
    expect(await corregirEnLaBase(a)).toEqual(
      caso.efecto === "VIGENTE" ? { entro: true } : { entro: false, restriccion: RESTRICCION },
    );
    expect(await contar(a.m)).toBe(caso.efecto === "VIGENTE" ? 1 : 0);
  });

  it("un cobro de TICKET no se puede anular desde caja: esa carrera no existe", async () => {
    const a = await armar("TICKET");
    const r = await caja.casos.anularMovimientoDeCaja(a.j.ctx(12), {
      claveDeIdempotencia: claveNueva(),
      movimientoId: a.cobroId,
      motivo: "Intento",
    });
    expect(r.ok).toBe(false);
  });

  it("CONCURRENCIA corrección vs anulación del cobro de un ingreso: con el día en auditoría entra la corrección y la anulación pierde", async () => {
    const a = await armar("INGRESO");
    await enAuditoria(a);
    const [correccion, anulacion] = await Promise.all([corregirEnLaBase(a), anularIngreso(a)]);
    expect([correccion.entro, anulacion.ok]).toEqual([true, false]);
  });

  it("CONCURRENCIA corrección vs devolución en vuelo (READ COMMITTED, sin ayuda de la aplicación): el candado hace esperar a la corrección y, confirmada la devolución, la rechaza", async () => {
    const a = await armar("INGRESO");
    await enAuditoria(a);
    // Una transacción aparte tiene el candado del origen, como la devolución mientras no confirmó.
    const otra = new pg.Client({ connectionString: propia.base.dueno });
    await otra.connect();
    try {
      await otra.query("begin");
      await otra.query("select movimiento_de_dinero_bloquear_entrada($1::uuid, $2::uuid)", [
        a.m.empresa,
        a.origenId,
      ]);
      let terminada = false;
      const correccion = corregirEnLaBase(a).then((r) => {
        terminada = true;
        return r;
      });
      await new Promise((resolver) => setTimeout(resolver, 1500));
      expect(terminada).toBe(false);
      await otra.query("commit");
      expect(await correccion).toEqual({ entro: true });
    } finally {
      await otra.end();
    }
  });

  it("corregir y devolver a la vez desde los casos de uso: nunca queda una corrección posterior a la devolución", async () => {
    const a = await armar("INGRESO");
    await enAuditoria(a);
    const otroDia = await jornadaConCobros(entorno, caja, a.m, [], {
      dias: 2,
      sinCerrar: true,
    });
    const corregir = () =>
      caja.casos.corregirMedioDeCobro(a.j.ctx(45), {
        claveDeIdempotencia: claveNueva(),
        cobroId: a.cobroId,
        medioDestinoId: a.m.medios.TRANSFERENCIA,
        cuentaDestinoId: a.m.cuentas.banco,
        motivo: "Era otro medio",
      });
    const [c, d] = await Promise.all([corregir(), devolver(a, "INGRESO", "100.00", otroDia)]);
    expect(d.ok).toBe(true);
    // Si la corrección entró, fue antes (en el orden serializable) que la devolución; después de la devolución ya no entra.
    expect(await corregir()).toEqual({ ok: false, error: "COBRO_SIN_EFECTO" });
    expect(await contar(a.m)).toBe(c.ok ? 1 : 0);
  });

  it("IDEMPOTENCIA: la misma corrección dos veces sobre un cobro vigente es una sola, aunque después se devuelva", async () => {
    const a = await armar("INGRESO");
    await enAuditoria(a);
    const clave = claveNueva();
    const corregir = () =>
      caja.casos.corregirMedioDeCobro(a.j.ctx(45), {
        claveDeIdempotencia: clave,
        cobroId: a.cobroId,
        medioDestinoId: a.m.medios.TRANSFERENCIA,
        cuentaDestinoId: a.m.cuentas.banco,
        motivo: "Era otro medio",
      });
    expect(await corregir()).toMatchObject({ ok: true, valor: { yaExistia: false } });
    expect(await corregir()).toMatchObject({ ok: true, valor: { yaExistia: true } });
    expect(await contar(a.m)).toBe(1);
  });

  it("la reversión quita la regla, repetirla avisa (55000), y la migración se puede volver a aplicar", async () => {
    const reversion = await readFile(
      join(CARPETA, "reversiones/0230_revertir_correccion_de_medio_solo_cobro_vigente.sql"),
      "utf8",
    );
    const migracion = await readFile(
      join(CARPETA, "0230_correccion_de_medio_solo_cobro_vigente.sql"),
      "utf8",
    );
    await dueno.query(reversion);
    try {
      await expect(dueno.query(reversion)).rejects.toMatchObject({ code: "55000" });
      const a = await armar("INGRESO");
      await exito(anularIngreso(a));
      await enAuditoria(a);
      expect(await corregirEnLaBase(a)).toEqual({ entro: true });
    } finally {
      await dueno.query(migracion);
    }
    await expect(dueno.query(migracion)).rejects.toMatchObject({ code: "55000" });
    const a = await armar("INGRESO");
    await exito(anularIngreso(a));
    await enAuditoria(a);
    expect(await corregirEnLaBase(a)).toEqual({ entro: false, restriccion: RESTRICCION });
  });
});
