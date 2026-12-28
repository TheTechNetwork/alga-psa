import type { TFunction, i18n as I18nInstance } from "i18next";
import { useTranslation as useI18nextTranslation } from "react-i18next";

/**
 * i18next's own signatures plus the plain form that helpers take as a
 * parameter: i18next only accepts an options object that is certain to be there.
 */
export type TranslateFunction = TFunction<any> & {
  (key: string, options?: Record<string, unknown>): string;
  (key: string, defaultValue: string, options?: Record<string, unknown>): string;
};

export const useTranslation = useI18nextTranslation as unknown as (
  namespace?: string | string[],
) => { t: TranslateFunction; i18n: I18nInstance; ready: boolean };
