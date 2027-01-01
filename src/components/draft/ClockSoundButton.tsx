import { Volume2, VolumeX } from 'lucide-react';

import { buttonStyles } from '@/components/ui/controlStyles';

export function ClockSoundButton({
  soundEnabled,
  onToggle,
}: {
  soundEnabled: boolean;
  onToggle: () => void;
}): React.JSX.Element {
  const Icon = soundEnabled ? Volume2 : VolumeX;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={soundEnabled ? 'Mute clock sound' : 'Enable clock sound'}
      title={soundEnabled ? 'Mute clock chime' : 'Enable clock chime'}
      className={buttonStyles()}
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );
}
