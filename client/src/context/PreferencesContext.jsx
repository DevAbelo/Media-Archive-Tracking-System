import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

// Display preferences, saved per user in this browser's localStorage.
// Only non-sensitive choices belong here; the login token is never stored.
export const CALENDARS = ["gregorian", "ethiopian"];
const DEFAULTS = { calendar: "gregorian" };
const storageKey = (userId) => `buze-archive:preferences:${userId}`;

function read(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(userId)) || "{}");
    return {
      ...DEFAULTS,
      calendar: CALENDARS.includes(saved.calendar)
        ? saved.calendar
        : DEFAULTS.calendar,
    };
  } catch {
    return DEFAULTS; // storage blocked or corrupted: fall back to defaults
  }
}

const Preferences = createContext({
  ...DEFAULTS,
  setCalendar: () => {},
  saved: true,
});

export function PreferencesProvider({ userId, children }) {
  const [prefs, setPrefs] = useState(() => read(userId));
  const [saved, setSaved] = useState(true);
  useEffect(() => setPrefs(read(userId)), [userId]);
  const setCalendar = useCallback(
    (calendar) => {
      if (!CALENDARS.includes(calendar)) return;
      const next = { ...prefs, calendar };
      setPrefs(next);
      try {
        localStorage.setItem(storageKey(userId), JSON.stringify(next));
        setSaved(true);
      } catch {
        setSaved(false); // still applies for this visit
      }
    },
    [userId, prefs],
  );
  return (
    <Preferences.Provider value={{ ...prefs, setCalendar, saved }}>
      {children}
    </Preferences.Provider>
  );
}

export const usePreferences = () => useContext(Preferences);
