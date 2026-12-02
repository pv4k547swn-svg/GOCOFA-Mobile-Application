import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/app-text';

export type AuthMethod = 'email' | 'phone';

type AuthMethodSwitchProps = {
  method: AuthMethod;
  onChange: (method: AuthMethod) => void;
};

const methods: AuthMethod[] = ['email', 'phone'];

export function AuthMethodSwitch({ method, onChange }: AuthMethodSwitchProps) {
  return (
    <View style={styles.container}>
      {methods.map((option) => {
        const selected = method === option;
        const label = option === 'email' ? 'Email' : 'Phone number';

        return (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            key={option}
            onPress={() => onChange(option)}
            style={[styles.option, selected && styles.selectedOption]}>
            <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    backgroundColor: '#EFF3FA',
  },
  option: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
  },
  selectedOption: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#12284B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 5,
    elevation: 2,
  },
  label: {
    color: '#68758A',
    fontSize: 14,
    fontWeight: '600',
  },
  selectedLabel: {
    color: '#123C91',
  },
});
