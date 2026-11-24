// Localizes fixed API errors only, never llm_response or user input.
const COPY = {
  en: { length: "Text must be between 10 and 300 characters.", climate: "This text is not climate-related. Please enter a climate claim.", language: "This language is not supported yet. ClimaVAR supports English, Portuguese, Spanish, Arabic and Turkish.", failed: "We couldn't check this. Please try again in a moment." },
  pt: { length: "O texto deve ter entre 10 e 300 caracteres.", climate: "Este texto não está relacionado ao clima. Insira uma afirmação sobre o clima.", language: "Este idioma ainda não é suportado. O ClimaVAR aceita inglês, português, espanhol, árabe e turco.", failed: "Não conseguimos verificar este texto. Tente novamente em instantes." },
  es: { length: "El texto debe tener entre 10 y 300 caracteres.", climate: "Este texto no está relacionado con el clima. Introduce una afirmación climática.", language: "Este idioma aún no es compatible. ClimaVAR admite inglés, portugués, español, árabe y turco.", failed: "No pudimos verificar este texto. Inténtalo de nuevo en un momento." },
  ar: { length: "يجب أن يتراوح طول النص بين 10 و300 حرف.", climate: "لا يتعلق النص بموضوعات المناخ. يرجى إدخال ادعاء متعلق بالمناخ.", language: "هذه اللغة غير مدعومة بعد. يدعم ClimaVAR حاليًا الإنجليزية والبرتغالية والإسبانية والعربية والتركية.", failed: "لم نتمكن من التحقق من هذا النص. يرجى المحاولة مرة أخرى بعد قليل." },
  tr: { length: "Metin 10 ile 300 karakter arasında olmalıdır.", climate: "Bu metin iklimle ilgili değil. Lütfen iklimle ilgili bir iddia girin.", language: "Bu dil henüz desteklenmiyor. ClimaVAR İngilizce, Portekizce, İspanyolca, Arapça ve Türkçeyi destekler.", failed: "Bunu kontrol edemedik. Lütfen biraz sonra tekrar deneyin." },
};
export function localizeApiError(msg: string, language: string): string {
  const aliases: Record<string, keyof typeof COPY> = { en: "en", english: "en", pt: "pt", portuguese: "pt", es: "es", spanish: "es", ar: "ar", arabic: "ar", tr: "tr", turkish: "tr" };
  const copy = COPY[aliases[language] ?? "en"];
  const l = msg.toLowerCase();
  if (l.includes("character") || l.includes("between 10 and 300") || l.includes("text is required")) return copy.length;
  if (l.includes("language") || l.includes("unsupported") || l.includes("not supported") || l.includes("translation")) return copy.language;
  if (l.includes("climate")) return copy.climate;
  return copy.failed;
}
