import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Una ventana de Reservas que solo pregunta (sin campos y con `completo` fijo) abre con `proposito="confirmar"`, que lleva el foco al título. Previene: que dos Enter seguidos quiten, den de baja o
 * vinculen (el foco inicial quedaba en el botón que actúa).
 */
const CARPETA = join(__dirname, "../../apps/web/ui/plantillas/reservas");

/** Lo que hace que una ventana pida datos y no solo confirme. */
const CAMPOS = /<(Campo|Selector|Casilla|Grupo|Opciones)/;

const ventanas = readdirSync(CARPETA)
  .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
  .flatMap((f) => {
    const fuente = readFileSync(join(CARPETA, f), "utf8");
    return (fuente.match(/<VentanaDeReservas\b[\s\S]*?<\/VentanaDeReservas>/g) ?? []).map(
      (entera) => ({ f, entera }),
    );
  });

describe("ventanas de Reservas que solo preguntan", () => {
  it("todas abren con el foco en el título", () => {
    const soloPreguntan = ventanas.filter(
      (v) => /\n\s*completo\n/.test(v.entera) && !CAMPOS.test(v.entera),
    );
    expect(soloPreguntan.length).toBeGreaterThanOrEqual(10);
    expect(
      soloPreguntan.filter((v) => !v.entera.includes('proposito="confirmar"')).map((v) => v.f),
    ).toEqual([]);
  });
});
