import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  useSearch,
} from '@tanstack/react-router';
import { lazy } from 'react';

import { noteTagLanguageSchema } from '@neuron/shared';
import type { NoteTagLanguage } from '@neuron/shared';

import { Failure, NotFound } from './app/failure';
import { PreferencesSync } from './app/preferences-sync';
import { SessionGate } from './app/session-gate';
import { Shell } from './app/shell';
import { StudyDraftProvider } from './features/today/study-draft';
import { resetInteractions } from './lib/interactions';

/*
 * Keep screen modules behind their route boundary. Frequent signed-in routes
 * expose their preload function to the router so code and data can arrive
 * together before committing a new screen, avoiding nested suspension.
 */
const NewPasswordScreen = lazy(async () => {
  const screen = await import('./features/auth/recovery');

  return { default: screen.NewPasswordScreen };
});
const RecoveryScreen = lazy(async () => {
  const screen = await import('./features/auth/recovery');

  return { default: screen.RecoveryScreen };
});
const SignInScreen = lazy(async () => {
  const screen = await import('./features/auth/sign-in');

  return { default: screen.SignInScreen };
});
const SignUpScreen = lazyRouteComponent(() => import('./features/auth/sign-up'), 'SignUpScreen');
const TwoFactorScreen = lazy(async () => {
  const screen = await import('./features/auth/two-factor');

  return { default: screen.TwoFactorScreen };
});
const GalleryScreen = lazy(async () => {
  const screen = await import('./features/dev/gallery');

  return { default: screen.GalleryScreen };
});
const ImportScreen = lazyRouteComponent(
  () => import('./features/import/import-screen'),
  'ImportScreen',
);
const DeletedScreen = lazy(async () => {
  const screen = await import('./features/library/deleted');

  return { default: screen.DeletedScreen };
});
const LibraryScreen = lazyRouteComponent(
  () => import('./features/library/library'),
  'LibraryScreen',
);
const LibraryChecksScreen = lazyRouteComponent(
  () => import('./features/library/library-checks'),
  'LibraryChecksScreen',
);
const CollectionSearchScreen = lazyRouteComponent(
  () => import('./features/library/collection-search'),
  'CollectionSearchScreen',
);
const NoteCategoriesScreen = lazyRouteComponent(
  () => import('./features/library/note-categories'),
  'NoteCategoriesScreen',
);
const NoteEditorScreen = lazyRouteComponent(
  () => import('./features/notes/note-editor'),
  'NoteEditorScreen',
);
const NoteListScreen = lazyRouteComponent(
  () => import('./features/notes/note-list'),
  'NoteListScreen',
);
const PossibleDuplicatesScreen = lazyRouteComponent(
  () => import('./features/notes/possible-duplicates'),
  'PossibleDuplicatesScreen',
);
const ProblemCardsScreen = lazyRouteComponent(
  () => import('./features/notes/problem-cards'),
  'ProblemCardsScreen',
);
const ContentQualityScreen = lazyRouteComponent(
  () => import('./features/notes/content-quality'),
  'ContentQualityScreen',
);
const SettingsScreen = lazyRouteComponent(
  () => import('./features/settings/settings'),
  'SettingsScreen',
);
const TodayScreen = lazyRouteComponent(() => import('./features/today/today'), 'TodayScreen');
const ProgressScreen = lazyRouteComponent(
  () => import('./features/progress/progress'),
  'ProgressScreen',
);
const LearningPlanScreen = lazyRouteComponent(
  () => import('./features/progress/learning-plan'),
  'LearningPlanScreen',
);

/**
 * The routes, written out rather than generated from the file tree.
 *
 * File based routing would mean a generated route tree checked into the
 * repository and a plugin that rewrites it, and there are eight screens. This
 * fits on one page and can be read top to bottom.
 */
const rootRoute = createRootRoute({ component: Outlet });

/** The signed out half. No session, no shell, no navigation bar. */
const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  component: SignInScreen,
});

const signUpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-up',
  component: SignUpScreen,
});

const recoveryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/recovery',
  component: RecoveryScreen,
});

const newPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/recovery/password',
  validateSearch: (search: Record<string, unknown>): { remaining?: number } => {
    const remaining = Number(search['remaining']);

    // Only a count worth showing. Anything else is dropped rather than
    // rendered as "Recovery codes left: NaN".
    return Number.isInteger(remaining) && remaining >= 0 ? { remaining } : {};
  },
  component: NewPasswordRoute,
});

function NewPasswordRoute() {
  const { remaining } = useSearch({ from: newPasswordRoute.id });

  return <NewPasswordScreen {...(remaining === undefined ? {} : { remaining })} />;
}

const twoFactorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/two-factor',
  component: TwoFactorScreen,
});

/**
 * The signed in half.
 *
 * A pathless layout route, so the gate and the navigation bar are written once
 * and a screen cannot be added underneath them without them.
 */
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  component: () => (
    <SessionGate>
      <StudyDraftProvider>
        <PreferencesSync />
        <Shell />
      </StudyDraftProvider>
    </SessionGate>
  ),
});

const todayRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  staticData: { navTab: '/' },
  validateSearch: (
    search: Record<string, unknown>,
  ): { learning?: 'study'; followup?: 'practice'; practiceDeck?: string } =>
    search['learning'] === 'study'
      ? {
          learning: 'study',
          ...(search['followup'] === 'practice'
            ? {
                followup: 'practice' as const,
                ...(typeof search['practiceDeck'] === 'string'
                  ? { practiceDeck: search['practiceDeck'] }
                  : {}),
              }
            : {}),
        }
      : {},
  component: TodayScreen,
});

const libraryRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/library',
  staticData: { navTab: '/library' },
  validateSearch: (search: Record<string, unknown>): { folderId?: string } =>
    typeof search['folderId'] === 'string' ? { folderId: search['folderId'] } : {},
  component: LibraryScreen,
});

const deletedRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/library/deleted',
  staticData: { navTab: '/library' },
  component: DeletedScreen,
});

const possibleDuplicatesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/library/duplicates',
  staticData: { navTab: '/library' },
  validateSearch: (search: Record<string, unknown>): { deckId?: string } =>
    typeof search['deckId'] === 'string' ? { deckId: search['deckId'] } : {},
  component: PossibleDuplicatesScreen,
});

const problemCardsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/library/slipping',
  staticData: { navTab: '/library' },
  validateSearch: (search: Record<string, unknown>): { deckId?: string } =>
    typeof search['deckId'] === 'string' ? { deckId: search['deckId'] } : {},
  component: ProblemCardsScreen,
});

const collectionSearchRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/library/find',
  staticData: { navTab: '/library' },
  component: CollectionSearchScreen,
});
const libraryChecksRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/library/checks',
  staticData: { navTab: '/library' },
  component: LibraryChecksScreen,
});
const contentQualityRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/library/quality',
  staticData: { navTab: '/library' },
  component: ContentQualityScreen,
});
const noteCategoriesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/library/categories',
  staticData: { navTab: '/library' },
  component: NoteCategoriesScreen,
});

/**
 * The notes: a list, one being written, and one being edited.
 *
 * Which deck the list is showing, and which deck a new note lands in, are both
 * in the address, so a screen can be bookmarked and going back from a note
 * returns to the same deck.
 */
const noteListRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/notes',
  staticData: { navTab: '/library' },
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    deckId?: string;
    tag?: string;
    tagLanguage?: NoteTagLanguage | undefined;
    source?: string;
    recent?: 'added' | 'changed';
    learning?: 'practice' | 'triage';
    entry?: 'resume' | 'setup';
  } => ({
    ...(typeof search['deckId'] === 'string' ? { deckId: search['deckId'] } : {}),
    ...(search['recent'] === 'added' || search['recent'] === 'changed'
      ? { recent: search['recent'] }
      : {}),
    ...(typeof search['tag'] === 'string' && search['tag'].length > 0
      ? {
          tag: search['tag'],
          tagLanguage: noteTagLanguageSchema.safeParse(search['tagLanguage']).data,
        }
      : {}),
    ...(typeof search['source'] === 'string' && search['source'].length > 0
      ? { source: search['source'] }
      : {}),
    ...(search['learning'] === 'practice' || search['learning'] === 'triage'
      ? { learning: search['learning'] }
      : {}),
    ...(search['entry'] === 'setup' || search['entry'] === 'resume'
      ? { entry: search['entry'] }
      : {}),
  }),
  component: NoteListRoute,
});

function NoteListRoute() {
  const { deckId, tag, tagLanguage, source, recent } = useSearch({ from: noteListRoute.id });
  const category = tag
    ? { kind: 'tag' as const, value: tag, tagLanguage }
    : source
      ? { kind: 'source' as const, value: source }
      : undefined;

  return (
    <NoteListScreen
      key={JSON.stringify([deckId, category?.kind, category?.value, tagLanguage, recent])}
      {...(deckId === undefined ? {} : { deckId })}
      {...(category ? { category } : {})}
      {...(recent ? { recent } : {})}
    />
  );
}
// Expose the lazy screen's preload through its search-parameter wrapper so
// the module is ready before the route commits, avoiding a nested suspension.
NoteListRoute.preload = async () => {
  await NoteListScreen.preload?.();
};

const newNoteRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/notes/new',
  staticData: { navTab: '/library' },
  validateSearch: (search: Record<string, unknown>): { deckId?: string } =>
    typeof search['deckId'] === 'string' ? { deckId: search['deckId'] } : {},
  component: NewNoteRoute,
});

function NewNoteRoute() {
  const { deckId } = useSearch({ from: newNoteRoute.id });

  return <NoteEditorScreen {...(deckId === undefined ? {} : { deckId })} />;
}
NewNoteRoute.preload = async () => {
  await NoteEditorScreen.preload?.();
};

const noteRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/notes/$noteId',
  staticData: { navTab: '/library' },
  component: NoteRoute,
});

function NoteRoute() {
  const { noteId } = noteRoute.useParams();

  return <NoteEditorScreen key={noteId} noteId={noteId} />;
}
NoteRoute.preload = async () => {
  await NoteEditorScreen.preload?.();
};

/** Bringing a word list in. Which deck it lands in is in the address. */
const importRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/import',
  staticData: { navTab: '/library' },
  validateSearch: (search: Record<string, unknown>): { deckId?: string } =>
    typeof search['deckId'] === 'string' ? { deckId: search['deckId'] } : {},
  component: ImportRoute,
});

function ImportRoute() {
  const { deckId } = useSearch({ from: importRoute.id });

  return <ImportScreen {...(deckId === undefined ? {} : { deckId })} />;
}
ImportRoute.preload = async () => {
  await ImportScreen.preload?.();
};

const settingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/settings',
  staticData: { navTab: '/settings' },
  component: SettingsScreen,
});

const learningPlanRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/settings/learning-plan',
  validateSearch: (search: Record<string, unknown>): { from?: 'progress' } =>
    search['from'] === 'progress' ? { from: 'progress' } : {},
  component: LearningPlanScreen,
  staticData: { navTab: '/settings' },
});

const progressRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/progress',
  component: ProgressScreen,
  staticData: { navTab: '/' },
});

/**
 * The component gallery, and only outside production.
 *
 * `__DEV_ROUTES__` is set by `vite.config.ts` from the deployment environment:
 * on while developing and on a branch preview, off on the production build. The
 * gallery is where a new screen is composed from and where a regression shows
 * up in one place, and neither of those is a reason to put it in front of
 * somebody using the app.
 */
const devRoutes = __DEV_ROUTES__
  ? [
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/dev/components',
        component: GalleryScreen,
      }),
    ]
  : [];

const routeTree = rootRoute.addChildren([
  signInRoute,
  signUpRoute,
  recoveryRoute,
  newPasswordRoute,
  twoFactorRoute,
  appRoute.addChildren([
    todayRoute,
    libraryRoute,
    collectionSearchRoute,
    noteCategoriesRoute,
    deletedRoute,
    possibleDuplicatesRoute,
    problemCardsRoute,
    contentQualityRoute,
    libraryChecksRoute,
    noteListRoute,
    // Before the parameter route, or a new note is read as a note whose id is
    // the word new.
    newNoteRoute,
    noteRoute,
    importRoute,
    settingsRoute,
    learningPlanRoute,
    progressRoute,
  ]),
  ...devRoutes,
]);

export const router = createRouter({
  routeTree,
  // A link's screen starts loading on hover or touch, not on release, so the
  // tap that follows commits without waiting for the module.
  defaultPreload: 'intent',
  // Restore by history entry after the route commit. Native automatic restore
  // can run before an async module finishes, then be overwritten by route reset.
  scrollRestoration: true,
  /*
   * A thrown component and an address that is not a screen both have to arrive
   * as a sentence in the language on screen. The router's own versions are an
   * English string over a stack trace.
   */
  defaultErrorComponent: ({ error, reset }) => <Failure error={error} reset={reset} />,
  defaultNotFoundComponent: NotFound,
});

router.subscribe('onBeforeNavigate', resetInteractions);

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    navTab?: '/' | '/library' | '/settings';
  }

  interface Register {
    router: typeof router;
  }
}
