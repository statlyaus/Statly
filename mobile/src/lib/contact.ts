import { Linking } from 'react-native';

import { PUBLIC_CONTACT_EMAIL } from '@/lib/publicContact';

import { confirm } from '~/ui/confirm';

/** Starts an email to Statly. A phone with no mail app is shown the address instead. */
export async function openContact(subject: string): Promise<void> {
  try {
    await Linking.openURL(
      `mailto:${PUBLIC_CONTACT_EMAIL}?subject=${encodeURIComponent(`Statly Fantasy: ${subject}`)}`
    );
  } catch {
    await confirm({
      title: 'Email Statly',
      message: `This device has no mail app set up. Write to ${PUBLIC_CONTACT_EMAIL}.`,
      action: 'Close',
    });
  }
}
