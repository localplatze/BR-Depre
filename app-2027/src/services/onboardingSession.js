// Reuse a completed profile; only route to setup when a required piece is missing.
export const REQUIRE_PROFILE_SETUP_EVERY_LAUNCH = false;

let completedInThisLaunch = false;

export function markProfileSetupComplete() {
  completedInThisLaunch = true;
}

export function didCompleteProfileSetupThisLaunch() {
  return completedInThisLaunch;
}

export function isPlayerSetupComplete(profile) {
  const favoriteTeam = profile?.favoriteTeam;
  const hasFavoriteTeam = Boolean(favoriteTeam && typeof favoriteTeam === 'object' && (favoriteTeam.id || favoriteTeam.espnId) && favoriteTeam.name);
  const hasShield = Boolean(profile?.shieldConfig && typeof profile.shieldConfig === 'object');
  const hasAvatar = Boolean(Array.isArray(profile?.avatarConfig?.parts) && profile.avatarConfig.parts.length);
  return profile?.onboardingComplete === true
    && Boolean(String(profile?.name || '').trim())
    && Boolean(String(profile?.customTeamName || '').trim())
    && hasFavoriteTeam
    && Boolean(profile.formulaDepreTeamId)
    && hasShield
    && hasAvatar;
}

export function isPersonalInfoComplete(privateData) {
  const birthDate = String(privateData?.profile?.birthDate || '');
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!match) return false;
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  const dateIsValid = parsed.getFullYear() === Number(match[1])
    && parsed.getMonth() === Number(match[2]) - 1
    && parsed.getDate() === Number(match[3])
    && parsed >= new Date(1900, 0, 1)
    && parsed <= new Date();
  const payment = privateData?.payment || {};
  const keyTypeIsValid = ['cpf', 'email', 'phone', 'random'].includes(String(payment.pixKeyType || ''));
  return dateIsValid && Boolean(String(payment.pixKey || '').trim()) && keyTypeIsValid;
}
