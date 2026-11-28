
import flagsmith from '@flagsmith/flagsmith';

export const FLAG = 'personalized_event_feed';
let initPromise;

export function initFlagsmith() {
  if (!initPromise) {
    initPromise = flagsmith.init({
      environmentID: import.meta.env.VITE_FLAGSMITH_ENV_KEY,
      enableEvents: true,
    });
  }
  return initPromise;
}

export async function identify(userId) {
  await initFlagsmith();
  await flagsmith.identify(userId);
}

export function getVariant() {
  const flag = flagsmith.getExperimentFlag(FLAG);

  console.log('[CampusPulse experiment]', flag);

  const v = flag && flag.value;

  if (v === 'personalized' || v === 'chronological') {
    return v;
  }

  return null;
}

export function track(name, metadata = {}) {
  try {
    flagsmith.trackEvent(name, { metadata });
  } catch (e) {
    console.warn('track failed', e);
  }
}

export async function flush() {
  try {
    await flagsmith.flushEvents();
  } catch (e) {
    console.warn('flush failed', e);
  }
}
