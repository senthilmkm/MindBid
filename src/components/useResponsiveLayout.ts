import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BoardLayoutMetrics,
  computeBoardLayout,
  getLayoutMetrics,
  LayoutMetrics,
} from '../theme/responsive';

export function useResponsiveLayout(): LayoutMetrics {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return getLayoutMetrics(width, height, insets.top, insets.bottom);
}

export function useBoardLayout(options?: {
  hasReactionBar?: boolean;
  hasTipBox?: boolean;
}): BoardLayoutMetrics {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return computeBoardLayout({
    width,
    height,
    insetTop: insets.top,
    insetBottom: insets.bottom,
    hasReactionBar: options?.hasReactionBar,
    hasTipBox: options?.hasTipBox,
  });
}
