import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '../components/common/ProtectedRoute';
import { AppLayout } from '../components/layout/AppLayout';

const AnalyticsPage = lazy(() => import('../pages/AnalyticsPage').then((module) => ({ default: module.AnalyticsPage })));
const ApprovalsPage = lazy(() => import('../pages/ApprovalsPage').then((module) => ({ default: module.ApprovalsPage })));
const AttentionRadarPage = lazy(() => import('../pages/AttentionRadarPage').then((module) => ({ default: module.AttentionRadarPage })));
const AutomationsPage = lazy(() => import('../pages/AutomationsPage').then((module) => ({ default: module.AutomationsPage })));
const CommandCenterPage = lazy(() => import('../pages/CommandCenterPage').then((module) => ({ default: module.CommandCenterPage })));
const KnowledgePage = lazy(() => import('../pages/KnowledgePage').then((module) => ({ default: module.KnowledgePage })));
const LandingPage = lazy(() => import('../pages/LandingPage').then((module) => ({ default: module.LandingPage })));
const LoginPage = lazy(() => import('../pages/LoginPage').then((module) => ({ default: module.LoginPage })));
const MemoryManagerPage = lazy(() => import('../pages/MemoryManagerPage').then((module) => ({ default: module.MemoryManagerPage })));
const OverviewPage = lazy(() => import('../pages/OverviewPage').then((module) => ({ default: module.OverviewPage })));
const RegisterPage = lazy(() => import('../pages/RegisterPage').then((module) => ({ default: module.RegisterPage })));
const SettingsPage = lazy(() => import('../pages/SettingsPage').then((module) => ({ default: module.SettingsPage })));
const TasksProjectsPage = lazy(() => import('../pages/TasksProjectsPage').then((module) => ({ default: module.TasksProjectsPage })));

export function AppRouter() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading Vikiii…</div>}>
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        path="/app"
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<OverviewPage />} />
        <Route path="command-center" element={<CommandCenterPage />} />
        <Route path="radar" element={<AttentionRadarPage />} />
        <Route path="tasks" element={<TasksProjectsPage />} />
        <Route path="automations" element={<AutomationsPage />} />
        <Route path="approvals" element={<ApprovalsPage />} />
        <Route path="knowledge" element={<KnowledgePage />} />
        <Route path="memory" element={<MemoryManagerPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}
