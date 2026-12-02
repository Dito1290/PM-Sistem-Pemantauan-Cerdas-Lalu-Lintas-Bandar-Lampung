/**
 * The operator's crowding threshold, kept in this browser (localStorage) so a
 * control-room screen remembers it across reloads and sign-ins.
 */

export type AlertSettings = {
  /** Vehicles in one frame of one camera; null turns the alert off. */
  threshold: number | null;
  /** Also raise a browser notification, not only the mark on screen. */
  notify: boolean;
};

const KEY = "citysight.alert";
const OFF: AlertSettings = { threshold: null, notify: false };

export function readAlert(): AlertSettings {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    const threshold = Number.isInteger(raw?.threshold) && raw.threshold > 0 ? raw.threshold : null;
    return { threshold, notify: threshold !== null && raw?.notify === true };
  } catch {
    return OFF;
  }
}

export function writeAlert(settings: AlertSettings) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Blocked storage: the setting lasts until the page closes.
  }
}
