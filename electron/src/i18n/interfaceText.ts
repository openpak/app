import { createContext, useContext } from 'react';
import { translate, type TranslationKey, type TranslationParams } from './index';

// Shared controls may render before the signed-in app has mounted.
export const InterfaceText = createContext(
  (key: TranslationKey, params?: TranslationParams) => translate('en', key, params),
);

export function useInterfaceText() {
  return useContext(InterfaceText);
}
