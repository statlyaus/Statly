import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import type { SocialMention } from '@/types/social';

import { colors, space, touchTarget } from '~/theme';
import { Button } from '~/ui/Button';
import { Text } from '~/ui/Text';

import { completeMention, mentionChoices } from './chatModel';
import { keepUnsent, readUnsent } from './unsent';

interface ComposerProps {
  /** Spoken name and placeholder: "Message league chat". */
  label: string;
  maxLength: number;
  onSend: (text: string) => void;
  /** The text being changed when this edits something already sent. */
  initial?: string;
  onCancel?: () => void;
  /** Leaves the words in the box after Send, for a page that clears it once they are saved. */
  keepText?: boolean;
  busy?: boolean;
  error?: string | null;
  /** Coaches an `@` can name. League chat only. */
  mentionable?: readonly SocialMention[];
  /** Names the box, so words left in it are there when the coach comes back. */
  unsentKey?: string;
}

export function Composer({
  label,
  maxLength,
  onSend,
  initial = '',
  onCancel,
  keepText = onCancel !== undefined,
  busy = false,
  error,
  mentionable = [],
  unsentKey,
}: ComposerProps) {
  const [text, showText] = useState(() => (unsentKey ? readUnsent(unsentKey) : initial));
  const setText = (next: string) => {
    showText(next);
    if (unsentKey) keepUnsent(unsentKey, next);
  };
  const ready = text.trim().length > 0 && !busy;
  const choices = mentionChoices(text, mentionable);

  function send() {
    if (!ready) return;
    onSend(text.trim());
    if (!keepText) setText('');
  }

  return (
    <View style={styles.box}>
      {onCancel ? (
        <View style={styles.editing}>
          <Text variant="strong" style={styles.grow}>
            {label}
          </Text>
          <Button title="Cancel" variant="plain" onPress={onCancel} />
        </View>
      ) : null}
      {error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {choices.map(({ memberId, teamName }) => (
        <Pressable
          key={memberId}
          accessibilityRole="button"
          accessibilityLabel={`Mention ${teamName}`}
          onPress={() => setText(completeMention(text, teamName))}
          android_ripple={{ color: 'rgba(0,0,0,0.08)' }}
          style={styles.choice}
        >
          <Text tone="link">{`@${teamName}`}</Text>
        </Pressable>
      ))}
      <View style={styles.line}>
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          autoFocus={onCancel !== undefined}
          maxLength={maxLength}
          accessibilityLabel={label}
          placeholder={label}
          placeholderTextColor={colors.secondary}
          selectionColor={colors.cobalt}
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={onCancel ? 'Save' : 'Send'}
          accessibilityState={{ disabled: !ready, busy }}
          disabled={!ready}
          onPress={send}
          android_ripple={{ color: 'rgba(0,0,0,0.12)', borderless: true, radius: 22 }}
          style={styles.send}
        >
          <Ionicons
            name={onCancel ? 'checkmark-circle' : 'arrow-up-circle'}
            size={34}
            color={ready ? colors.cobalt : colors.input}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xs },
  editing: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  choice: { minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: space.md },
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xs },
  input: {
    flex: 1,
    minHeight: touchTarget,
    maxHeight: 140,
    borderWidth: 1,
    borderColor: colors.input,
    borderRadius: 10,
    paddingHorizontal: space.md,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 16,
    color: colors.ink,
    textAlignVertical: 'center',
  },
  send: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
