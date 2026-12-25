import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearCasosDeUsoDeVentas } from "../../src/modulos/ventas/publico";
import {
  agregarLineaConPeriodoEnTx,
  type EntradaDeAgregarLineaConPeriodo,
} from "../../src/modulos/ventas/publico";
import { FORMA_DEL_ENCUADRE } from "../../src/modulos/ventas/dominio/periodo-de-servicio";
import { personaId } from "../../src/primitivas/identificadores/marca";
import { err, ok } from "../../src/primitivas/resultado/resultado";
import type { EntradaDeFacturaDeTicket } from "../../src/modulos/ventas/casos-de-uso/puertos-de-facturacion";
import { ajustarPerilla } from "./marcas-apoyo";
import {
  montarVentas,
  nuevoId,
  valorDe,
  type EscenarioDeVentas,
  type MundoDeVentas,
} from "./ventas-apoyo";
import { escenarioFacturable, receptorConsumidorFinal } from "./ventas-facturar-apoyo";

/**
 * 0165 (brief PR-FIS servicios con período, PR-1 de Ventas): el renglón guarda el PERÍODO DE SERVICIO y el ENCUADRE. Con la base real, el rol de la aplicación y los casos de uso reales:
 * lo escribe solo `agregarLineaConPeriodoEnTx`; repetirlo no duplica; un ticket no mezcla (con y sin período, o encuadres distintos), ni siquiera con dos altas simultáneas; lo que la
 * base impone aun al dueño (`linea_periodo_ck`, `linea_inmutable`); la copia de una línea conserva la marca; aislamiento entre empresas; y la factura de siempre no cambia.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

type Fila = Record<string, unknown>;
const HOSPEDAJE = "HOSPEDAJE";
const LOCACION = "LOCACION";

describe.skipIf(base === null)(
  "ventas: período de servicio y encuadre en el renglón (0165)",
  () => {
    let m: MundoDeVentas;
    let e: EscenarioDeVentas;

    beforeAll(async () => {
      if (base === null) return;
      m = await montarVentas(base, { facturacion: true, conexiones: 16 });
      e = await m.escenario();
    });
    afterAll(async () => {
      if (base !== null) await m.cerrar();
    });

    const persona = (contexto = e.gerente) => personaId(contexto.personaId as string);

    /** Una cuenta abierta nueva. */
    const abrir = async (escenario = e) => {
      const cuenta = nuevoId();
      valorDe(
        await m.casos.abrirCuenta(escenario.gerente, {
          cuentaId: cuenta,
          sucursalId: escenario.sucursal,
        }),
      );
      return cuenta;
    };

    const entrada = (
      cuentaId: string,
      cambios: Partial<EntradaDeAgregarLineaConPeriodo> = {},
      escenario = e,
    ): EntradaDeAgregarLineaConPeriodo => ({
      cuentaId,
      lineaId: nuevoId(),
      productoId: escenario.producto,
      opcionIds: [],
      cantidad: "1",
      periodo: { desde: "2026-12-10", hasta: "2026-12-13" },
      encuadre: HOSPEDAJE,
      ...cambios,
    });

    /** Lo que haría reservas: agrega el renglón con período por el contrato público, en una transacción. */
    const conPeriodo = (entradaDePrueba: EntradaDeAgregarLineaConPeriodo, escenario = e) =>
      m.entorno.ejecutar({ contexto: escenario.gerente, reintentos: 20 }, (tx) =>
        agregarLineaConPeriodoEnTx(
          tx,
          escenario.gerente,
          persona(escenario.gerente),
          entradaDePrueba,
          {},
        ),
      );

    /** Lo que hace la web, el salón y la venta rápida: el caso de uso de siempre (sin período). */
    const sinPeriodo = (cuentaId: string, lineaId = nuevoId(), escenario = e) =>
      m.casos.agregarLinea(escenario.gerente, {
        cuentaId,
        lineaId,
        productoId: escenario.producto,
        opcionIds: [],
        cantidad: "1",
      });

    const fila = async (lineaId: string) =>
      (
        await m.filas<Fila>(
          "select posicion, periodo_desde::text as periodo_desde, periodo_hasta::text as periodo_hasta, encuadre, estado from linea_cuenta where id = $1",
          [lineaId],
        )
      )[0];
    const lineasDe = (cuentaId: string) =>
      m.contar("select count(*) as n from linea_cuenta where cuenta_id = $1", [cuentaId]);
    const ultimaPosicion = async (cuentaId: string) =>
      Number(
        (
          await m.filas("select ultima_posicion as n from cuenta_consumo where id = $1", [cuentaId])
        )[0]?.["n"],
      );
    const errorDe = (r: Awaited<ReturnType<typeof conPeriodo>>) => {
      if (r.ok) throw new Error(`se esperaba un error y vino ok ${JSON.stringify(r.valor)}`);
      return r.error;
    };

    // ---- camino feliz y repetición ---------------------------------------------------------------------------------------------

    it("guarda el período (fechas civiles) y el encuadre en el renglón, junto con el resto de lo congelado", async () => {
      const cuenta = await abrir();
      const pedido = entrada(cuenta);
      const r = valorDe(await conPeriodo(pedido));
      expect(r).toMatchObject({ posicion: 1, yaExistia: false });
      expect(await fila(pedido.lineaId)).toEqual({
        posicion: 1,
        periodo_desde: "2026-12-10",
        periodo_hasta: "2026-12-13",
        encuadre: HOSPEDAJE,
        estado: "VIGENTE",
      });
      expect(await m.auditoria(e.empresa, "LINEA_AGREGADA")).not.toHaveLength(0);
    });

    it("un renglón de siempre queda sin período ni encuadre (columnas nulas)", async () => {
      const cuenta = await abrir();
      const lineaId = nuevoId();
      valorDe(await sinPeriodo(cuenta, lineaId));
      expect(await fila(lineaId)).toMatchObject({
        periodo_desde: null,
        periodo_hasta: null,
        encuadre: null,
      });
    });

    it("idempotencia: el mismo pedido dos veces deja un renglón, la misma posición y yaExistia", async () => {
      const cuenta = await abrir();
      const pedido = entrada(cuenta);
      const primera = valorDe(await conPeriodo(pedido));
      const segunda = valorDe(await conPeriodo(pedido));
      expect(primera.yaExistia).toBe(false);
      expect(segunda).toMatchObject({ posicion: primera.posicion, yaExistia: true });
      expect(await lineasDe(cuenta)).toBe(1);
      expect(await ultimaPosicion(cuenta)).toBe(1);
    });

    it("el mismo id con otro período, otro encuadre o sin marca es LINEA_ID_EN_USO y no pisa nada", async () => {
      const cuenta = await abrir();
      const pedido = entrada(cuenta);
      valorDe(await conPeriodo(pedido));
      for (const otro of [
        { ...pedido, periodo: { desde: "2026-12-10", hasta: "2026-12-14" } },
        { ...pedido, periodo: { desde: "2026-12-11", hasta: "2026-12-13" } },
        { ...pedido, encuadre: LOCACION },
      ]) {
        expect(errorDe(await conPeriodo(otro))).toBe("LINEA_ID_EN_USO");
      }
      // El caso de uso de siempre (sin marca) con el mismo id tampoco lo repite como si fuera el mismo renglón.
      const comun = await sinPeriodo(cuenta, pedido.lineaId);
      expect(comun.ok ? "ok" : comun.error).toBe("LINEA_ID_EN_USO");
      expect(await fila(pedido.lineaId)).toMatchObject({
        periodo_desde: "2026-12-10",
        periodo_hasta: "2026-12-13",
        encuadre: HOSPEDAJE,
      });
      expect(await lineasDe(cuenta)).toBe(1);
    });

    it("idempotencia en paralelo: el mismo pedido a la vez deja un solo renglón", async () => {
      const cuenta = await abrir();
      const pedido = entrada(cuenta);
      const [a, b] = await Promise.all([conPeriodo(pedido), conPeriodo(pedido)]);
      const resultados = [a, b].map((r) => (r.ok ? (r.valor.yaExistia ? "ya" : "nuevo") : r.error));
      expect(resultados.filter((x) => x === "nuevo")).toHaveLength(1);
      for (const r of resultados) expect(["nuevo", "ya", "LINEA_ID_EN_USO"]).toContain(r);
      expect(await lineasDe(cuenta)).toBe(1);
    });

    // ---- validación: se rechaza ANTES de escribir ------------------------------------------------------------------------------

    it("un período o un encuadre inválido se rechaza sin escribir nada (ni línea ni posición)", async () => {
      const cuenta = await abrir();
      const casos: ReadonlyArray<[Partial<EntradaDeAgregarLineaConPeriodo>, string]> = [
        [{ periodo: { desde: "2026-12-13", hasta: "2026-12-10" } }, "PERIODO_INVALIDO"],
        [{ periodo: { desde: "2026-02-30", hasta: "2026-03-02" } }, "PERIODO_INVALIDO"],
        [{ periodo: { desde: "2026-12-10", hasta: "" } }, "PERIODO_INVALIDO"],
        [{ periodo: { desde: "1999-12-31", hasta: "2026-12-10" } }, "PERIODO_INVALIDO"],
        [{ periodo: { desde: "2026-12-10", hasta: "2201-01-01" } }, "PERIODO_INVALIDO"],
        [{ encuadre: "hospedaje" }, "ENCUADRE_INVALIDO"],
        [{ encuadre: "" }, "ENCUADRE_INVALIDO"],
        [{ encuadre: "A".repeat(21) }, "ENCUADRE_INVALIDO"],
      ];
      for (const [cambios, esperado] of casos) {
        expect(errorDe(await conPeriodo(entrada(cuenta, cambios)))).toBe(esperado);
      }
      expect(await lineasDe(cuenta)).toBe(0);
      expect(await ultimaPosicion(cuenta)).toBe(0);
    });

    it("un período de un solo día (desde = hasta) y los bordes del rango son válidos", async () => {
      const cuenta = await abrir();
      valorDe(
        await conPeriodo(
          entrada(cuenta, { periodo: { desde: "2026-12-10", hasta: "2026-12-10" } }),
        ),
      );
      valorDe(
        await conPeriodo(
          entrada(cuenta, { periodo: { desde: "2000-01-01", hasta: "2200-12-31" } }),
        ),
      );
      expect(await lineasDe(cuenta)).toBe(2);
    });

    // ---- un ticket no mezcla ----------------------------------------------------------------------------------------------------

    it("una estadía partida (mismo encuadre, otros períodos) entra al mismo ticket", async () => {
      const cuenta = await abrir();
      valorDe(
        await conPeriodo(
          entrada(cuenta, { periodo: { desde: "2026-12-10", hasta: "2026-12-13" } }),
        ),
      );
      valorDe(
        await conPeriodo(
          entrada(cuenta, { periodo: { desde: "2026-12-13", hasta: "2026-12-15" } }),
        ),
      );
      expect(await lineasDe(cuenta)).toBe(2);
    });

    it("un renglón CON período no entra a un ticket que ya tiene renglones de siempre: TICKET_MIXTO_CON_PERIODO, sin escribir nada (ni consume la posición)", async () => {
      const cuenta = await abrir();
      valorDe(await sinPeriodo(cuenta));
      expect(errorDe(await conPeriodo(entrada(cuenta)))).toBe("TICKET_MIXTO_CON_PERIODO");
      expect(await lineasDe(cuenta)).toBe(1);
      expect(await ultimaPosicion(cuenta)).toBe(1);
    });

    it("encuadres distintos en un mismo ticket: TICKET_MIXTO_CON_PERIODO", async () => {
      const cuenta = await abrir();
      valorDe(await conPeriodo(entrada(cuenta)));
      expect(errorDe(await conPeriodo(entrada(cuenta, { encuadre: LOCACION })))).toBe(
        "TICKET_MIXTO_CON_PERIODO",
      );
      expect(await lineasDe(cuenta)).toBe(1);
    });

    it("un renglón anulado no cuenta para mezclar: anulada la estadía, el ticket vuelve a admitir un renglón de siempre", async () => {
      const cuenta = await abrir();
      const estadia = entrada(cuenta);
      valorDe(await conPeriodo(estadia));
      valorDe(
        await m.casos.anularLinea(e.gerente, {
          cuentaId: cuenta,
          lineaId: estadia.lineaId,
          motivo: "ERROR_DE_CARGA",
        }),
      );
      valorDe(await sinPeriodo(cuenta));
      expect(await lineasDe(cuenta)).toBe(2);
    });

    it("concurrencia: dos altas simultáneas de encuadres distintos en la misma cuenta dejan UNA sola (la otra es mixta)", async () => {
      for (let vuelta = 0; vuelta < 5; vuelta++) {
        const cuenta = await abrir();
        const [a, b] = await Promise.all([
          conPeriodo(entrada(cuenta, { encuadre: HOSPEDAJE })),
          conPeriodo(entrada(cuenta, { encuadre: LOCACION })),
        ]);
        expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
        expect(errorDe(a.ok ? b : a)).toBe("TICKET_MIXTO_CON_PERIODO");
        expect(await lineasDe(cuenta)).toBe(1);
        const encuadres = await m.filas<Fila>(
          "select distinct encuadre from linea_cuenta where cuenta_id = $1",
          [cuenta],
        );
        expect(encuadres).toHaveLength(1);
      }
    });

    // ---- la web no fija período ni encuadre -------------------------------------------------------------------------------------

    it("el caso de uso de siempre (el de la web, el salón y la venta rápida) ignora un período o un encuadre que le cuelen: la línea queda sin marca", async () => {
      const cuenta = await abrir();
      const lineaId = nuevoId();
      const colado = {
        cuentaId: cuenta,
        lineaId,
        productoId: e.producto,
        opcionIds: [],
        cantidad: "1",
        periodo: { desde: "2026-12-10", hasta: "2026-12-13" },
        encuadre: HOSPEDAJE,
      };
      valorDe(await m.casos.agregarLinea(e.gerente, colado as never));
      expect(await fila(lineaId)).toMatchObject({
        periodo_desde: null,
        periodo_hasta: null,
        encuadre: null,
      });
    });

    it("la venta y el cobro en un paso tampoco escriben período ni encuadre", async () => {
      const empresa = await escenarioFacturable(m);
      const caja = await m.cajaAbierta(empresa);
      const lineaId = nuevoId();
      valorDe(
        await m.casos.venderYCobrar(empresa.gerente, {
          claveIdempotencia: `clave-${randomUUID()}`,
          cuentaId: nuevoId(),
          ejemplarId: nuevoId(),
          sucursalId: empresa.sucursal,
          lineas: [
            {
              lineaId,
              productoId: empresa.producto,
              opcionIds: [],
              cantidad: "1",
              periodo: { desde: "2026-12-10", hasta: "2026-12-13" },
              encuadre: HOSPEDAJE,
            } as never,
          ],
          totalEsperado: { moneda: "ARS", monto: "1000.00" },
          cobro: {
            cajaId: caja.cajaId,
            cobros: [
              {
                medioDePagoId: caja.medios["EFECTIVO"] as string,
                cuentaDeCobroId: null,
                importe: { moneda: "ARS", monto: "1000.00" },
              },
            ],
          },
        }),
      );
      expect(await fila(lineaId)).toMatchObject({
        periodo_desde: null,
        periodo_hasta: null,
        encuadre: null,
      });
    });

    it("la aplicación (el rol de las pantallas) solo puede INSERTAR las columnas nuevas, nunca actualizarlas", async () => {
      for (const columna of ["periodo_desde", "periodo_hasta", "encuadre"]) {
        const privilegios = await m.filas<{ puede_insertar: boolean; puede_actualizar: boolean }>(
          "select has_column_privilege('pedernal_app', 'linea_cuenta', $1, 'INSERT') as puede_insertar, has_column_privilege('pedernal_app', 'linea_cuenta', $1, 'UPDATE') as puede_actualizar",
          [columna],
        );
        expect(privilegios[0], columna).toEqual({ puede_insertar: true, puede_actualizar: false });
      }
    });

    // ---- lo que la base impone aun saltándose el código ------------------------------------------------------------------------

    describe("la base (linea_periodo_ck y linea_inmutable)", () => {
      const rechazada = async (
        sentencia: string,
        parametros: unknown[],
        antes: ReadonlyArray<readonly [string, unknown[]]> = [],
      ) => {
        await m.dueno.query("begin");
        try {
          for (const [previa, previaParametros] of antes)
            await m.dueno.query(previa, previaParametros);
          await m.dueno.query(sentencia, parametros);
          return { ok: true as const };
        } catch (error) {
          const x = error as { code?: string; constraint?: string };
          return { ok: false as const, codigo: x.code, restriccion: x.constraint };
        } finally {
          await m.dueno.query("rollback");
        }
      };
      const lineaConPeriodo = async () => {
        const cuenta = await abrir();
        const pedido = entrada(cuenta);
        valorDe(await conPeriodo(pedido));
        return pedido.lineaId;
      };
      const lineaSinPeriodo = async () => {
        const cuenta = await abrir();
        const lineaId = nuevoId();
        valorDe(await sinPeriodo(cuenta, lineaId));
        return lineaId;
      };

      it("período y encuadre van juntos o ninguno; desde <= hasta; dentro del rango; el encuadre solo tiene su forma", async () => {
        const id = await lineaSinPeriodo();
        const intentar = (desde: string | null, hasta: string | null, encuadre: string | null) =>
          rechazada(
            "update linea_cuenta set periodo_desde = $2, periodo_hasta = $3, encuadre = $4 where id = $1",
            [id, desde, hasta, encuadre],
          );
        // Un renglón de siempre solo puede quedar con los tres o sin ninguno: acá se prueba la restricción (el disparador de cambio la ve primero en una línea ya con marca).
        const malos: ReadonlyArray<[string | null, string | null, string | null]> = [
          ["2026-12-10", null, HOSPEDAJE],
          [null, "2026-12-13", HOSPEDAJE],
          ["2026-12-10", "2026-12-13", null],
          [null, null, HOSPEDAJE],
          ["2026-12-13", "2026-12-10", HOSPEDAJE],
          ["1999-12-31", "2026-12-10", HOSPEDAJE],
          ["2026-12-10", "2201-01-01", HOSPEDAJE],
          ["2026-12-10", "2026-12-13", "hospedaje"],
          ["2026-12-10", "2026-12-13", "A".repeat(21)],
          ["2026-12-10", "2026-12-13", ""],
          ["2026-12-10", "infinity", HOSPEDAJE],
        ];
        for (const [desde, hasta, encuadre] of malos) {
          const r = await intentar(desde, hasta, encuadre);
          expect(r.ok, `${desde} ${hasta} ${encuadre}`).toBe(false);
          // El disparador de cambio (línea inmutable) o la restricción: la base nunca lo deja pasar.
          expect(["linea_inmutable", "linea_periodo_ck"]).toContain(r.ok ? "?" : r.restriccion);
        }
      });

      it("la restricción rechaza un alta con una combinación inválida aun para el dueño de la base (INSERT directo)", async () => {
        const origen = await lineaSinPeriodo();
        const alta = (desde: string | null, hasta: string | null, encuadre: string | null) =>
          rechazada(
            `insert into linea_cuenta (id, empresa_id, cuenta_id, posicion, producto_id, descripcion, origen_del_precio, precio_id, precio_base, precio_unitario, cantidad,
                                      unidad_de_venta, paso_de_cantidad, alicuota, creada_por, creada_en, periodo_desde, periodo_hasta, encuadre)
             select gen_random_uuid(), empresa_id, cuenta_id, 2, producto_id, descripcion, origen_del_precio, precio_id, precio_base, precio_unitario, cantidad,
                    unidad_de_venta, paso_de_cantidad, alicuota, creada_por, creada_en, $2::date, $3::date, $4
               from linea_cuenta where id = $1`,
            [origen, desde, hasta, encuadre],
            // La posición tiene que estar reservada en la cuenta para que el disparador de alta llegue a la restricción que se prueba.
            [
              [
                "update cuenta_consumo set ultima_posicion = 2 where id = (select cuenta_id from linea_cuenta where id = $1)",
                [origen],
              ],
            ],
          );
        for (const [desde, hasta, encuadre] of [
          ["2026-12-10", null, HOSPEDAJE],
          ["2026-12-10", "2026-12-13", null],
          [null, null, HOSPEDAJE],
          ["2026-12-13", "2026-12-10", HOSPEDAJE],
          ["1999-12-31", "2026-12-10", HOSPEDAJE],
          ["2026-12-10", "2201-01-01", HOSPEDAJE],
          ["2026-12-10", "2026-12-13", "hospedaje"],
          ["2026-12-10", "2026-12-13", "A".repeat(21)],
        ] as const) {
          const r = await alta(desde, hasta, encuadre);
          expect(r, `${desde} ${hasta} ${encuadre}`).toMatchObject({
            ok: false,
            codigo: "23514",
            restriccion: "linea_periodo_ck",
          });
        }
      });

      it("el período y el encuadre no se editan nunca: ni el dueño de la base (linea_inmutable)", async () => {
        const id = await lineaConPeriodo();
        for (const [columna, valor] of [
          ["periodo_desde", "2026-12-11"],
          ["periodo_hasta", "2026-12-14"],
          ["encuadre", LOCACION],
        ] as const) {
          expect(
            await rechazada(`update linea_cuenta set ${columna} = $2 where id = $1`, [id, valor]),
            columna,
          ).toMatchObject({
            ok: false,
            codigo: "23514",
            restriccion: "linea_inmutable",
          });
        }
        // Ni borrar la marca de una línea que la tiene.
        expect(
          await rechazada(
            "update linea_cuenta set periodo_desde = null, periodo_hasta = null, encuadre = null where id = $1",
            [id],
          ),
        ).toMatchObject({ ok: false, restriccion: "linea_inmutable" });
        // Ni ponérsela a una línea de siempre.
        const sin = await lineaSinPeriodo();
        expect(
          await rechazada(
            "update linea_cuenta set periodo_desde = '2026-12-10', periodo_hasta = '2026-12-13', encuadre = 'HOSPEDAJE' where id = $1",
            [sin],
          ),
        ).toMatchObject({ ok: false, restriccion: "linea_inmutable" });
        expect(await fila(id)).toMatchObject({
          periodo_desde: "2026-12-10",
          periodo_hasta: "2026-12-13",
          encuadre: HOSPEDAJE,
        });
      });

      it("lo único que cambia de una línea con período sigue siendo su estado: anularla funciona y deja la marca como estaba", async () => {
        const cuenta = await abrir();
        const pedido = entrada(cuenta);
        valorDe(await conPeriodo(pedido));
        valorDe(
          await m.casos.anularLinea(e.gerente, {
            cuentaId: cuenta,
            lineaId: pedido.lineaId,
            motivo: "ERROR_DE_CARGA",
          }),
        );
        expect(await fila(pedido.lineaId)).toMatchObject({
          estado: "ANULADA",
          periodo_desde: "2026-12-10",
          periodo_hasta: "2026-12-13",
          encuadre: HOSPEDAJE,
        });
      });

      it("espejo: la forma del encuadre y el rango de fechas de la base son los del dominio (una regla, un lugar)", async () => {
        const definicion = String(
          (
            await m.filas(
              "select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'linea_periodo_ck' and conrelid = 'linea_cuenta'::regclass",
            )
          )[0]?.["d"],
        );
        expect(definicion).toContain(FORMA_DEL_ENCUADRE.source);
        expect(definicion).toContain("2000-01-01");
        expect(definicion).toContain("2200-12-31");
      });
    });

    // ---- aislamiento entre empresas -------------------------------------------------------------------------------------------

    it("aislamiento: el período de una línea de la empresa A no se ve ni se factura desde la empresa B", async () => {
      const cuenta = await abrir();
      const pedido = entrada(cuenta);
      valorDe(await conPeriodo(pedido));
      const otra = await m.escenario();
      const { sql } = await import("kysely");
      const vistoPorB = await m.entorno.ejecutar({ contexto: otra.gerente }, async (tx) => {
        const r =
          await sql<Fila>`select id, periodo_desde, encuadre from linea_cuenta where id = ${pedido.lineaId}`.execute(
            tx.db,
          );
        return ok(r.rows);
      });
      expect(valorDe(vistoPorB)).toEqual([]);
      // Y B no puede agregar renglones a la cuenta de A, con o sin período.
      const ajena = await conPeriodo(entrada(cuenta, {}, otra), otra);
      expect(errorDe(ajena)).toBe("CUENTA_NO_ENCONTRADA");
    });

    // ---- la copia conserva la marca ---------------------------------------------------------------------------------------------

    it("copiar una línea (traslado o división) conserva su período y su encuadre", async () => {
      const origen = await abrir();
      const destino = await abrir();
      const pedido = entrada(origen);
      valorDe(await conPeriodo(pedido));
      // Para copiar a OTRA cuenta con otro encuadre la base no lo impide (la mezcla la ve el alta de Ventas, no la copia), pero la marca viaja.
      const { copiarLineaEnTx, anularLineaEnTx } = await import("../../src/modulos/ventas/publico");
      const nueva = nuevoId();
      valorDe(
        await m.entorno.ejecutar({ contexto: e.gerente, reintentos: 20 }, async (tx) => {
          const an = await anularLineaEnTx(tx, e.gerente, persona(), {
            cuentaId: origen,
            lineaId: pedido.lineaId,
            motivoDelSistema: "TRASLADADA",
          });
          if (!an.ok) return an;
          return copiarLineaEnTx(tx, e.gerente, persona(), {
            lineaOrigenId: pedido.lineaId,
            cuentaDestinoId: destino,
            lineaNuevaId: nueva,
            cantidad: "1",
            modo: "COMPLETA",
          });
        }),
      );
      expect(await fila(nueva)).toMatchObject({
        periodo_desde: "2026-12-10",
        periodo_hasta: "2026-12-13",
        encuadre: HOSPEDAJE,
      });
    });

    // ---- la factura: lectura, período de la factura y no regresión ----------------------------------------------------------------

    describe("facturar (la factura de siempre no cambia)", () => {
      let fe: Awaited<ReturnType<typeof escenarioFacturable>>;
      let entradas: EntradaDeFacturaDeTicket[];
      let casosConEspia: ReturnType<typeof crearCasosDeUsoDeVentas>;

      beforeAll(async () => {
        fe = await escenarioFacturable(m);
        const fila = (
          await m.filas<{ tenant_id: string }>("select tenant_id from empresa where id = $1", [
            fe.empresa,
          ])
        )[0];
        await ajustarPerilla(m.dueno, String(fila?.tenant_id), "facturar_antes_de_cobrar", "1", {
          empresa: fe.empresa,
        });
        entradas = [];
        // El facturador de la composición real ignora el período hasta el PR-2: acá se mira QUÉ recibe el puerto de Ventas (un espía con la misma forma).
        casosConEspia = crearCasosDeUsoDeVentas({
          transacciones: m.entorno,
          reglas: m.reglas,
          facturador: {
            largoMaximoDeLaDescripcion: 200,
            emitirEnTx: (_tx, _contexto, entrada) => {
              // Solo mira lo que recibe: corta con un error propio, así no se crea ninguna factura y la transacción se revierte entera.
              entradas.push(entrada);
              return Promise.resolve(err("CAPTURADO"));
            },
            vigenciaEnTx: () => Promise.resolve(ok([])),
          },
        });
      });

      const cerrada = async (
        renglones: ReadonlyArray<"sin" | Partial<EntradaDeAgregarLineaConPeriodo>>,
      ) => {
        const cuenta = await abrir(fe);
        for (const r of renglones) {
          if (r === "sin") valorDe(await sinPeriodo(cuenta, nuevoId(), fe));
          else valorDe(await conPeriodo(entrada(cuenta, r, fe), fe));
        }
        return valorDe(
          await m.casos.cerrarCuenta(fe.gerente, { cuentaId: cuenta, ejemplarId: nuevoId() }),
        );
      };
      const facturar = (ticketId: string) =>
        // La perilla rige desde que se ajustó: facturar es siempre un instante después (como `fiscal.adelantar()` en las pruebas de facturar).
        casosConEspia.emitirComprobanteDeTicket(
          { ...fe.gerente, ahora: new Date(Date.now() + 60_000) },
          {
            ticketId,
            receptor: receptorConsumidorFinal(),
            condicionDeVenta: ["CONTADO"],
            puntoDeVentaId: fe.pv,
            clave: randomUUID(),
          },
        );
      const escrituras = async () => ({
        punteros: await m.contar(
          "select count(*) as n from documento_de_ticket where empresa_id = $1",
          [fe.empresa],
        ),
        auditoria: (await m.auditoria(fe.empresa, "DOCUMENTO_DE_TICKET_CREADO")).length,
      });

      it("la lectura del ticket para facturar trae el período y el encuadre de cada renglón (y nulos en los de siempre)", async () => {
        const t = await cerrada([
          { periodo: { desde: "2026-12-13", hasta: "2026-12-15" } },
          { periodo: { desde: "2026-12-10", hasta: "2026-12-13" } },
        ]);
        const leido = await m.entorno.ejecutar({ contexto: fe.gerente }, async (tx) =>
          ok(await tx.lecturasDeVentas.ticketParaFacturar(fe.empresa as never, t.ticketId)),
        );
        const renglones = valorDe(leido)?.renglones ?? [];
        expect(renglones.map((r) => [r.periodo?.desde, r.periodo?.hasta, r.encuadre])).toEqual([
          ["2026-12-13", "2026-12-15", HOSPEDAJE],
          ["2026-12-10", "2026-12-13", HOSPEDAJE],
        ]);
        const comun = await cerrada(["sin"]);
        const leidoComun = await m.entorno.ejecutar({ contexto: fe.gerente }, async (tx) =>
          ok(await tx.lecturasDeVentas.ticketParaFacturar(fe.empresa as never, comun.ticketId)),
        );
        expect((valorDe(leidoComun)?.renglones ?? []).map((r) => [r.periodo, r.encuadre])).toEqual([
          [null, null],
        ]);
      });

      it("un ticket de siempre llega al facturador con periodoDeServicio null: la factura de hoy no cambia", async () => {
        const t = await cerrada(["sin", "sin"]);
        const antes = entradas.length;
        expect(await facturar(t.ticketId)).toEqual({
          ok: false,
          error: { error: "FACTURACION_FALLIDA", causa: "CAPTURADO" },
        });
        expect(entradas).toHaveLength(antes + 1);
        const recibida = entradas.at(-1);
        expect(recibida?.periodoDeServicio).toBeNull();
        expect(recibida?.renglones).toHaveLength(2);
        expect(recibida?.totalEsperado).toBe("2000.00");
      });

      it("un ticket con período NO se factura todavía (PERIODO_NO_SOPORTADO): jamás sale como productos; no llama al facturador ni escribe nada", async () => {
        const t = await cerrada([
          { periodo: { desde: "2026-12-13", hasta: "2026-12-15" } },
          { periodo: { desde: "2026-12-10", hasta: "2026-12-13" } },
        ]);
        const antes = { llamadas: entradas.length, ...(await escrituras()) };
        const r = await facturar(t.ticketId);
        expect(r.ok ? "ok" : r.error).toBe("PERIODO_NO_SOPORTADO");
        expect(entradas).toHaveLength(antes.llamadas);
        expect(await escrituras()).toEqual({
          punteros: antes.punteros,
          auditoria: antes.auditoria,
        });
      });

      it("un ticket mixto (con y sin período) no se emite: TICKET_MIXTO_CON_PERIODO, sin llamar al facturador ni escribir nada", async () => {
        // El alta de siempre (la de la web, que no sabe de períodos) puede agregar un renglón común a una cuenta con período: la barrera es la emisión, que falla cerrado.
        const cuenta = await abrir(fe);
        valorDe(await conPeriodo(entrada(cuenta, {}, fe), fe));
        valorDe(await sinPeriodo(cuenta, nuevoId(), fe));
        const t = valorDe(
          await m.casos.cerrarCuenta(fe.gerente, { cuentaId: cuenta, ejemplarId: nuevoId() }),
        );
        const antes = { llamadas: entradas.length, ...(await escrituras()) };
        const r = await facturar(t.ticketId);
        expect(r.ok ? "ok" : r.error).toBe("TICKET_MIXTO_CON_PERIODO");
        expect(entradas).toHaveLength(antes.llamadas);
        expect(await escrituras()).toEqual({
          punteros: antes.punteros,
          auditoria: antes.auditoria,
        });
      });

      it("encuadres distintos en un mismo ticket tampoco se emiten (armado con SQL del dueño: el alta no deja)", async () => {
        const cuenta = await abrir(fe);
        const estadia = entrada(cuenta, {}, fe);
        valorDe(await conPeriodo(estadia, fe));
        await m.dueno.query("begin");
        await m.dueno.query(
          "update cuenta_consumo set ultima_posicion = 2, total_provisorio = 2000 where id = $1",
          [cuenta],
        );
        await m.dueno.query(
          `insert into linea_cuenta (id, empresa_id, cuenta_id, posicion, producto_id, descripcion, origen_del_precio, precio_id, precio_base, precio_unitario, cantidad,
                                    unidad_de_venta, paso_de_cantidad, alicuota, creada_por, creada_en, periodo_desde, periodo_hasta, encuadre)
           select gen_random_uuid(), empresa_id, cuenta_id, 2, producto_id, descripcion, origen_del_precio, precio_id, precio_base, precio_unitario, cantidad,
                  unidad_de_venta, paso_de_cantidad, alicuota, creada_por, creada_en, periodo_desde, periodo_hasta, 'LOCACION'
             from linea_cuenta where id = $1`,
          [estadia.lineaId],
        );
        await m.dueno.query("commit");
        const t = valorDe(
          await m.casos.cerrarCuenta(fe.gerente, { cuentaId: cuenta, ejemplarId: nuevoId() }),
        );
        const antes = { llamadas: entradas.length, ...(await escrituras()) };
        const r = await facturar(t.ticketId);
        expect(r.ok ? "ok" : r.error).toBe("TICKET_MIXTO_CON_PERIODO");
        expect(entradas).toHaveLength(antes.llamadas);
        expect(await escrituras()).toEqual({
          punteros: antes.punteros,
          auditoria: antes.auditoria,
        });
      });
    });
  },
);
