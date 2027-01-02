# El sitio institucional de una empresa

Estado: SUPUESTOS del orquestador (DEC-DOM-003 y DEC-DOM-004), pendientes del OK del dueño.

## Qué es

La página de inicio de una empresa en su dominio propio: título, texto y las sucursales. Sin reservas ni precios.

## Datos

| Dato                     | Dónde se carga | Reglas                                                                              |
| ------------------------ | -------------- | ----------------------------------------------------------------------------------- |
| Título del sitio         | Sitio          | Obligatorio, una línea, hasta 60.                                                   |
| Título de las sucursales | Sitio          | Opcional, una línea, hasta 60.                                                      |
| Texto                    | Sitio          | Opcional, hasta 1500. Solo texto: sin HTML, y ningún renglón empieza con «+» o «-». |
| Sucursales               | Portal         | Las tarjetas visibles. Una sin teléfono, sin foto y sin carta no se muestra.        |

## Cuándo se ve

Solo si las cuatro cosas se cumplen: el sitio está publicado (nace apagado), la empresa tiene un dominio «Sitio» activo, la empresa opera y tiene el módulo de la vidriera. Si no, la página neutra.

## El dominio

- Es un host distinto del de la carta: un nombre que fue de una carta no se registra como sitio, ni al revés.
- Hay uno vigente por empresa. Lo da de alta el operador en la consola (Dominios, «Sitio»).
- El alta del dominio y del certificado en el hosting es un paso manual que no hace el sistema.
