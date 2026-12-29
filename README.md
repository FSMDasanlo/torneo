# Torneo

Control de torneos deportivos.

## Pozo

Al crear un torneo, selecciona **Pozo** e indica el número de parejas (mínimo 2)
y pistas (mínimo 1). Inscribe todas las parejas fijas y sortea la primera ronda.
Se utilizan como máximo dos parejas por pista; las pistas sobrantes quedan libres.

Registra los juegos de cada partido y resuelve los empates en pista: no se puede
guardar un resultado empatado. El botón indica cuándo se ha guardado cada
resultado y vuelve a permitir guardarlo al modificarlo. Cuando todos los
resultados estén guardados, genera la siguiente ronda o finaliza el torneo.
Los resultados se pueden corregir antes de avanzar; las rondas cerradas quedan
disponibles como historial.

La ganadora sube una pista y la perdedora baja; la ganadora de la pista 1 y la
perdedora de la última permanecen en sus extremos. Si hay parejas esperando,
la primera de la cola entra en la última pista y la perdedora de esa pista pasa
al final de la cola. Esta regla no garantiza el mismo número de descansos para
todas las parejas.

Al finalizar, la clasificación se determina por pista y resultado de la última
ronda: ganadora y perdedora de la pista 1, después las de la pista 2 y así
sucesivamente. Las parejas que descansaron en esa ronda se sitúan a continuación
en orden de cola. Una copia sin resultados conserva la configuración y las
parejas, y permite sortear una nueva primera ronda.

La galería del Pozo permite subir, consultar y eliminar imágenes del torneo.

Para comprobar el Pozo y la galería: `node --test tests\*.test.js`.
