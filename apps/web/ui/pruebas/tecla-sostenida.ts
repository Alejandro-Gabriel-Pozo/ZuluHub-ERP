import { cdp } from "vitest/browser";

/** La espera de los avisos que se confirman tocando otra vez, con margen: antes de eso un toque no cuenta. */
export const pasarLaEsperaDelAviso = () => new Promise<void>((r) => setTimeout(r, 600));

/** Enter apretado como lo manda el navegador: el primer «bajar» y después las repeticiones (`autoRepeat`), 1,2 s en total, sobre lo que tenga el foco. */
export async function sostenerEnter(): Promise<void> {
  const tecla = (type: "keyDown" | "keyUp", autoRepeat: boolean) =>
    (cdp() as unknown as { send: (m: string, p: object) => Promise<unknown> }).send(
      "Input.dispatchKeyEvent",
      { type, autoRepeat, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
    );
  for (let i = 0; i < 12; i += 1) {
    await tecla("keyDown", i > 0);
    await new Promise((r) => setTimeout(r, 100));
  }
  await tecla("keyUp", false);
}
