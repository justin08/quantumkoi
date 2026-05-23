export const SUPPORTED_LANGUAGES = [
	"typescript",
	"javascript",
	"python",
] as const;

export type SupportedLanguage = typeof SUPPORTED_LANGUAGES[number];

export function isSupported(language: string): language is SupportedLanguage {
	return SUPPORTED_LANGUAGES.includes(language as SupportedLanguage);
}
