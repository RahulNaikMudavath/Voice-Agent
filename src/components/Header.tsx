import { BellRing, Building2, Globe, User, Volume2, VolumeX } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../data/languages';
import type { LanguageCode, RoleView } from '../types/receptionist';

interface HeaderProps {
  role: RoleView;
  onRoleChange: (role: RoleView) => void;
  languageCode: LanguageCode;
  onLanguageChange: (code: LanguageCode) => void;
  isAudioEnabled: boolean;
  onToggleAudio: () => void;
}

export function Header({
  role,
  onRoleChange,
  languageCode,
  onLanguageChange,
  isAudioEnabled,
  onToggleAudio,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant px-gutter-lg py-gutter-md">
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-md min-w-0">
          <div className="w-10 h-10 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
            <BellRing className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-headline text-headline-md text-light-on-surface leading-none whitespace-nowrap">
              Kaimana Beach Resort
            </span>
            <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap mt-0.5">
              AI Voice Receptionist Demo
            </span>
          </div>
        </div>

        <div className="flex items-center gap-gutter-md flex-wrap">
          <div
            className="inline-flex items-center p-1 rounded-full bg-light-surface-container-low border border-light-outline-variant"
            role="group"
            aria-label="Demo perspective"
          >
            <button
              id="btn-role-guest"
              type="button"
              aria-pressed={role === 'guest'}
              onClick={() => onRoleChange('guest')}
              className={`inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded-full font-label text-label-sm whitespace-nowrap shrink-0 transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1 ${
                role === 'guest'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-transparent text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <User className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              <span>Guest View</span>
            </button>
            <button
              id="btn-role-desk"
              type="button"
              aria-pressed={role === 'desk'}
              onClick={() => onRoleChange('desk')}
              className={`inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded-full font-label text-label-sm whitespace-nowrap shrink-0 transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1 ${
                role === 'desk'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-transparent text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Building2 className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              <span>Front Desk View</span>
            </button>
          </div>

          <label
            htmlFor="select-language"
            className="inline-flex items-center gap-1.5 px-gutter-sm py-1.5 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-150 ease-out focus-within:ring-2 focus-within:ring-light-primary focus-within:ring-offset-1"
            title="Choose receptionist & voice language"
          >
            <Globe
              className="w-4 h-4 text-light-primary shrink-0 ml-1"
              strokeWidth={2}
              aria-hidden="true"
            />
            <span className="sr-only">Call language</span>
            <select
              id="select-language"
              value={languageCode}
              onChange={(e) => onLanguageChange(e.target.value as LanguageCode)}
              className="bg-transparent font-label text-label-sm text-light-on-surface pr-1.5 py-0.5 cursor-pointer focus:outline-none"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.code === 'en-US'
                    ? lang.label
                    : `${lang.nativeLabel} · ${lang.label}`}
                </option>
              ))}
            </select>
          </label>

          <button
            id="btn-audio-toggle"
            type="button"
            aria-pressed={isAudioEnabled}
            onClick={onToggleAudio}
            className="inline-flex items-center gap-1.5 px-gutter-md py-2 rounded-full bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant font-label text-label-sm whitespace-nowrap shrink-0 hover:bg-light-surface-container-low transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1"
          >
            {isAudioEnabled ? (
              <Volume2
                className="w-4 h-4 text-light-secondary"
                strokeWidth={2}
                aria-hidden="true"
              />
            ) : (
              <VolumeX
                className="w-4 h-4 text-light-on-surface-variant"
                strokeWidth={2}
                aria-hidden="true"
              />
            )}
            <span>{isAudioEnabled ? 'Voice On' : 'Voice Muted'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
