import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { space } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { Field } from '~/ui/Field';
import { errorMessage } from '~/ui/States';
import { Text } from '~/ui/Text';

/** Both name routes take 2 to 60 characters. */
const MIN = 2;
const MAX = 60;

interface NameFormProps {
  label: string;
  hint: string;
  saved: string;
  /** The verb and the thing: "Save team name". */
  action: string;
  onSave: (name: string) => Promise<unknown>;
}

/** A name shown as it is saved. The button appears once it has been changed. */
export function NameForm({ label, hint, saved, action, onSave }: NameFormProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: onSave,
    onSuccess: () => {
      confirmHaptic();
      setDraft(null);
    },
  });
  const name = (draft ?? saved).trim();
  const changed = draft !== null && name !== saved;
  const tooShort = changed && name.length < MIN;

  return (
    <View style={styles.form}>
      <Field
        label={label}
        hint={hint}
        value={draft ?? saved}
        onChangeText={(value) => {
          setDraft(value);
          save.reset();
        }}
        maxLength={MAX}
        autoCapitalize="words"
        autoComplete="off"
        editable={!save.isPending}
        error={
          tooShort
            ? `Use at least ${MIN} characters.`
            : save.isError
              ? `Not saved. ${errorMessage(save.error)}`
              : null
        }
      />
      {changed ? (
        <Button
          title={action}
          busy={save.isPending}
          disabled={tooShort}
          onPress={() => save.mutate(name)}
        />
      ) : save.isSuccess ? (
        <Text tone="success" accessibilityLiveRegion="polite">
          Saved.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ form: { paddingHorizontal: space.lg, gap: space.md } });
