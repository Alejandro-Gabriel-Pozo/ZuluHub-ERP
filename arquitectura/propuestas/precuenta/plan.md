# Precuenta imprimible y «cuenta mostrada»: plan (nada construido)

## Cómo queda impresa (rollo de 58 mm; ejemplo con datos inventados)

```
         BAR DEL PUERTO
Mesa 7          25/12/2026 21:40
Atiende: Sofía
     No válido como factura
          Reimpresión
--------------------------------
2 Milanesa napolitana  17.000,00
  8.500,00 c/u
1 Promo cena para dos  24.000,00
  Milanesa con papas
  Ensalada mixta
3 Gaseosa 500 ml        7.500,00
  2.500,00 c/u
--------------------------------
Total                  48.500,00
Pagado                 20.000,00
Falta pagar            28.500,00
--------------------------------
     No válido como factura
```

Es la segunda impresión y ya hay un pago parcial. El total de arriba es 2×8.500 + 24.000 + 3×2.500 = 48.500.

## Plan

- **Marca (a):** una por cuenta y origen (PANTALLA, IMPRESION, COBRO), la primera de cada uno. PANTALLA o IMPRESION = mostrada. «Para revisar» = COBRO sin ninguna de las otras + algo anulado.
- **Cada impresión (b):** fila propia, solo inserción: quién, cuándo, total, huella y foto de los renglones. Una clave por clic: el doble clic devuelve la misma; otra impresión posterior es otra fila y sale como «Reimpresión».
- **«La cuenta cambió» (c):** al abrir el cobro se compara la huella (renglones + total) con la última impresión de esa cuenta. Avisa, no traba.
- **Promos y descuentos (d):** las promos SÍ existen (entran como un renglón con sus platos). Descuentos no existen: no se muestra nada.
- **Un solo total (e):** `calcularLasLineas` (la que ya usa el cierre del ticket). Prueba: precuenta = ticket = cobro, con decimales exactos en ARS.
- **Mesa dividida (f):** se puede imprimir toda la mesa o cada parte. «La de cada uno» solo existe si la cuenta está dividida. Hoy un «pago parcial» solo ocurre así: partes ya cobradas. Una cuenta abierta no admite pagos.
- **Permisos (g):** no hace falta ninguno nuevo: `impresiones.imprimir` + `ventas.ver` (y `impresiones.reimprimir` para las siguientes). Los tres roles de fábrica los tienen; no existen roles «mozo» y «caja» separados.
- **Impresión (h):** tipo nuevo PRECUENTA junto a COMANDA, ANULACION y TICKET; impresora de uso TICKET. Amplía una restricción de 0038 (compatible hacia atrás).
- **Límite:** se imprime con el diálogo del navegador, así que el sistema no sabe si salió el papel. La marca se registra al tocar «Imprimir cuenta», aunque la impresora falle; se puede ver en pantalla y reintentar.
- **Migración (j):** 0261, en rama, sin mergear hasta HDN migrado. Su reversión frena si ya hay precuentas.
- **A futuro:** cualquier acción nueva que baje el total (descuento, cambio de precio) tiene que registrar su propio hecho, que el cierre lee.

## Textos nuevos para aprobar (i)

Ya dictados por el dueño: «Imprimir cuenta», «No válido como factura», «La cuenta cambió desde que se imprimió. Imprimila de nuevo antes de cobrar.»
Propuestos: «Reimpresión», «Atiende», «Pagado», «Falta pagar», «c/u», «Toda la mesa», «Ver en pantalla».

## Una pregunta para el dueño

Con la cuenta mostrada, ¿quitar algo por **otro** motivo que no sea corrección de carga o promo sigue pidiendo autorización de gerente o administrador? Supuesto mío: sí. Riesgo: el mozo puede elegir «corrección» para no pedirla; queda en el informe.

## Aprobación del dueño (25/12/2026)

«Sí, si además muestra mesa, fecha y hora, y el total bien destacado. Si no entra en el ancho del papel, el nombre del producto pasa a otra línea: nunca se corta un importe.» Y «Sí a los siete» textos: Reimpresión, Atiende, Pagado, Falta pagar, c/u, Toda la mesa, Ver en pantalla (además de los suyos: «Imprimir cuenta», «No válido como factura», «La cuenta cambió desde que se imprimió. Imprimila de nuevo antes de cobrar.»).

Ajuste al construir: el permiso es `impresiones.imprimir` + `ventas.ver`, también para las reimpresiones.

## Agregado del dueño (25/12/2026, noche)

«Reimpresión» sale solo si la cuenta es la misma. «Y si la cuenta cambió, el papel dice «Reemplaza a la cuenta de las {hora}.», para no confundir los dos.» (hora de Argentina de la cuenta impresa anterior). «Atiende» muestra solo el nombre, nunca el correo, cuando exista el «Nombre para mostrar».
