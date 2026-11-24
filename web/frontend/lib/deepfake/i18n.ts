// Localised copy for the Media Check (deepfake) surface.
// Keys mirror the strings previously hardcoded in the verification components.

import type { Caption, Certainty, Modality, Verdict } from "./types";

type CaptionSource = Caption["source"];

export type MediaLang = "en" | "pt" | "es" | "ar" | "tr";

export interface MediaCheckCopy {
  heading: string;
  subtitleWithAudio: string;
  subtitleNoAudio: string;
  subtitleImageOnly: string;
  uploadMedia: string;
  uploadImage: string;
  urlPlaceholder: string;
  urlPlaceholderImageOnly: string;
  urlAriaLabel: string;
  check: string;
  checking: string;
  cancel: string;
  cancelled: string;
  clear: string;
  badUrl: string;
  sizeLimit: (kind: string, mb: number) => string;
  checkPageMedia: (count: number) => string;
  why: string;
  posterWarning: string;
  redirectWarning: (to: string, from: string) => string;
  showImage: string;
  imageFrom: (host: string) => string;
  analysedThumbAlt: string;
  checkedFrom: (via: string, host: string) => string;
  viewImage: string;
  media: string;
  alternatives: (count: number) => string;
  detectorUnavailable: string;
  syntheticSuffix: string;
  hunchLabel: string;
  hunchReal: string;
  hunchSuspicious: string;
  hunchSkip: string;
  hunchComparison: (hunch: string, verdict: string) => string;
  privacyNote: string;
  transparentUnsupported: string;
  
  reverseHeading: string;
  reverseBody: string;
  reverseDisclosure: string;
  reverseOfflinePre: string;
  reverseOfflineLink: string;
  reverseOfflinePost: string;
  provenanceLoading: string;
  provenanceHeading: string;
  provenanceExactHeading: string;
  provenanceSimilarHeading: string;
  provenanceSimilarNote: string;
  provenanceNone: string;
  provenanceWhereNotWhen: string;
  provenanceDisclosure: string;
  provenanceCompareGuidance: string;
  discrepancyPageSays: string;
  discrepancyLooksLike: string;
  discrepancyAlsoAbout: string;
  discrepancyPromptYear: string;
  discrepancyPromptPlace: string;
  captionHeading: string;
  captionSource: Record<CaptionSource, string>;
  captionChecking: string;
  captionFailed: string;
  captionOutOfScope: string;
  captionSomethingElse: string;
  disclaimerTitle: string;
  disclaimerBody: string;
  verdicts: Record<Verdict, { title: string; blurb: string }>;
  certainty: Record<Certainty, string>;
  modality: Record<Modality, string>;
}

const en: MediaCheckCopy = {
  heading: "MEDIA CHECK",
  subtitleWithAudio:
    "Check whether an image, video or audio clip looks synthetic — paste a direct link, a page, or upload a file.",
  subtitleNoAudio:
    "Check whether an image or video looks synthetic — paste a direct link, a page, or upload a file.",
  subtitleImageOnly:
    "Check whether an image looks synthetic — paste a direct link, a page, or upload a file.",
  uploadMedia: "Upload media",
  uploadImage: "Upload image",
  urlPlaceholder: "Paste a link to an image, video, or a page",
  urlPlaceholderImageOnly: "Paste a link to an image or a page",
  urlAriaLabel: "Media or page URL",
  check: "Check",
  checking: "Checking…",
  cancel: "Cancel",
  cancelled: "Verification cancelled.",
  clear: "Clear",
  badUrl: "Enter a full URL starting with http:// or https://",
  sizeLimit: (kind, mb) => `${kind} must be under ${mb} MB`,
  checkPageMedia: (count) => `Check ${count} media item${count > 1 ? "s" : ""} on this page`,
  why: "Why?",
  posterWarning:
    "This is the page's preview image, not the video. The video itself has not been checked.",
  redirectWarning: (to, from) =>
    `That link redirected to ${to}. You entered ${from}. The result below is about the site it landed on, which may have nothing to do with the one you meant.`,
  showImage: "Show image",
  imageFrom: (host) => `Image from ${host}`,
  analysedThumbAlt: "The media this verdict describes",
  checkedFrom: (via, host) => `Checked the ${via} from ${host} — `,
  viewImage: "view image",
  media: "media",
  alternatives: (count) => `Check a different item on this page (${count})`,
  detectorUnavailable: "Detector unavailable",
  syntheticSuffix: "synthetic",
  hunchLabel: "Your hunch? (optional)",
  hunchReal: "Looks real",
  hunchSuspicious: "Looks suspicious",
  hunchSkip: "Skip",
  hunchComparison: (hunch, verdict) => `Your hunch: ${hunch}. Referee's call: ${verdict}.`,
  privacyNote:
    "We record anonymous usage of this tool. Images and links are never stored.",
  transparentUnsupported:
    "This image has a transparent background, and the detector is unreliable on those — the same picture on a solid background can score very differently. Save it with a white background and check again.",
  
  reverseHeading: "Where else has this image appeared?",
  reverseBody:
    "A real photograph reused with a false caption is the commonest kind of misleading image, and nothing here can detect it. Finding where the picture appeared before usually settles it.",
  reverseDisclosure: "Opening a search sends the image address to that company.",
  reverseOfflinePre: "Reverse search needs an image that is online. For a file on your computer, open ",
  reverseOfflineLink: "Google Lens",
  reverseOfflinePost: " and drag the image in.",
  provenanceLoading: "Looking for other places this image appears…",
  provenanceHeading: "Also appears on",
  provenanceExactHeading: "The same image appears on",
  provenanceSimilarHeading: "Visually similar images appear on",
  provenanceSimilarNote:
    "These are not necessarily the same photograph. Google matched them by appearance.",
  provenanceNone:
    "No other public pages with this image were found. That is not evidence either way; many images are simply not indexed.",
  provenanceWhereNotWhen:
    "This shows where the image appears, not when it first appeared. An image published years ago under a different caption looks exactly like one published today.",
  provenanceDisclosure: "To find these, the image is sent to Google.",
  provenanceCompareGuidance:
    "Compare what this page says about the image with where else it appears. A photograph can be entirely real and still be used to illustrate the wrong event.",
  discrepancyPageSays: "The page says",
  discrepancyLooksLike: "The image looks like",
  discrepancyAlsoAbout: "It also appears on pages about",
  discrepancyPromptYear:
    "The date on this page does not appear anywhere else this image was found. Worth checking which is right.",
  discrepancyPromptPlace:
    "The places named on this page do not appear anywhere else this image was found. Worth checking which is right.",
  captionHeading: "What the page says about this image",
  captionSource: {
    "figure caption": "from the figure caption",
    "image description": "from the image description",
    "page summary": "from the page summary",
    "page headline": "from the page headline",
  },
  captionChecking: "Checking what the page says…",
  captionFailed: "The caption could not be checked.",
  captionOutOfScope: "The claim checker only reviews climate claims, and this caption is not one.",
  captionSomethingElse: "Check something else",
  disclaimerTitle: "What this can and can't tell you.",
  disclaimerBody:
    "Scores are probabilistic, not proof. Screenshots and re-compressed images lose the traces these models look for. This checks how an image was made, not whether it is true, and it cannot tell misinformation from disinformation — the difference between them is intent, which no detector can measure.",
  verdicts: {
    authentic: {
      title: "No AI signature found",
      blurb: "No synthetic signals found. This is not proof the media is real.",
    },
    uncertain: { title: "Inconclusive", blurb: "Weak signals either way — treat as unverified." },
    suspect: {
      title: "Likely synthetic",
      blurb: "Several indicators point to generated or altered media.",
    },
    manipulated: {
      title: "Strong synthetic signals",
      blurb: "Strong indicators of AI generation or face replacement.",
    },
    unavailable: {
      title: "Detector unavailable",
      blurb: "No detection model ran. Nothing here is a measurement.",
    },
  },
  certainty: {
    none: "not measured",
    low: "low certainty",
    moderate: "moderate certainty",
    high: "high certainty",
  },
  modality: { image: "image", video: "video", audio: "audio" },
};

const pt: MediaCheckCopy = {
  heading: "VERIFICAÇÃO DE MÍDIA",
  subtitleWithAudio:
    "Verifique se uma imagem, vídeo ou áudio parece sintético — cole um link direto, uma página, ou envie um arquivo.",
  subtitleNoAudio:
    "Verifique se uma imagem ou vídeo parece sintético — cole um link direto, uma página, ou envie um arquivo.",
  subtitleImageOnly:
    "Verifique se uma imagem parece sintética — cole um link direto, uma página, ou envie um arquivo.",
  uploadMedia: "Enviar mídia",
  uploadImage: "Enviar imagem",
  urlPlaceholder: "Cole um link de imagem, vídeo ou página",
  urlPlaceholderImageOnly: "Cole um link de imagem ou página",
  urlAriaLabel: "URL da mídia ou da página",
  check: "Verificar",
  checking: "Verificando…",
  cancel: "Cancelar",
  cancelled: "Verificação cancelada.",
  clear: "Limpar",
  badUrl: "Insira uma URL completa começando com http:// ou https://",
  sizeLimit: (kind, mb) => `${kind} deve ter menos de ${mb} MB`,
  checkPageMedia: (count) =>
    `Verificar ${count} ${count > 1 ? "itens de mídia" : "item de mídia"} desta página`,
  why: "Por quê?",
  posterWarning:
    "Esta é a imagem de pré-visualização da página, não o vídeo. O vídeo em si não foi verificado.",
  redirectWarning: (to, from) =>
    `Esse link redirecionou para ${to}. Você digitou ${from}. O resultado abaixo é sobre o site de destino, que pode não ter nenhuma relação com o que você queria.`,
  showImage: "Mostrar imagem",
  imageFrom: (host) => `Imagem de ${host}`,
  analysedThumbAlt: "A mídia descrita por este resultado",
  checkedFrom: (via, host) => `Verificamos ${via} de ${host} — `,
  viewImage: "ver imagem",
  media: "a mídia",
  alternatives: (count) => `Verificar outro item desta página (${count})`,
  detectorUnavailable: "Detector indisponível",
  syntheticSuffix: "sintético",
  hunchLabel: "Seu palpite? (opcional)",
  hunchReal: "Parece real",
  hunchSuspicious: "Parece suspeito",
  hunchSkip: "Pular",
  hunchComparison: (hunch, verdict) => `Seu palpite: ${hunch}. Decisão do árbitro: ${verdict}.`,
  privacyNote:
    "Registramos o uso anônimo desta ferramenta. Imagens e links nunca são armazenados.",
  transparentUnsupported:
    "Esta imagem tem fundo transparente, e o detector não é confiável nesses casos — a mesma imagem sobre um fundo sólido pode receber uma pontuação bem diferente. Salve-a com fundo branco e verifique novamente.",
  
  reverseHeading: "Onde mais esta imagem já apareceu?",
  reverseBody:
    "Uma fotografia real reutilizada com uma legenda falsa é o tipo mais comum de imagem enganosa, e nada aqui consegue detectá-la. Descobrir onde a imagem apareceu antes geralmente resolve a questão.",
  reverseDisclosure: "Abrir uma busca envia o endereço da imagem para essa empresa.",
  reverseOfflinePre: "A busca reversa precisa de uma imagem que esteja online. Para um arquivo no seu computador, abra o ",
  reverseOfflineLink: "Google Lens",
  reverseOfflinePost: " e arraste a imagem para lá.",
  provenanceLoading: "Procurando outros lugares onde esta imagem aparece…",
  provenanceHeading: "Também aparece em",
  provenanceExactHeading: "A mesma imagem aparece em",
  provenanceSimilarHeading: "Imagens visualmente semelhantes aparecem em",
  provenanceSimilarNote:
    "Estas não são necessariamente a mesma fotografia. O Google as associou pela aparência.",
  provenanceNone:
    "Nenhuma outra página pública com esta imagem foi encontrada. Isso não é prova em nenhuma direção; muitas imagens simplesmente não estão indexadas.",
  provenanceWhereNotWhen:
    "Isto mostra onde a imagem aparece, não quando apareceu pela primeira vez. Uma imagem publicada há anos com outra legenda é idêntica a uma publicada hoje.",
  provenanceDisclosure: "Para encontrá-los, a imagem é enviada ao Google.",
  provenanceCompareGuidance:
    "Compare o que esta página diz sobre a imagem com os outros lugares onde ela aparece. Uma fotografia pode ser completamente real e ainda assim ser usada para ilustrar o evento errado.",
  discrepancyPageSays: "A página diz",
  discrepancyLooksLike: "A imagem parece ser",
  discrepancyAlsoAbout: "Também aparece em páginas sobre",
  discrepancyPromptYear:
    "A data nesta página não aparece em nenhum outro lugar onde esta imagem foi encontrada. Vale a pena verificar qual está certa.",
  discrepancyPromptPlace:
    "Os lugares citados nesta página não aparecem em nenhum outro lugar onde esta imagem foi encontrada. Vale a pena verificar qual está certo.",
  captionHeading: "O que a página diz sobre esta imagem",
  captionSource: {
    "figure caption": "da legenda da figura",
    "image description": "da descrição da imagem",
    "page summary": "do resumo da página",
    "page headline": "do título da página",
  },
  captionChecking: "Verificando o que a página diz…",
  captionFailed: "Não foi possível verificar a legenda.",
  captionOutOfScope: "O verificador só analisa afirmações sobre o clima, e esta legenda não é uma delas.",
  captionSomethingElse: "Verificar outra coisa",
  disclaimerTitle: "O que isto pode e não pode dizer.",
  disclaimerBody:
    "As pontuações são probabilísticas, não provas. Capturas de tela e imagens recomprimidas perdem os vestígios que estes modelos procuram. Isto verifica como a imagem foi feita, não se ela é verdadeira, e não consegue distinguir desinformação de má informação — a diferença entre elas é a intenção, que nenhum detector consegue medir.",
  verdicts: {
    authentic: {
      title: "Nenhuma assinatura de IA encontrada",
      blurb: "Nenhum sinal sintético encontrado. Isto não prova que a mídia seja real.",
    },
    uncertain: {
      title: "Inconclusivo",
      blurb: "Sinais fracos em ambas as direções — considere não verificado.",
    },
    suspect: {
      title: "Provavelmente sintético",
      blurb: "Vários indicadores apontam para mídia gerada ou alterada.",
    },
    manipulated: {
      title: "Fortes sinais sintéticos",
      blurb: "Fortes indícios de geração por IA ou substituição de rosto.",
    },
    unavailable: {
      title: "Detector indisponível",
      blurb: "Nenhum modelo de detecção foi executado. Nada aqui é uma medição.",
    },
  },
  certainty: {
    none: "não medido",
    low: "baixa certeza",
    moderate: "certeza moderada",
    high: "alta certeza",
  },
  modality: { image: "imagem", video: "vídeo", audio: "áudio" },
};

const es: MediaCheckCopy = {
  heading: "VERIFICACIÓN DE MEDIOS",
  subtitleWithAudio:
    "Comprueba si una imagen, vídeo o audio parece sintético — pega un enlace directo, una página, o sube un archivo.",
  subtitleNoAudio:
    "Comprueba si una imagen o vídeo parece sintético — pega un enlace directo, una página, o sube un archivo.",
  subtitleImageOnly:
    "Comprueba si una imagen parece sintética — pega un enlace directo, una página, o sube un archivo.",
  uploadMedia: "Subir medio",
  uploadImage: "Subir imagen",
  urlPlaceholder: "Pega un enlace de imagen, vídeo o página",
  urlPlaceholderImageOnly: "Pega un enlace de imagen o página",
  urlAriaLabel: "URL del medio o de la página",
  check: "Verificar",
  checking: "Verificando…",
  cancel: "Cancelar",
  cancelled: "Verificación cancelada.",
  clear: "Limpiar",
  badUrl: "Introduce una URL completa que empiece con http:// o https://",
  sizeLimit: (kind, mb) => `${kind} debe pesar menos de ${mb} MB`,
  checkPageMedia: (count) =>
    `Verificar ${count} ${count > 1 ? "elementos" : "elemento"} de esta página`,
  why: "¿Por qué?",
  posterWarning:
    "Esta es la imagen de vista previa de la página, no el vídeo. El vídeo en sí no ha sido verificado.",
  redirectWarning: (to, from) =>
    `Ese enlace redirigió a ${to}. Escribiste ${from}. El resultado de abajo es sobre el sitio al que llegó, que puede no tener nada que ver con el que querías.`,
  showImage: "Mostrar imagen",
  imageFrom: (host) => `Imagen de ${host}`,
  analysedThumbAlt: "El medio que describe este resultado",
  checkedFrom: (via, host) => `Verificamos ${via} de ${host} — `,
  viewImage: "ver imagen",
  media: "el medio",
  alternatives: (count) => `Verificar otro elemento de esta página (${count})`,
  detectorUnavailable: "Detector no disponible",
  syntheticSuffix: "sintético",
  hunchLabel: "¿Tu corazonada? (opcional)",
  hunchReal: "Parece real",
  hunchSuspicious: "Parece sospechoso",
  hunchSkip: "Omitir",
  hunchComparison: (hunch, verdict) => `Tu corazonada: ${hunch}. Decisión del árbitro: ${verdict}.`,
  privacyNote:
    "Registramos el uso anónimo de esta herramienta. Las imágenes y los enlaces nunca se almacenan.",
  transparentUnsupported:
    "Esta imagen tiene un fondo transparente, y el detector no es fiable en esos casos — la misma imagen sobre un fondo sólido puede obtener una puntuación muy distinta. Guárdala con fondo blanco y verifícala de nuevo.",
  
  reverseHeading: "¿Dónde más ha aparecido esta imagen?",
  reverseBody:
    "Una fotografía real reutilizada con un pie de foto falso es el tipo más común de imagen engañosa, y nada aquí puede detectarla. Encontrar dónde apareció antes la imagen suele resolver la cuestión.",
  reverseDisclosure: "Abrir una búsqueda envía la dirección de la imagen a esa empresa.",
  reverseOfflinePre: "La búsqueda inversa necesita una imagen que esté en línea. Para un archivo en tu ordenador, abre ",
  reverseOfflineLink: "Google Lens",
  reverseOfflinePost: " y arrastra la imagen allí.",
  provenanceLoading: "Buscando otros lugares donde aparece esta imagen…",
  provenanceHeading: "También aparece en",
  provenanceExactHeading: "La misma imagen aparece en",
  provenanceSimilarHeading: "Aparecen imágenes visualmente similares en",
  provenanceSimilarNote:
    "Estas no son necesariamente la misma fotografía. Google las asoció por su apariencia.",
  provenanceNone:
    "No se encontraron otras páginas públicas con esta imagen. Eso no es prueba en ningún sentido; muchas imágenes simplemente no están indexadas.",
  provenanceWhereNotWhen:
    "Esto muestra dónde aparece la imagen, no cuándo apareció por primera vez. Una imagen publicada hace años con otro pie de foto se ve igual que una publicada hoy.",
  provenanceDisclosure: "Para encontrarlas, la imagen se envía a Google.",
  provenanceCompareGuidance:
    "Compare lo que esta página dice sobre la imagen con los otros lugares donde aparece. Una fotografía puede ser completamente real y aun así usarse para ilustrar el evento equivocado.",
  discrepancyPageSays: "La página dice",
  discrepancyLooksLike: "La imagen parece ser",
  discrepancyAlsoAbout: "También aparece en páginas sobre",
  discrepancyPromptYear:
    "La fecha de esta página no aparece en ningún otro lugar donde se encontró esta imagen. Vale la pena comprobar cuál es la correcta.",
  discrepancyPromptPlace:
    "Los lugares mencionados en esta página no aparecen en ningún otro lugar donde se encontró esta imagen. Vale la pena comprobar cuál es el correcto.",
  captionHeading: "Lo que la página dice sobre esta imagen",
  captionSource: {
    "figure caption": "del pie de figura",
    "image description": "de la descripción de la imagen",
    "page summary": "del resumen de la página",
    "page headline": "del titular de la página",
  },
  captionChecking: "Verificando lo que dice la página…",
  captionFailed: "No se pudo verificar el pie de foto.",
  captionOutOfScope: "El verificador solo revisa afirmaciones climáticas, y este pie de foto no lo es.",
  captionSomethingElse: "Verificar otra cosa",
  disclaimerTitle: "Qué puede y qué no puede decirte.",
  disclaimerBody:
    "Las puntuaciones son probabilísticas, no pruebas. Las capturas de pantalla y las imágenes recomprimidas pierden los rastros que estos modelos buscan. Esto comprueba cómo se creó la imagen, no si es cierta, y no puede distinguir la desinformación accidental de la deliberada — la diferencia es la intención, que ningún detector puede medir.",
  verdicts: {
    authentic: {
      title: "No se encontró firma de IA",
      blurb: "No se encontraron señales sintéticas. Esto no prueba que el medio sea real.",
    },
    uncertain: {
      title: "No concluyente",
      blurb: "Señales débiles en ambos sentidos — trátalo como no verificado.",
    },
    suspect: {
      title: "Probablemente sintético",
      blurb: "Varios indicadores apuntan a un medio generado o alterado.",
    },
    manipulated: {
      title: "Fuertes señales sintéticas",
      blurb: "Fuertes indicios de generación por IA o sustitución de rostro.",
    },
    unavailable: {
      title: "Detector no disponible",
      blurb: "No se ejecutó ningún modelo de detección. Nada aquí es una medición.",
    },
  },
  certainty: {
    none: "no medido",
    low: "certeza baja",
    moderate: "certeza moderada",
    high: "certeza alta",
  },
  modality: { image: "imagen", video: "vídeo", audio: "audio" },
};

const ar: MediaCheckCopy = {
  heading: "فحص الوسائط",
  subtitleWithAudio:
    "تحقق مما إذا كانت الصورة أو الفيديو أو المقطع الصوتي يبدو اصطناعيًا — الصق رابطًا مباشرًا أو صفحة أو حمّل ملفًا.",
  subtitleNoAudio:
    "تحقق مما إذا كانت الصورة أو الفيديو يبدو اصطناعيًا — الصق رابطًا مباشرًا أو صفحة أو حمّل ملفًا.",
  subtitleImageOnly:
    "تحقق مما إذا كانت الصورة تبدو اصطناعية — الصق رابطًا مباشرًا أو صفحة أو حمّل ملفًا.",
  uploadMedia: "تحميل الوسائط",
  uploadImage: "تحميل صورة",
  urlPlaceholder: "الصق رابطًا لصورة أو فيديو أو صفحة",
  urlPlaceholderImageOnly: "الصق رابطًا لصورة أو صفحة",
  urlAriaLabel: "رابط الوسائط أو الصفحة",
  check: "تحقق",
  checking: "جارٍ التحقق…",
  cancel: "إلغاء",
  cancelled: "تم إلغاء التحقق.",
  clear: "مسح",
  badUrl: "أدخل عنوان URL كاملًا يبدأ بـ http:// أو https://",
  sizeLimit: (kind, mb) => `يجب أن يكون حجم الـ${kind} أقل من ${mb} ميجابايت`,
  checkPageMedia: (count) => `تحقق من ${count} ${count > 1 ? 'عناصر' : 'عنصر'} وسائط في هذه الصفحة`,
  why: "لماذا؟",
  posterWarning:
    "هذه هي الصورة المصغرة للصفحة، وليست الفيديو. لم يتم فحص الفيديو نفسه.",
  redirectWarning: (to, from) =>
    `تمت إعادة توجيه هذا الرابط إلى ${to}. لقد أدخلت ${from}. النتيجة أدناه تخص الموقع الذي تم الوصول إليه، والذي قد لا يكون له علاقة بالموقع الذي قصدته.`,
  showImage: "عرض الصورة",
  imageFrom: (host) => `صورة من ${host}`,
  analysedThumbAlt: "الوسائط التي يصفها هذا الحكم",
  checkedFrom: (via, host) => `تم فحص الـ${via} من ${host} — `,
  viewImage: "عرض الصورة",
  media: "الوسائط",
  alternatives: (count) => `تحقق من عنصر مختلف في هذه الصفحة (${count})`,
  detectorUnavailable: "الكاشف غير متاح",
  syntheticSuffix: "اصطناعي",
  hunchLabel: "ما حدسك؟ (اختياري)",
  hunchReal: "تبدو حقيقية",
  hunchSuspicious: "تبدو مشبوهة",
  hunchSkip: "تخطي",
  hunchComparison: (hunch, verdict) => `حدسك: ${hunch}. قرار الحكم: ${verdict}.`,
  privacyNote:
    "نسجل الاستخدام المجهول لهذه الأداة. لا يتم تخزين الصور والروابط أبدًا.",
  transparentUnsupported:
    "هذه الصورة لها خلفية شفافة، والكاشف غير موثوق به في هذه الحالة — يمكن أن تحصل نفس الصورة على خلفية صلبة على نتيجة مختلفة تمامًا. احفظها بخلفية بيضاء وتحقق مرة أخرى.",
  
  reverseHeading: "أين ظهرت هذه الصورة أيضًا؟",
  reverseBody:
    "الصورة الفوتوغرافية الحقيقية التي يُعاد استخدامها مع تعليق خاطئ هي النوع الأكثر شيوعًا للصور المضللة، ولا شيء هنا يمكنه كشف ذلك. العثور على الأماكن التي ظهرت فيها الصورة من قبل عادةً ما يحسم الأمر.",
  reverseDisclosure: "فتح البحث يرسل عنوان الصورة إلى تلك الشركة.",
  reverseOfflinePre: "البحث العكسي يتطلب صورة موجودة على الإنترنت. لملف على حاسوبك، افتح ",
  reverseOfflineLink: "Google Lens",
  reverseOfflinePost: " واسحب الصورة إليه.",
  provenanceLoading: "جارٍ البحث عن أماكن أخرى تظهر فيها هذه الصورة…",
  provenanceHeading: "تظهر أيضًا على",
  provenanceExactHeading: "نفس الصورة تظهر على",
  provenanceSimilarHeading: "صور مشابهة بصريًا تظهر على",
  provenanceSimilarNote:
    "هذه ليست بالضرورة نفس الصورة الفوتوغرافية. لقد طابقتها جوجل حسب المظهر.",
  provenanceNone:
    "لم يتم العثور على صفحات عامة أخرى تحتوي على هذه الصورة. هذا ليس دليلاً في كلتا الحالتين؛ فالعديد من الصور ببساطة غير مفهرسة.",
  provenanceWhereNotWhen:
    "هذا يوضح أين تظهر الصورة، وليس متى ظهرت لأول مرة. الصورة المنشورة قبل سنوات بتعليق مختلف تبدو تمامًا مثل الصورة المنشورة اليوم.",
  provenanceDisclosure: "للعثور على هذه النتائج، يتم إرسال الصورة إلى جوجل.",
  provenanceCompareGuidance:
    "قارن ما تقوله هذه الصفحة عن الصورة مع الأماكن الأخرى التي تظهر فيها. يمكن أن تكون الصورة الفوتوغرافية حقيقية تمامًا ولكنها لا تزال تستخدم لتوضيح حدث خاطئ.",
  discrepancyPageSays: "الصفحة تقول",
  discrepancyLooksLike: "الصورة تبدو مثل",
  discrepancyAlsoAbout: "تظهر أيضًا في صفحات عن",
  discrepancyPromptYear:
    "التاريخ المذكور في هذه الصفحة لا يظهر في أي مكان آخر تم فيه العثور على هذه الصورة. يجدر التحقق من أيهما الصحيح.",
  discrepancyPromptPlace:
    "الأماكن المذكورة في هذه الصفحة لا تظهر في أي مكان آخر تم فيه العثور على هذه الصورة. يجدر التحقق من أيهما الصحيح.",
  captionHeading: "ما تقوله الصفحة عن هذه الصورة",
  captionSource: {
    "figure caption": "من التعليق على الشكل",
    "image description": "من وصف الصورة",
    "page summary": "من ملخص الصفحة",
    "page headline": "من عنوان الصفحة",
  },
  captionChecking: "جارٍ التحقق مما تقوله الصفحة…",
  captionFailed: "تعذر التحقق من التعليق.",
  captionOutOfScope: "مدقق الادعاءات يراجع فقط الادعاءات المناخية، وهذا التعليق ليس واحداً منها.",
  captionSomethingElse: "تحقق من شيء آخر",
  disclaimerTitle: "ما يمكن وما لا يمكن لهذا أن يخبرك به.",
  disclaimerBody:
    "النتائج احتمالية وليست دليلاً قاطعًا. لقطات الشاشة والصور المعاد ضغطها تفقد الآثار التي تبحث عنها هذه النماذج. هذا الفحص يتحقق من كيفية صنع الصورة، وليس ما إذا كانت حقيقية، ولا يمكنه التمييز بين المعلومات المضللة والمعلومات المضللة عمدًا — فالفرق بينهما هو القصد، وهو ما لا يمكن لأي كاشف قياسه.",
  verdicts: {
    authentic: {
      title: "لم يتم العثور على بصمة ذكاء اصطناعي",
      blurb: "لم يتم العثور على إشارات اصطناعية. هذا ليس دليلاً على أن الوسائط حقيقية.",
    },
    uncertain: { title: "غير حاسم", blurb: "إشارات ضعيفة في كلا الاتجاهين — تعامل معها على أنها غير مُتحقق منها." },
    suspect: {
      title: "يُحتمل أن تكون اصطناعية",
      blurb: "تشير عدة مؤشرات إلى وسائط مُولّدة أو مُعدّلة.",
    },
    manipulated: {
      title: "إشارات اصطناعية قوية",
      blurb: "مؤشرات قوية على التوليد بواسطة الذكاء الاصطناعي أو استبدال الوجوه.",
    },
    unavailable: {
      title: "الكاشف غير متاح",
      blurb: "لم يتم تشغيل أي نموذج كشف. لا شيء هنا يمثل قياسًا.",
    },
  },
  certainty: {
    none: "لم يتم قياسه",
    low: "يقين منخفض",
    moderate: "يقين متوسط",
    high: "يقين عالٍ",
  },
  modality: { image: "صورة", video: "فيديو", audio: "صوت" },
};

const tr: MediaCheckCopy = {
  heading: "MEDYA KONTROLÜ",
  subtitleWithAudio:
    "Bir görselin, videonun veya ses kaydının yapay görünüp görünmediğini kontrol edin — doğrudan bir bağlantı ya da sayfa yapıştırın veya dosya yükleyin.",
  subtitleNoAudio:
    "Bir görselin veya videonun yapay görünüp görünmediğini kontrol edin — doğrudan bir bağlantı ya da sayfa yapıştırın veya dosya yükleyin.",
  subtitleImageOnly:
    "Bir görselin yapay görünüp görünmediğini kontrol edin — doğrudan bir bağlantı ya da sayfa yapıştırın veya dosya yükleyin.",
  uploadMedia: "Medya yükle",
  uploadImage: "Görsel yükle",
  urlPlaceholder: "Bir görselin, videonun veya sayfanın bağlantısını yapıştırın",
  urlPlaceholderImageOnly: "Bir görselin veya sayfanın bağlantısını yapıştırın",
  urlAriaLabel: "Medya veya sayfa bağlantısı",
  check: "Kontrol et",
  checking: "Kontrol ediliyor…",
  cancel: "İptal",
  cancelled: "Kontrol iptal edildi.",
  clear: "Temizle",
  badUrl: "http:// veya https:// ile başlayan tam bir adres girin",
  sizeLimit: (kind, mb) => `${kind} ${mb} MB'tan küçük olmalıdır`,
  checkPageMedia: (count) => `Bu sayfadaki ${count} medya öğesini kontrol et`,
  why: "Neden?",
  posterWarning:
    "Bu, videonun kendisi değil, sayfanın önizleme görselidir. Videonun kendisi kontrol edilmedi.",
  redirectWarning: (to, from) =>
    `Bu bağlantı ${to} adresine yönlendirdi. Siz ${from} girdiniz. Aşağıdaki sonuç, ulaşılan site hakkındadır ve kastettiğiniz siteyle hiçbir ilgisi olmayabilir.`,
  showImage: "Görseli göster",
  imageFrom: (host) => `${host} kaynaklı görsel`,
  analysedThumbAlt: "Bu kararın açıkladığı medya",
  checkedFrom: (via, host) => `${host} üzerindeki ${via} kontrol edildi — `,
  viewImage: "görseli görüntüle",
  media: "medya",
  alternatives: (count) => `Bu sayfadaki başka bir öğeyi kontrol et (${count})`,
  detectorUnavailable: "Dedektör kullanılamıyor",
  syntheticSuffix: "yapay",
  hunchLabel: "Tahmininiz? (isteğe bağlı)",
  hunchReal: "Gerçek görünüyor",
  hunchSuspicious: "Şüpheli görünüyor",
  hunchSkip: "Geç",
  hunchComparison: (hunch, verdict) => `Tahmininiz: ${hunch}. Hakemin kararı: ${verdict}.`,
  privacyNote:
    "Bu aracın kullanımını anonim olarak kaydediyoruz. Görseller ve bağlantılar asla saklanmaz.",
  transparentUnsupported:
    "Bu görselin şeffaf bir arka planı var ve dedektör bu durumda güvenilir değil — aynı görsel düz bir arka planla tamamen farklı bir sonuç alabilir. Beyaz arka planla kaydedip tekrar kontrol edin.",

  reverseHeading: "Bu görsel başka nerede çıktı?",
  reverseBody:
    "Yanlış bir açıklamayla yeniden kullanılan gerçek bir fotoğraf, en yaygın yanıltıcı görsel türüdür ve buradaki hiçbir şey bunu tespit edemez. Görselin daha önce nerede çıktığını bulmak genellikle meseleyi çözer.",
  reverseDisclosure: "Aramayı açmak, görselin adresini o şirkete gönderir.",
  reverseOfflinePre: "Tersine arama için görselin internette olması gerekir. Bilgisayarınızdaki bir dosya için ",
  reverseOfflineLink: "Google Lens",
  reverseOfflinePost: " açın ve görseli oraya sürükleyin.",
  provenanceLoading: "Bu görselin çıktığı başka yerler aranıyor…",
  provenanceHeading: "Şuralarda da çıkıyor",
  provenanceExactHeading: "Aynı görsel şuralarda çıkıyor",
  provenanceSimilarHeading: "Görsel olarak benzer resimler şuralarda çıkıyor",
  provenanceSimilarNote:
    "Bunlar aynı fotoğraf olmayabilir. Google bunları görünüşe göre eşleştirdi.",
  provenanceNone:
    "Bu görseli içeren başka herkese açık sayfa bulunamadı. Bu, iki yönde de kanıt değildir; birçok görsel basitçe dizine eklenmemiştir.",
  provenanceWhereNotWhen:
    "Bu, görselin ilk ne zaman değil, nerede çıktığını gösterir. Yıllar önce farklı bir açıklamayla yayımlanan bir görsel, bugün yayımlanan biriyle tamamen aynı görünür.",
  provenanceDisclosure: "Bu sonuçları bulmak için görsel Google'a gönderilir.",
  provenanceCompareGuidance:
    "Bu sayfanın görsel hakkında söylediklerini, görselin çıktığı diğer yerlerle karşılaştırın. Bir fotoğraf tamamen gerçek olup yine de yanlış bir olayı göstermek için kullanılabilir.",
  discrepancyPageSays: "Sayfa diyor ki",
  discrepancyLooksLike: "Görsel şuna benziyor",
  discrepancyAlsoAbout: "Şu konulardaki sayfalarda da çıkıyor",
  discrepancyPromptYear:
    "Bu sayfada belirtilen tarih, görselin bulunduğu diğer yerlerin hiçbirinde geçmiyor. Hangisinin doğru olduğunu kontrol etmeye değer.",
  discrepancyPromptPlace:
    "Bu sayfada belirtilen yerler, görselin bulunduğu diğer yerlerin hiçbirinde geçmiyor. Hangisinin doğru olduğunu kontrol etmeye değer.",
  captionHeading: "Sayfanın bu görsel hakkında söyledikleri",
  captionSource: {
    "figure caption": "Görsel açıklamasından",
    "image description": "Görsel tanımından",
    "page summary": "Sayfa özetinden",
    "page headline": "Sayfa başlığından",
  },
  captionChecking: "Sayfanın söyledikleri kontrol ediliyor…",
  captionFailed: "Açıklama kontrol edilemedi.",
  captionOutOfScope: "İddia denetleyicisi yalnızca iklim iddialarını inceler ve bu açıklama onlardan biri değil.",
  captionSomethingElse: "Başka bir şey kontrol et",
  disclaimerTitle: "Bunun size söyleyebilecekleri ve söyleyemeyecekleri.",
  disclaimerBody:
    "Sonuçlar olasılıktır, kesin kanıt değildir. Ekran görüntüleri ve yeniden sıkıştırılmış görseller, bu modellerin aradığı izleri kaybeder. Bu kontrol, görselin doğru olup olmadığını değil, nasıl yapıldığını inceler ve yanlış bilgi ile kasıtlı dezenformasyonu ayırt edemez — aradaki fark niyettir ve hiçbir dedektör niyeti ölçemez.",
  verdicts: {
    authentic: {
      title: "Yapay zeka izi bulunamadı",
      blurb: "Yapay sinyal bulunamadı. Bu, medyanın gerçek olduğunun kanıtı değildir.",
    },
    uncertain: { title: "Sonuçsuz", blurb: "Her iki yönde de zayıf sinyaller — doğrulanmamış kabul edin." },
    suspect: {
      title: "Muhtemelen yapay",
      blurb: "Birkaç gösterge üretilmiş veya değiştirilmiş medyaya işaret ediyor.",
    },
    manipulated: {
      title: "Güçlü yapay sinyaller",
      blurb: "Yapay zeka üretimine veya yüz değiştirmeye dair güçlü göstergeler.",
    },
    unavailable: {
      title: "Dedektör kullanılamıyor",
      blurb: "Hiçbir tespit modeli çalışmadı. Buradaki hiçbir şey bir ölçüm değildir.",
    },
  },
  certainty: {
    none: "ölçülmedi",
    low: "düşük kesinlik",
    moderate: "orta kesinlik",
    high: "yüksek kesinlik",
  },
  modality: { image: "görsel", video: "video", audio: "ses" },
};

export const MEDIA_CHECK_COPY: Record<MediaLang, MediaCheckCopy> = { en, pt, es, ar, tr };

export const getMediaCheckCopy = (lang: string): MediaCheckCopy =>
  MEDIA_CHECK_COPY[(lang as MediaLang) in MEDIA_CHECK_COPY ? (lang as MediaLang) : "en"];
