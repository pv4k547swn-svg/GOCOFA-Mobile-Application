import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/app-text';
import type { KeyboardTypeOptions, TextInputProps } from 'react-native';

type AuthTextFieldProps = {
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoComplete?: TextInputProps['autoComplete'];
  keyboardType?: KeyboardTypeOptions;
  label: string;
  labelAction?: { label: string; onPress: () => void };
  onChangeText: (value: string) => void;
  placeholder: string;
  prefix?: string;
  secureTextEntry?: boolean;
  value: string;
};

export function AuthTextField({
  autoCapitalize = 'none',
  autoComplete,
  keyboardType = 'default',
  label,
  labelAction,
  onChangeText,
  placeholder,
  prefix,
  secureTextEntry = false,
  value,
}: AuthTextFieldProps) {
  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {labelAction && (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={labelAction.onPress}>
            <Text style={styles.labelAction}>{labelAction.label}</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.inputContainer}>
        {prefix && <Text style={styles.prefix}>{prefix}</Text>}
        <TextInput
          accessibilityLabel={label}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          keyboardType={keyboardType}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#8B96A8"
          secureTextEntry={secureTextEntry}
          style={styles.input}
          value={value}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  label: {
    color: '#202B3D',
    fontSize: 14,
    fontWeight: '600',
  },
  labelAction: {
    color: '#123C91',
    fontSize: 13,
    fontWeight: '700',
  },
  inputContainer: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#DCE3EF',
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
  },
  prefix: {
    marginRight: 12,
    paddingRight: 12,
    borderRightWidth: 1,
    borderRightColor: '#DCE3EF',
    color: '#17243A',
    fontSize: 16,
    fontWeight: '600',
  },
  input: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 0,
    color: '#17243A',
    fontSize: 16,
  },
});
