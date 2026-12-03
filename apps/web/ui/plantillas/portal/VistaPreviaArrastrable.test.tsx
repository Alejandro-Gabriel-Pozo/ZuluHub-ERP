import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { camposDeLaCaja } from "./arrastre-de-zonas";
import { VistaPreviaDelPortal } from "./VistaPreviaDelPortal.cliente";
import { armarLaVistaPrevia, type FilaDeSucursal } from "./modelo-de-sucursales-del-portal";

/**
 * Las zonas de la vista previa del portal se mueven y se redimensionan (teclado y estado; el puntero real, contra la app con CSP real, en `test/recorrido/portal-vista-previa-imagen.recorrido.ts`): solo con permiso Y con la
 * imagen guardada a la vista; con el teclado las flechas mueven de a 1 % (Mayúscula de a 5, Alt cambia el tamaño), Ctrl+Z deshace y el cambio llega a los mismos campos que escribe la persona.
 */
const fila = (id: string, nombre: string, x: string, y: string): FilaDeSucursal => ({
  sucursalId: id,
  nombre,
  enLinea: true,
  tarjetaVisible: true,
  tarjetaNombre: "",
  tarjetaTelefono: "",
  tarjetaFoto: "",
  zonaId: null,
  zonaVisible: true,
  zonaX: x,
  zonaY: y,
  zonaAncho: "20",
  zonaAlto: "10",
  subir: "",
  bajar: "",
});
const EXTERNA = "https://res.cloudinary.com/demo/image/upload/v1700000000/portal/fondo.jpg";
// Una imagen que carga de verdad (un píxel), servida como dato de la prueba.
const RUTA = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function Pantalla({
  editable = true,
  guardada = true,
  alCambiar,
}: Readonly<{
  editable?: boolean;
  guardada?: boolean;
  alCambiar?: (id: string, campos: ReturnType<typeof camposDeLaCaja>) => void;
}>) {
  const [filas, setFilas] = useState<readonly FilaDeSucursal[]>([
    fila("s1", "Casa central", "10", "20"),
    fila("s2", "Costa", "60", "50"),
  ]);
  return (
    <>
      <VistaPreviaDelPortal
        titulo="Vista previa"
        variante="B"
        imagen={EXTERNA}
        imagenGuardada={guardada ? { direccion: EXTERNA, ruta: RUTA } : null}
        vista={armarLaVistaPrevia(filas)}
        editable={editable}
        alCambiarZona={(id, caja) => {
          const campos = camposDeLaCaja(caja);
          alCambiar?.(id, campos);
          setFilas((f) => f.map((x) => (x.sucursalId === id ? { ...x, ...campos } : x)));
        }}
      />
      <p data-testid="campos">
        {filas
          .map((f) => `${f.nombre}:${f.zonaX}|${f.zonaY}|${f.zonaAncho}|${f.zonaAlto}`)
          .join(" ")}
      </p>
    </>
  );
}
const campos = () => document.querySelector("[data-testid='campos']")?.textContent ?? "";
const zona = (nombre: string) => page.getByRole("button", { name: new RegExp(`^${nombre}`) });

describe("las zonas de la vista previa", () => {
  it("con permiso y con la imagen guardada a la vista son botones que se enfocan; sin permiso o sin imagen guardada no se pueden mover", async () => {
    const { unmount } = await render(<Pantalla />);
    expect(zona("Casa central").elements()).toHaveLength(1);
    await unmount();
    await render(<Pantalla editable={false} />);
    expect(page.getByRole("button").elements()).toHaveLength(0);
    expect(document.querySelectorAll("[data-pisada]")).toHaveLength(2);
  });

  it("sin la imagen guardada a la vista (lienzo 16/9 sin imagen) quedan solo los números: no hay botones", async () => {
    await render(<Pantalla guardada={false} />);
    expect(page.getByRole("button").elements()).toHaveLength(0);
  });

  it("las flechas mueven de a 1 %, con Mayúscula de a 5, con Alt cambian el tamaño, y los campos se actualizan con coma", async () => {
    await render(<Pantalla />);
    zona("Casa central").element().focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(campos()).toContain("Casa central:11|20|20|10");
    await userEvent.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(campos()).toContain("Casa central:11|25|20|10");
    await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
    expect(campos()).toContain("Casa central:11|25|21|10");
    await userEvent.keyboard("{Alt>}{Shift>}{ArrowDown}{/Shift}{/Alt}");
    expect(campos()).toContain("Casa central:11|25|21|15");
    // La otra zona no se tocó.
    expect(campos()).toContain("Costa:60|50|20|10");
  });

  it("no sale de la imagen: en el borde la flecha no hace nada (y no deja un paso para deshacer de más)", async () => {
    await render(<Pantalla />);
    zona("Casa central").element().focus();
    await userEvent.keyboard("{Shift>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Shift}");
    expect(campos()).toContain("Casa central:0|20|20|10");
  });

  it("Ctrl+Z deshace el último movimiento, paso a paso, y no hace nada cuando no hay qué deshacer", async () => {
    await render(<Pantalla />);
    zona("Casa central").element().focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowDown}");
    expect(campos()).toContain("Casa central:12|21|20|10");
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(campos()).toContain("Casa central:12|20|20|10");
    await userEvent.keyboard("{Control>}z{/Control}");
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(campos()).toContain("Casa central:10|20|20|10");
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(campos()).toContain("Casa central:10|20|20|10");
  });

  it("anuncia a quien no ve la pantalla dónde quedó la zona (nombre y porcentajes, sin palabras nuevas)", async () => {
    await render(<Pantalla />);
    zona("Costa").element().focus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(page.getByRole("status")).toHaveTextContent("Costa 59 %, 50 %");
  });
});
