import React, { useEffect, useState } from 'react';
import { PERSONAS } from '../config/personas';
import type { PersonaId } from '../types/maya';

interface PersonaAvatarProps {
  personaId: PersonaId;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PersonaAvatarProps['size']>, string> = {
  sm: 'w-8 h-8',
  md: 'w-11 h-11',
  lg: 'w-16 h-16',
  xl: 'w-24 h-24',
};

export const PersonaAvatar: React.FC<PersonaAvatarProps> = ({
  personaId,
  size = 'md',
  className = '',
}) => {
  const persona = PERSONAS[personaId] ?? PERSONAS.maya;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [personaId]);

  const showImg = Boolean(persona.imageUrl && !imgFailed);

  return (
    <div
      className={`relative rounded-xl overflow-hidden shrink-0 border border-white/10 bg-[#11151C] flex items-center justify-center ${SIZE_CLASSES[size]} ${className}`}
    >
      {showImg ? (
        <img
          src={persona.imageUrl}
          alt={persona.name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <svg viewBox="0 0 64 64" className="w-full h-full" aria-label={persona.name}>
          <rect width="64" height="64" fill="#090B0F" />
          <circle
            cx="32"
            cy="32"
            r="22"
            fill="none"
            stroke={persona.accentHex}
            strokeWidth="2.5"
            strokeDasharray="10 5"
          />
          <polygon
            points="32,14 48,32 32,50 16,32"
            fill={persona.accentHex}
            fillOpacity="0.22"
            stroke={persona.accentHex}
            strokeWidth="1.5"
          />
          <circle cx="32" cy="32" r="6" fill={persona.accentHex} />
        </svg>
      )}
    </div>
  );
};
