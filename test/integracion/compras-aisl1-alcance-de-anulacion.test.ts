import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { cuitUnico } from "./entorno";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { numeroUnico } from "./unicos";

/**
 * AUD-AISL-1 / COM-07 (DEC-COM-165, 166 y 167, confirmadas el 05/12/2026): quién anula una factura que llega sola y desde qué sucursal se carga. Contra la base real y los casos de uso reales.
 * El alcance parcial de un gerente se simula con `alcances` (la asignación real de un gerente es siempre TODAS: lo parcial es de un rol propio).
 *  - Anula: quien tiene TODAS; con alcance parcial, quien la cargó SI HOY conserva alcance sobre la sucursal de carga (`sucursal_de_carga_id`); sin dato o si se la quitaron, solo TODAS. Fuera de alcance: «no existe».
 *  - Carga: el alcance parcial carga; la sucursal de carga la fija el servidor (una sola sucursal en el alcance; con TODAS o varias, sin dato); alcance vacío no carga.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)(
  "compras: el alcance de sucursal al cargar y anular una factura",
  () => {
    let c: MontajeDeCompras;
    beforeAll(async () => {
      if (base === null) return;
      c = await montarCompras(base);
      c.encenderPerilla("recepcion_separada");
    });
    afterAll(async () => {
      if (base !== null) await c.cerrar();
    });

    const armar = async () => {
      const e: EscenarioDeCompras = await c.escenario();
      valorDe(
        await c.casos.configurarCompras(e.gerente, {
          nivel: "RECEPCION_SEPARADA",
          versionEsperada: 1,
        }),
      );
      const deposito = await c.deposito(e);
      const harina = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
      const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
      valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
      // El segundo gerente de la prueba es el administrador de la empresa: también tiene TODAS y también anula.
      const otroGerente = e.administrador;
      return { e, deposito, harina, proveedor, cuit: cuitUnico(), otroGerente };
    };
    type M = Awaited<ReturnType<typeof armar>>;

    const pedido = (m: M, extra: Record<string, unknown> = {}) => ({
      clave: nuevoId(),
      proveedorId: m.proveedor,
      factura: {
        tipo: "FACTURA_A",
        puntoDeVenta: 5,
        numero: numeroUnico(),
        fecha: "2026-10-10",
        lineas: [
          {
            productoId: m.harina.producto,
            cantidadFacturada: "1000",
            precioNeto: "1",
            alicuota: "21",
          },
        ],
        totalSegunFactura: "1210.00",
        cuitDelProveedor: m.cuit,
      },
      ...extra,
    });
    const cargar = async (m: M, quien: EscenarioDeCompras["gerente"]) =>
      valorDe(await c.casos.registrarFactura(quien, pedido(m))).comprobanteId;
    const anular = (quien: EscenarioDeCompras["gerente"], comprobanteId: string) =>
      c.casos.anularFactura(quien, { comprobanteId, motivo: "Mal cargada" });
    const sucursalDeCarga = async (comprobanteId: string) =>
      (
        await c.filas<{ sucursal_de_carga_id: string | null }>(
          "select sucursal_de_carga_id from comprobante_de_proveedor where id = $1",
          [comprobanteId],
        )
      )[0]?.sucursal_de_carga_id;
    const estado = async (comprobanteId: string) =>
      (
        await c.filas<{ estado: string }>(
          "select estado from comprobante_de_proveedor where id = $1",
          [comprobanteId],
        )
      )[0]?.estado;
    /** Da alcance parcial a la persona del contexto mientras dure `cuerpo` y lo devuelve a su valor. */
    const conAlcance = async <T>(
      quien: EscenarioDeCompras["gerente"],
      sucursales: Parameters<MontajeDeCompras["alcances"]["set"]>[1],
      cuerpo: () => Promise<T>,
    ): Promise<T> => {
      const persona = quien.personaId as string;
      c.alcances.set(persona, sucursales);
      try {
        return await cuerpo();
      } finally {
        c.alcances.delete(persona);
      }
    };
    const NO_EXISTE = { ok: false, error: "COMPROBANTE_NO_ENCONTRADO" };

    it("la sucursal de carga la fija el servidor: una sola sucursal en el alcance se guarda; TODAS o varias, sin dato; y un pedido que trae otra la ignora", async () => {
      const m = await armar();
      const deTodas = await cargar(m, m.e.gerente);
      expect(await sucursalDeCarga(deTodas)).toBeNull();
      const deUna = await conAlcance(m.e.gerente, [m.e.otraSucursal], async () =>
        valorDe(
          // El pedido trae a mano la sucursal de Centro: se ignora, la fija el servidor con el alcance (Norte).
          await c.casos.registrarFactura(
            m.e.gerente,
            pedido(m, { sucursalDeCargaId: m.e.sucursal, sucursalId: m.e.sucursal }),
          ),
        ),
      );
      expect(await sucursalDeCarga(deUna.comprobanteId)).toBe(m.e.otraSucursal);
      const deVarias = await conAlcance(m.e.gerente, [m.e.sucursal, m.e.otraSucursal], () =>
        cargar(m, m.e.gerente),
      );
      expect(await sucursalDeCarga(deVarias)).toBeNull();
    });

    it("carga con alcance parcial, repetir la misma clave no duplica ni cambia nada, y deja quién la registró; con alcance vacío no carga", async () => {
      const m = await armar();
      const mismo = pedido(m);
      const primera = await conAlcance(m.e.gerente, [m.e.sucursal], async () =>
        valorDe(await c.casos.registrarFactura(m.e.gerente, mismo)),
      );
      const repetida = await conAlcance(m.e.gerente, [m.e.otraSucursal], async () =>
        valorDe(await c.casos.registrarFactura(m.e.gerente, mismo)),
      );
      expect(primera.yaExistia).toBe(false);
      expect(repetida).toMatchObject({ comprobanteId: primera.comprobanteId, yaExistia: true });
      expect(await sucursalDeCarga(primera.comprobanteId)).toBe(m.e.sucursal);
      expect(
        await c.contar(
          "select count(*) as n from comprobante_de_proveedor where huella is not null and id = $1",
          [primera.comprobanteId],
        ),
      ).toBe(1);
      const fila = (
        await c.filas<{ registrado_por: string }>(
          "select registrado_por from comprobante_de_proveedor where id = $1",
          [primera.comprobanteId],
        )
      )[0];
      expect(fila?.registrado_por).toBe(m.e.personaDelGerente);
      const sinAlcance = await conAlcance(m.e.gerente, [], () =>
        c.casos.registrarFactura(m.e.gerente, pedido(m)),
      );
      expect(sinAlcance).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
    });

    it("(a) con alcance solo de Norte no anula la que cargó otra persona en Centro: la misma respuesta que un id que no existe", async () => {
      const m = await armar();
      const factura = await conAlcance(m.otroGerente, [m.e.sucursal], () =>
        cargar(m, m.otroGerente),
      );
      const ajeno = await conAlcance(m.e.gerente, [m.e.otraSucursal], () =>
        anular(m.e.gerente, factura),
      );
      expect(ajeno).toEqual(NO_EXISTE);
      const inexistente = await conAlcance(m.e.gerente, [m.e.otraSucursal], () =>
        anular(m.e.gerente, nuevoId()),
      );
      expect(ajeno).toEqual(inexistente);
      expect(await estado(factura)).toBe("REGISTRADO");
    });

    it("(b) quien la cargó con alcance parcial sí la anula, con motivo, quién y cuándo; (c) TODAS anula cualquiera", async () => {
      const m = await armar();
      const propia = await conAlcance(m.e.gerente, [m.e.sucursal], async () => {
        const f = await cargar(m, m.e.gerente);
        return { f, r: await anular(m.e.gerente, f) };
      });
      expect(propia.r).toEqual({ ok: true, valor: { anulada: true } });
      const fila = (
        await c.filas<{ estado: string; anulado_por: string; motivo_de_anulacion: string }>(
          "select estado, anulado_por, motivo_de_anulacion from comprobante_de_proveedor where id = $1",
          [propia.f],
        )
      )[0];
      expect(fila).toMatchObject({
        estado: "ANULADO",
        anulado_por: m.e.personaDelGerente,
        motivo_de_anulacion: "Mal cargada",
      });
      const ajena = await conAlcance(m.otroGerente, [m.e.sucursal], () => cargar(m, m.otroGerente));
      expect(await anular(m.e.gerente, ajena)).toEqual({ ok: true, valor: { anulada: true } });
    });

    it("(c2) si a quien la cargó le quitan el alcance sobre la sucursal de carga, ya no la anula y solo TODAS puede", async () => {
      const m = await armar();
      const factura = await conAlcance(m.e.gerente, [m.e.sucursal], () => cargar(m, m.e.gerente));
      const sinEseAlcance = await conAlcance(m.e.gerente, [m.e.otraSucursal], () =>
        anular(m.e.gerente, factura),
      );
      expect(sinEseAlcance).toEqual(NO_EXISTE);
      const vacio = await conAlcance(m.e.gerente, [], () => anular(m.e.gerente, factura));
      expect(vacio).toEqual(NO_EXISTE);
      expect(await estado(factura)).toBe("REGISTRADO");
      expect(await anular(m.otroGerente, factura)).toEqual({ ok: true, valor: { anulada: true } });
    });

    it("(c5) la que quedó sin sucursal de carga (la cargó alguien con varias sucursales) la anula solo TODAS, aunque la misma persona conserve su alcance", async () => {
      const m = await armar();
      const parcial = [m.e.sucursal, m.e.otraSucursal];
      const factura = await conAlcance(m.e.gerente, parcial, () => cargar(m, m.e.gerente));
      expect(await sucursalDeCarga(factura)).toBeNull();
      const lamisma = await conAlcance(m.e.gerente, parcial, () => anular(m.e.gerente, factura));
      expect(lamisma).toEqual(NO_EXISTE);
      expect(await estado(factura)).toBe("REGISTRADO");
      expect(await anular(m.otroGerente, factura)).toEqual({ ok: true, valor: { anulada: true } });
    });

    it("(d) con recepción en Centro: sin Centro en el alcance, «no existe»; con Centro, pasa el alcance (y el freno de la conciliación viva sigue igual)", async () => {
      const m = await armar();
      const factura = await cargar(m, m.e.gerente);
      const r = valorDe(
        await c.casos.registrarRecepcion(m.e.operador, {
          clave: nuevoId(),
          sucursalId: m.e.sucursal,
          proveedorId: m.proveedor,
          renglones: [
            {
              productoId: m.harina.producto,
              unidadDeCompraId: "KILOGRAMO",
              cantidad: "1",
              precioPor: "UNIDAD",
              unidadDePrecioId: "KILOGRAMO",
              precio: "1000",
            },
          ],
          controles: [],
        }),
      );
      valorDe(
        await c.casos.confirmarRecepcion(m.e.gerente, {
          recepcionId: r.recepcionId,
          depositoId: m.deposito,
        }),
      );
      valorDe(
        await c.casos.conciliarFactura(m.e.gerente, {
          clave: nuevoId(),
          comprobanteId: factura,
          asignaciones: [
            {
              lineaDeFactura: 1,
              recepcionId: r.recepcionId,
              lineaDeRecepcion: 1,
              cantidad: "1000",
            },
          ],
        }),
      );
      const deNorte = await conAlcance(m.otroGerente, [m.e.otraSucursal], () =>
        anular(m.otroGerente, factura),
      );
      expect(deNorte).toEqual(NO_EXISTE);
      const deCentro = await conAlcance(m.otroGerente, [m.e.sucursal], () =>
        anular(m.otroGerente, factura),
      );
      expect(deCentro).toEqual({ ok: false, error: "COMPROBANTE_CONCILIADO" });
    });

    it("(e) anular dos veces a la vez: una anula y la otra ve «ya anulada» sin escribir; la auditoría queda una sola vez", async () => {
      const m = await armar();
      const factura = await cargar(m, m.e.gerente);
      c.armarBarrera(2);
      const [x, y] = await Promise.all([
        anular(m.e.gerente, factura),
        anular(m.otroGerente, factura),
      ]);
      const resultados = [x, y];
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(resultados.filter((r) => !r.ok)).toEqual([
        { ok: false, error: "COMPROBANTE_ANULADO" },
      ]);
      expect(await c.auditoria(m.e.empresa, "FACTURA_ANULADA")).toHaveLength(1);
      c.armarBarrera(1);
    });

    it("(f) aislamiento entre empresas: el gerente de otra empresa no la anula (como si no existiera)", async () => {
      const m = await armar();
      const otra = await armar();
      const factura = await cargar(m, m.e.gerente);
      expect(await anular(otra.e.gerente, factura)).toEqual(NO_EXISTE);
      expect(await estado(factura)).toBe("REGISTRADO");
    });

    it("la sucursal de carga no se cambia después de insertarla (ni el dueño de la fila ni el rol de la aplicación) y su clave obliga a una sucursal de la MISMA empresa", async () => {
      const m = await armar();
      const factura = await conAlcance(m.e.gerente, [m.e.sucursal], () => cargar(m, m.e.gerente));
      await expect(
        c.filas("update comprobante_de_proveedor set sucursal_de_carga_id = $2 where id = $1", [
          factura,
          m.e.otraSucursal,
        ]),
      ).rejects.toThrow(/solo cambian el estado/i);
      expect(await sucursalDeCarga(factura)).toBe(m.e.sucursal);
      const privilegios = (
        await c.filas<{ insertar: boolean; actualizar: boolean }>(
          `select has_column_privilege('pedernal_app', 'public.comprobante_de_proveedor', 'sucursal_de_carga_id', 'INSERT') as insertar,
                has_column_privilege('pedernal_app', 'public.comprobante_de_proveedor', 'sucursal_de_carga_id', 'UPDATE') as actualizar`,
        )
      )[0];
      expect(privilegios).toEqual({ insertar: true, actualizar: false });
      const clave = (
        await c.filas<{ definicion: string }>(
          "select pg_get_constraintdef(oid) as definicion from pg_constraint where conname = 'cp_sucursal_de_carga_fkey'",
        )
      )[0];
      expect(clave?.definicion).toBe(
        "FOREIGN KEY (sucursal_de_carga_id, empresa_id) REFERENCES sucursal(id, empresa_id)",
      );
    });
  },
);
