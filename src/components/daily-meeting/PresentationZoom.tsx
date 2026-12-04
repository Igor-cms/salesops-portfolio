// Controle de tamanho para quando a tela é transmitida (Google Meet).
//
// O problema: na tela do apresentador a leitura é confortável, mas o vídeo
// comprimido do Meet reduz e borra tudo — quem assiste não consegue ler as
// tarefas e os números do dev.
//
// Por que `zoom` e não fonte: as classes do Tailwind usam rem, que é relativo à
// RAIZ do documento, não ao contêiner. Mudar o font-size de uma div não mexeria
// em nada com `text-sm`. As alternativas seriam mexer no html (afeta o app
// inteiro, inclusive menus e diálogos) ou `transform: scale` (quebra o fluxo e
// o scroll). `zoom` escala o conteúdo E o layout, mantendo a rolagem correta, e
// fica contido no bloco da reunião.
//
// A escolha é lembrada por navegador: quem apresenta é sempre a mesma máquina,
// e reajustar o tamanho toda manhã na frente do time é um atrito bobo.

/**
 * Escala fixa da reunião. 145% foi o valor calibrado na transmissão real —
 * legível para quem assiste sem estourar a largura da tela do apresentador.
 *
 * Deliberadamente sem controle na interface: o time apresenta todo dia e o
 * tamanho certo é sempre o mesmo, então um botão só criaria uma decisão a
 * tomar (e a chance de alguém deixar em 80% na véspera). Para mudar, é esta
 * constante.
 */
export const PRESENTATION_ZOOM = 1.45;
