import { useProject } from '../state/store';
import { translate, type MessageKey } from './messages';

export function useT() {
  const locale = useProject((state) => state.locale);
  return (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars);
}

export function useLocale() {
  return useProject((state) => state.locale);
}
