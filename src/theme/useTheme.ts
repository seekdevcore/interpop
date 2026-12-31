import { useSyncExternalStore } from 'react';
import { getTheme, onThemeChange } from './theme';

/** O tema que está na tela; o componente redesenha a cada troca. */
export const useTheme = () => useSyncExternalStore(onThemeChange, getTheme);
