import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { CATALOGO_DE_PERILLAS } from "../../src/capacidades/planes/perillas";
import { REGLAS_DE_PLATAFORMA } from "../../src/capacidades/permisos/plataforma";
import { crearMemoriaDeLogos } from "../../src/capacidades/activos/memoria-de-logos";
import { direccionDeProducto } from "../../src/capacidades/experiencia/vidriera/direccion";
import { fotoPublicaDelProducto } from "../../src/capacidades/experiencia/vidriera/foto-publica";
import type { ImagenesExternas } from "../../src/puertos/imagenes-externas";
import { ok } from "../../src/primitivas/resultado/resultado";
import { crearLecturaDeDerechosDeUso } from "../../src/adaptadores/postgres/derechos-de-uso";
import { crearLecturaDePlanes, type PlanesDb } from "../../src/modulos/planes/publico";
import { crearCasosDeUsoDeMarcasYPlanes } from "../../src/plataforma/casos-de-uso/marcas-y-planes";
import { deLaMarca } from "../utilidades/alcance-del-host";
import {
  montarCatalogo,
  nombreAlAzarDeProducto,
  nuevoId,
  precioDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";
import { cartaDeBase, cuentaDeImagenDeBase } from "./carta-publica-apoyo";
import { adaptadorReal, MARCA_DEL_HOST, type Catalogo } from "./carta-publica-lectura-apoyo";
import {
  clave,
  comoAdminAhora,
  crearEntornoDeMarcasYPlanes,
  enLaHora,
  exito,
} from "./marcas-y-planes-apoyo";
import type { BaseDePruebas } from "./global";

/**
 * Punto 6 (lectura pública de la foto) y punto 7 (`editarFotoDeProducto`) repetidos con el módulo "vidriera" y la perilla
 * "vidriera_por_qr" encendidos por el camino REAL de la plataforma (`activarModuloDeEmpresa` y `ajustarPerilla`, con el
 * catálogo de verdad: `CATALOGO_DE_MODULOS`/`CATALOGO_DE_PERILLAS`), no por el atajo de SQL que usan las demás pruebas de la
 * carta (`darleLaCartaAlPlan`, `carta-publica-lectura-apoyo.ts`). Confirma que lo que ya se probó con el atajo también anda
 * cuando una empresa llega a ese estado tal como llegaría en producción: plan publicado y asignado al tenant, los dos
 * módulos activados (vidriera exige "catalogo" activo, `MODULO_DE_VIDRIERA.requiere`) y la perilla ajustada.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const FOTO = {
  proveedor: "CLOUDINARY",
  cuenta: "mi-cafe",
  idPublico: "carta/plato",
  version: "1712345680",
  extension: "jpg",
} as const;

describe.skipIf(base === null)(
  "módulo vidriera y perilla vidriera_por_qr por el camino real de la plataforma",
  () => {
    let c: Catalogo;
    let vidriera: ReturnType<typeof adaptadorReal>["vidriera"];
    let publicas: ReturnType<typeof adaptadorReal>["publicas"];
    // El momento de la visita: lo mueve `activarVidrieraPorElCaminoReal` a partir de cuándo rige el plan (H-14a: un alta de plan
    // no puede regir hoy mismo, ver abajo). Arranca en "ahora" y cada escenario lo corre hacia adelante si hace falta.
    let ahoraDeLaVisita = new Date();
    beforeAll(async () => {
      c = await montarCatalogo(base as BaseDePruebas);
      ({ vidriera, publicas } = adaptadorReal(c, () => ahoraDeLaVisita));
    });
    afterAll(async () => {
      await publicas.cerrar();
      await c.cerrar();
    });

    /** Activa, con los CASOS DE USO reales de plataforma (nunca SQL), el plan, los módulos y la perilla para una empresa. */
    const activarVidrieraPorElCaminoReal = async (e: EscenarioDeCatalogo) => {
      const { rows } = await c.dueno.query<{ tenant_id: string }>(
        "select tenant_id from empresa where id = $1",
        [e.empresa],
      );
      const tenantId = rows[0]?.tenant_id as string;
      // `montarCatalogo` arma una base APARTE (`crearBaseAparte`, SERIALIZABLE sin choques con otros archivos): el tenant y la
      // empresa de este escenario viven en `c.propia.base`, no en la `base` global inyectada. Los casos de uso de planes tienen
      // que apuntar a esa misma base, o no van a encontrar ni el tenant ni la empresa (TENANT_NO_ENCONTRADO).
      // `crearEntornoDeMarcasYPlanes` arma sus derechos con un catálogo de PRUEBA fijo (`MODULOS_DE_PRUEBA`/`PERILLAS_DE_PRUEBA`,
      // ver su comentario: "los reales traen un solo módulo disponible y casi ninguna perilla"), sin forma de pasarle el catálogo
      // real: hay que reemplazar `tx.derechos` con `ajustar` para que `activarModuloDeEmpresa`/`ajustarPerilla` lean el techo del
      // plan contra el catálogo de verdad (si no, cualquier módulo real queda "fuera del plan" aunque el plan lo tenga).
      const entornoDePlanes = crearEntornoDeMarcasYPlanes(c.propia.base, 6, (tx) => ({
        ...tx,
        derechos: crearLecturaDeDerechosDeUso(crearLecturaDePlanes(tx.db.withTables<PlanesDb>()), {
          catalogoDeModulos: CATALOGO_DE_MODULOS,
          catalogoDePerillas: CATALOGO_DE_PERILLAS,
        }),
      }));
      const casosDePlanes = crearCasosDeUsoDeMarcasYPlanes({
        transacciones: entornoDePlanes,
        reglas: REGLAS_DE_PLATAFORMA,
        catalogoDeModulos: CATALOGO_DE_MODULOS,
        catalogoDePerillas: CATALOGO_DE_PERILLAS,
      });
      const admin = comoAdminAhora();
      try {
        const { planId } = exito(
          await casosDePlanes.crearPlan(admin, {
            claveDeIdempotencia: clave(),
            codigo: `plan-${e.empresa.slice(0, 8)}`,
          }),
        );
        const { borradorId } = exito(
          await casosDePlanes.guardarBorradorDePlan(admin, {
            claveDeIdempotencia: clave(),
            planId,
            versionEsperada: null,
            nombreComercial: "Con vidriera",
            modulos: ["catalogo", "vidriera"],
            perillas: {},
          }),
        );
        exito(
          await casosDePlanes.publicarVersionDePlan(admin, {
            claveDeIdempotencia: clave(),
            planId,
            motivo: "prueba: activar vidriera por el camino real",
          }),
        );
        // H-14a (política de cambio de plan): una primera asignación (SUBA) no puede regir HOY mismo, exige unos días de
        // anticipación. Se intenta con "ahora"; si la política la rechaza, se reintenta con la primera fecha que sí vale
        // (la que devuelve el propio error) y se mueve el reloj de las visitas de la prueba a esa fecha, para que la
        // lectura pública (punto 6) vea el plan ya vigente.
        const intento = await casosDePlanes.asignarPlan(admin, {
          claveDeIdempotencia: clave(),
          tenantId,
          versionDePlanId: borradorId,
          vigenteDesde: ahoraDeLaVisita,
          motivo: "prueba: activar vidriera por el camino real",
          numeroEsperado: null,
          reemplazaProgramada: false,
        });
        if (!intento.ok) {
          const error = intento.error as unknown;
          if (
            typeof error !== "object" ||
            error === null ||
            (error as { codigo?: unknown }).codigo !== "ANTICIPACION_INSUFICIENTE"
          ) {
            exito(intento);
          }
          const primeraFechaValida = (error as { primeraFechaValida: string }).primeraFechaValida;
          ahoraDeLaVisita = new Date(`${primeraFechaValida}T12:00:00Z`);
          exito(
            await casosDePlanes.asignarPlan(admin, {
              claveDeIdempotencia: clave(),
              tenantId,
              versionDePlanId: borradorId,
              vigenteDesde: ahoraDeLaVisita,
              motivo: "prueba: activar vidriera por el camino real",
              numeroEsperado: null,
              reemplazaProgramada: false,
            }),
          );
        }
        // El plan recién asignado rige desde `ahoraDeLaVisita`, no desde el reloj real: para que `activarModuloDeEmpresa` lo vea
        // vigente (lee el plan de HOY según `contexto.ahora`) y no rechace con MODULO_FUERA_DEL_PLAN, el contexto de estos pasos
        // tiene que mirar esa misma fecha, no la de `comoAdminAhora()`.
        const admin_enLaFechaDeVigencia = enLaHora(ahoraDeLaVisita);
        // "vidriera" exige "catalogo" activo (MODULO_DE_VIDRIERA.requiere): se activa primero.
        exito(
          await casosDePlanes.activarModuloDeEmpresa(admin_enLaFechaDeVigencia, {
            claveDeIdempotencia: clave(),
            empresaId: e.empresa,
            modulo: "catalogo",
          }),
        );
        exito(
          await casosDePlanes.activarModuloDeEmpresa(admin_enLaFechaDeVigencia, {
            claveDeIdempotencia: clave(),
            empresaId: e.empresa,
            modulo: "vidriera",
          }),
        );
        exito(
          await casosDePlanes.ajustarPerilla(admin_enLaFechaDeVigencia, {
            claveDeIdempotencia: clave(),
            tenantId,
            empresaId: e.empresa,
            perilla: "vidriera_por_qr",
            valor: { tipo: "INTERRUPTOR", encendida: true },
            vigenteDesde: ahoraDeLaVisita,
            motivo: "prueba: activar vidriera por el camino real",
            numeroEsperado: null,
            reemplazaProgramada: false,
          }),
        );
      } finally {
        await entornoDePlanes.cerrar();
      }
      return tenantId;
    };

    /** Una empresa con su carta y su foto, con el módulo y la perilla encendidos por el camino real. */
    const empresaConCartaPorElCaminoReal = async () => {
      const e = await c.escenario();
      await activarVidrieraPorElCaminoReal(e);

      const productoId = nuevoId();
      valorDe(
        await c.casos.crearProducto(e.gerente, {
          id: productoId,
          claseDeUso: "VENDIBLE",
          nombre: nombreAlAzarDeProducto(),
          unidadBaseId: "UNIDAD",
          alicuota: "21",
        }),
      );
      const seccion = crypto.randomUUID();
      await c.dueno.query(
        "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden, activa) values ($1, $2, 'Platos', 'platos', 0, true)",
        [seccion, e.empresa],
      );
      await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
        productoId,
        seccion,
      ]);
      await precioDeBase(c.dueno, {
        empresa: e.empresa,
        producto: productoId,
        precio: "1500",
        desde: "2026-10-01T00:00:00Z",
      });
      const carta = await cartaDeBase(c.dueno, e.empresa, e.sucursal);
      await cuentaDeImagenDeBase(c.dueno, e.empresa, e.personaDelGerente, FOTO.cuenta);
      await c.dueno.query(
        `update producto set foto_proveedor = $2, foto_cuenta = $3, foto_id_publico = $4, foto_version = $5, foto_extension = $6 where id = $1`,
        [productoId, ...Object.values(FOTO)],
      );
      const { rows: nombres } = await c.dueno.query<{ nombre: string }>(
        "select nombre from producto where id = $1",
        [productoId],
      );
      const segmento = direccionDeProducto(carta.id, {
        productoId,
        nombre: nombres[0]?.nombre as string,
      }).segmento;
      return { ...e, productoId, carta, segmento };
    };

    it("punto 6: con el módulo y la perilla encendidos por los casos de uso reales, la foto se sirve igual que con el atajo de SQL", async () => {
      const m = await empresaConCartaPorElCaminoReal();
      const traerImagenDelPortal = vi.fn<ImagenesExternas["traerImagenDelPortal"]>(() =>
        Promise.resolve(ok(new Uint8Array([7, 7, 7]))),
      );
      const bytes = await fotoPublicaDelProducto(
        {
          vidriera,
          traedor: { traerImagenDelPortal },
          memoria: crearMemoriaDeLogos(() => Date.now()),
        },
        deLaMarca(MARCA_DEL_HOST),
        m.carta.codigo,
        m.segmento,
        `${FOTO.version}.webp`,
      );
      expect(bytes).toEqual(new Uint8Array([7, 7, 7]));
      expect(traerImagenDelPortal).toHaveBeenCalledTimes(1);
    });

    it("punto 7: editarFotoDeProducto no depende del módulo ni de la perilla (la carta pública sí, el caso de uso de escritura no)", async () => {
      const m = await empresaConCartaPorElCaminoReal();
      const otraFoto = { ...FOTO, idPublico: "carta/plato-2" };
      // Los UPDATE por SQL del escenario (sección, foto inicial) ya movieron la columna `version` del producto: se lee la
      // real en vez de asumir 1 (no es parte de lo que prueba este punto, solo preparación del escenario).
      const { rows: previa } = await c.dueno.query<{ version: number }>(
        "select version from producto where id = $1",
        [m.productoId],
      );
      const versionPrevia = previa[0]?.version as number;
      const editado = valorDe(
        await c.casos.editarFotoDeProducto(m.gerente, {
          productoId: m.productoId,
          versionEsperada: versionPrevia,
          foto: otraFoto,
        }),
      );
      expect(editado.version).toBe(versionPrevia + 1);
      const { rows } = await c.dueno.query<{ foto_id_publico: string | null }>(
        "select foto_id_publico from producto where id = $1",
        [m.productoId],
      );
      expect(rows[0]?.foto_id_publico).toBe(otraFoto.idPublico);
    });
  },
);
