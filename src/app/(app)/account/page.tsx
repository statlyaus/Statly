import type { Metadata } from 'next';
import AccountSettingsClient from '@/components/account/AccountSettingsClient';

export const metadata: Metadata = {
  title: 'Account',
  description: 'Manage your Statly account, sign-in methods and two-factor authentication.',
};

export default function AccountPage() {
  return <AccountSettingsClient />;
}
