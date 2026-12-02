import { forwardRef } from 'react';
import { Text as RNText, TextInput as RNTextInput } from 'react-native';
import type { ComponentRef } from 'react';
import type { TextInputProps, TextProps } from 'react-native';

// App-wide text primitives that render with the Inter typeface. Keeping the
// font in one place means new screens pick it up automatically.
export const Text = forwardRef<ComponentRef<typeof RNText>, TextProps>(
  ({ style, ...props }, ref) => (
    <RNText {...props} ref={ref} style={[{ fontFamily: 'Inter' }, style]} />
  ),
);
Text.displayName = 'AppText';

export const TextInput = forwardRef<ComponentRef<typeof RNTextInput>, TextInputProps>(
  ({ style, ...props }, ref) => (
    <RNTextInput {...props} ref={ref} style={[{ fontFamily: 'Inter' }, style]} />
  ),
);
TextInput.displayName = 'AppTextInput';
