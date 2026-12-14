import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { MainLayout } from './layouts/MainLayout.js';
import { DashboardPage } from './pages/DashboardPage/index.js';
import { ProjectsPage } from './pages/ProjectsPage/index.js';
import { ProjectDetailPage } from './pages/ProjectDetailPage/index.js';
import { PdfProjectsPage } from './pages/PdfProjectsPage/index.js';
import { PdfProjectDetailPage } from './pages/PdfProjectDetailPage/index.js';
import { PromptPage } from './pages/PromptPage/index.js';
import { ToolsPage } from './pages/ToolsPage/index.js';
import { NotFoundPage } from './pages/NotFoundPage/index.js';

export const App: React.FC = () => {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        {/* / redirect to /dashboard */}
        <Route path="/" element={<Navigate to="/dashboard" replace />} />

        {/* Dashboard */}
        <Route path="/dashboard" element={<DashboardPage />} />

        {/* Projects */}
        <Route path="/project" element={<ProjectsPage />} />
        <Route path="/project/detail/:id" element={<ProjectDetailPage />} />
        <Route
          path="/project/detail"
          element={<NotFoundPage message="Vui lòng cung cấp ID dự án hợp lệ (/project/detail/:id)." />}
        />

        {/* PDF Projects */}
        <Route path="/pdf-projects" element={<PdfProjectsPage />} />
        <Route path="/pdf-projects/:id" element={<PdfProjectDetailPage />} />

        {/* Prompts */}
        <Route path="/prompt" element={<PromptPage />} />

        {/* Quick Tools */}
        <Route path="/tool" element={<Navigate to="/tool/video-by-image" replace />} />
        <Route path="/tool/:subTool" element={<ToolsPage />} />

        {/* 404 Not Found Fallback */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
};

export default App;
