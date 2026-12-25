import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { AppConfig, Course, DeckMeta } from '@shared/types';
import { compareChapterTitles } from '@shared/chapterSort';
import { api } from './lib/api';
import { DeckLibrary } from './components/DeckLibrary';
import { StudyWorkspace } from './components/StudyWorkspace';
import { NotesHub } from './components/NotesHub';
import { SettingsModal } from './components/SettingsModal';

type AppView =
  | { kind: 'library' }
  | { kind: 'workspace'; deck: DeckMeta; initialPage?: number }
  | { kind: 'notes'; courseId?: string; deckId?: string; returnTo?: { deck: DeckMeta } };

export const App: React.FC = () => {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [decks, setDecks] = useState<DeckMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [view, setView] = useState<AppView>({ kind: 'library' });
  const [showSettings, setShowSettings] = useState(false);

  const loadLibraryData = useCallback(async () => {
    const [courseList, deckList] = await Promise.all([api.listCourses(), api.listDecks()]);
    setCourses(courseList);
    setDecks(deckList);
    return { courseList, deckList };
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [cfg, courseList, deckList] = await Promise.all([
          api.getConfig(),
          api.listCourses(),
          api.listDecks(),
        ]);
        setConfig(cfg);
        setCourses(courseList);
        setDecks(deckList);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (config?.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [config?.theme]);

  const handleSaveConfig = async (next: AppConfig) => {
    const saved = await api.saveConfig(next);
    setConfig(saved);
  };

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const workspaceCourse = useMemo(() => {
    if (view.kind !== 'workspace' || !view.deck.courseId) return null;
    return courseMap.get(view.deck.courseId) || null;
  }, [view, courseMap]);

  const workspaceSiblingDecks = useMemo(() => {
    if (view.kind !== 'workspace' || !workspaceCourse) return [];
    return decks
      .filter((d) => d.courseId === workspaceCourse.id)
      .sort((a, b) => {
        const oa = typeof a.chapterOrder === 'number' ? a.chapterOrder : Number.MAX_SAFE_INTEGER;
        const ob = typeof b.chapterOrder === 'number' ? b.chapterOrder : Number.MAX_SAFE_INTEGER;
        if (oa !== ob) return oa - ob;
        return compareChapterTitles(a.title, b.title);
      });
  }, [view, workspaceCourse, decks]);

  if (loading || !config) {
    return (
      <div className="flex h-full items-center justify-center bg-[#f6f5f1] text-stone-500 dark:bg-[#111318] dark:text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
        正在启动 StudyHelper...
      </div>
    );
  }

  const activeProfile =
    config.profiles.find((p) => p.id === config.activeProfileId) || config.profiles[0];

  const handleToggleTheme = () => {
    void handleSaveConfig({
      ...config,
      theme: config.theme === 'light' ? 'dark' : 'light',
    });
  };

  return (
    <div className="h-full w-full">
      {view.kind === 'workspace' && (
        <StudyWorkspace
          key={view.deck.id}
          initialDeck={view.deck}
          initialPage={view.initialPage}
          course={workspaceCourse}
          siblingDecks={workspaceSiblingDecks}
          config={config}
          onUpdateConfig={handleSaveConfig}
          onOpenSettings={() => setShowSettings(true)}
          onSwitchDeck={async (targetDeck) => {
            await loadLibraryData();
            setView({ kind: 'workspace', deck: targetDeck });
          }}
          onOpenNotesHub={(opts) =>
            setView({
              kind: 'notes',
              courseId: opts.courseId,
              deckId: opts.deckId,
              returnTo: { deck: view.deck },
            })
          }
          onBackToLibrary={async () => {
            await loadLibraryData();
            setView({ kind: 'library' });
          }}
        />
      )}

      {view.kind === 'notes' && (
        <NotesHub
          courses={courses}
          initialCourseId={view.courseId}
          initialDeckId={view.deckId}
          theme={config.theme}
          onToggleTheme={handleToggleTheme}
          onBack={async () => {
            const { deckList } = await loadLibraryData();
            if (view.returnTo) {
              const latest = deckList.find((d) => d.id === view.returnTo!.deck.id) || view.returnTo.deck;
              setView({ kind: 'workspace', deck: latest });
            } else {
              setView({ kind: 'library' });
            }
          }}
          onJumpToSlide={async (deckId, pageNumber) => {
            const { deckList } = await loadLibraryData();
            const target = deckList.find((d) => d.id === deckId);
            if (target) {
              setView({ kind: 'workspace', deck: target, initialPage: pageNumber });
            }
          }}
        />
      )}

      {view.kind === 'library' && (
        <DeckLibrary
          courses={courses}
          decks={decks}
          loading={loading}
          theme={config.theme}
          chatMode={config.chatMode}
          activeProfile={activeProfile}
          selectedCourseId={selectedCourseId}
          onSelectCourse={setSelectedCourseId}
          onToggleTheme={handleToggleTheme}
          onOpenSettings={() => setShowSettings(true)}
          onOpenDeck={(deck) => setView({ kind: 'workspace', deck })}
          onOpenNotesHub={(courseId) => setView({ kind: 'notes', courseId })}
          onDataChanged={async () => {
            await loadLibraryData();
          }}
        />
      )}

      {showSettings && (
        <SettingsModal
          config={config}
          onSave={handleSaveConfig}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
};
