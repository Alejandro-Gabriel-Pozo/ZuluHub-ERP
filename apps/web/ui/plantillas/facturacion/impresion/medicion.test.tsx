import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { leerLasMedidas } from "./medicion";

/**
 * `leerLasMedidas` en Chromium real (hace falta layout). Previene: medir una tabla sin layout (`display: none` en `@media print`), donde
 * todos los altos dan 0 y el paginador colapsa las hojas en una sola.
 */

async function tablaDeMedicion(estilo: React.CSSProperties): Promise<HTMLElement> {
  const { container } = await render(
    <div style={estilo}>
      <div data-medida="encabezado" style={{ height: 30 }}>
        encabezado
      </div>
      <table>
        <thead>
          <tr>
            <th style={{ height: 20 }}>cabecera</th>
          </tr>
        </thead>
        <tbody>
          <tr data-transporte="">
            <td style={{ height: 18 }}>Transporte</td>
          </tr>
          <tr data-fila="">
            <td style={{ height: 25 }}>uno</td>
          </tr>
          <tr data-fila="">
            <td style={{ height: 25 }}>dos</td>
          </tr>
        </tbody>
      </table>
      <div data-medida="pie" style={{ height: 40 }}>
        pie
      </div>
    </div>,
  );
  return container.firstElementChild as HTMLElement;
}

describe("leerLasMedidas", () => {
  it("con la raíz en display: none devuelve null (no todos los altos en 0)", async () => {
    expect(leerLasMedidas(await tablaDeMedicion({ display: "none" }))).toBeNull();
  });

  it("con un ancestro en display: none también devuelve null", async () => {
    const raiz = await tablaDeMedicion({});
    const abuelo = raiz.parentElement as HTMLElement;
    abuelo.style.display = "none";
    expect(leerLasMedidas(raiz)).toBeNull();
  });
});
