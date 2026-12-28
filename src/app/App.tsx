import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './AppLayout';
import { PageSkeleton } from '../components/PageSkeleton';
import { LibraryPage } from '../pages/LibraryPage';

// 首页（图库 / 收藏）随首屏加载；其余页面按路由懒加载，减小首屏脚本体积
const AlbumsPage = lazy(() => import('../pages/AlbumsPage').then((m) => ({ default: m.AlbumsPage })));
const AlbumDetailPage = lazy(() => import('../pages/AlbumsPage').then((m) => ({ default: m.AlbumDetailPage })));
const TagsPage = lazy(() => import('../pages/TagsPage').then((m) => ({ default: m.TagsPage })));
const TagDetailPage = lazy(() => import('../pages/TagsPage').then((m) => ({ default: m.TagDetailPage })));
const FoldersPage = lazy(() => import('../pages/FoldersPage').then((m) => ({ default: m.FoldersPage })));
const DuplicatesPage = lazy(() => import('../pages/DuplicatesPage').then((m) => ({ default: m.DuplicatesPage })));
const TrashPage = lazy(() => import('../pages/TrashPage').then((m) => ({ default: m.TrashPage })));
const SearchPage = lazy(() => import('../pages/SearchPage').then((m) => ({ default: m.SearchPage })));
const SettingsPage = lazy(() => import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const HelpPage = lazy(() => import('../pages/HelpPage').then((m) => ({ default: m.HelpPage })));

function page(node: ReactNode, variant: 'grid' | 'text' = 'grid') {
  return <Suspense fallback={<PageSkeleton variant={variant} />}>{node}</Suspense>;
}

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<LibraryPage />} />
        <Route path="/favorites" element={<LibraryPage favorites />} />
        <Route path="/albums" element={page(<AlbumsPage />)} />
        <Route path="/albums/:id" element={page(<AlbumDetailPage />)} />
        <Route path="/tags" element={page(<TagsPage />)} />
        <Route path="/tags/:tag" element={page(<TagDetailPage />)} />
        <Route path="/folders" element={page(<FoldersPage />)} />
        <Route path="/duplicates" element={page(<DuplicatesPage />)} />
        <Route path="/trash" element={page(<TrashPage />)} />
        <Route path="/search" element={page(<SearchPage />)} />
        <Route path="/settings" element={page(<SettingsPage />, 'text')} />
        <Route path="/help" element={page(<HelpPage />, 'text')} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
