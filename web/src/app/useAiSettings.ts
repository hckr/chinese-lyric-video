import { useCallback, useEffect, useRef, useState } from "react";
import {
  loadAiSettings,
  saveAiSettings,
  type AiSettings,
  type TranslationCatalog,
  type TranslationProvider,
} from "./ai-settings";

// Loads the global AI setting, fetches the available provider catalogs once,
// and remembers the choice in the browser. On a first run with no stored
// setting, Groq is preferred when it is configured, matching the old
// Translations default for projects without saved settings.
export function useAiSettings() {
  const initial = useRef(loadAiSettings());
  const [settings, setSettings] = useState<AiSettings>(
    initial.current.settings,
  );
  const [catalog, setCatalog] = useState<TranslationCatalog>({});
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [timingModels, setTimingModels] = useState<string[]>([]);
  const defaultApplied = useRef(initial.current.stored);

  useEffect(() => {
    let live = true;
    void fetch("/api/translation/providers")
      .then((r) => r.json())
      .then((data) => {
        if (!live || typeof data !== "object" || data === null) return;
        setCatalog(data);
        setCatalogLoaded(true);
        if (
          !defaultApplied.current &&
          Array.isArray(data.Groq) &&
          data.Groq.length
        ) {
          defaultApplied.current = true;
          setSettings((s) => {
            const next: AiSettings = {
              ...s,
              translationProvider: "Groq" as TranslationProvider,
              translationModel: data.Groq[0],
            };
            saveAiSettings(next);
            return next;
          });
        }
      })
      .catch(() => {
        if (live) setCatalogLoaded(true);
      });
    void fetch("/api/timing-models")
      .then((r) => r.json())
      .then((v) => {
        if (live && Array.isArray(v.models)) setTimingModels(v.models);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const update = useCallback((patch: Partial<AiSettings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveAiSettings(next);
      return next;
    });
  }, []);

  return { settings, update, catalog, catalogLoaded, timingModels };
}
