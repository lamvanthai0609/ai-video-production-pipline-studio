import React, { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { useAtom } from 'jotai';
import {
  isSidebarCollapsedAtom,
  isMobileSidebarOpenAtom,
  isSettingsOpenAtom,
  modalBackdropBlurEnabledAtom,
  particlesEnabledAtom,
} from '../atoms/index.js';
import { Sidebar } from '../components/Sidebar/index.js';
import { SettingsModal } from '../components/SettingsModal/index.js';
import { FullHeader } from './FullHeader.js';
import { AntigravityParticles } from '../components/AntigravityParticles/index.js';
import { useSystemStatusQuery } from '../lib/hook/queries/index.js';

export const MainLayout: React.FC = () => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useAtom(isSidebarCollapsedAtom);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useAtom(isMobileSidebarOpenAtom);
  const [isSettingsOpen, setIsSettingsOpen] = useAtom(isSettingsOpenAtom);
  const [modalBackdropBlurEnabled] = useAtom(modalBackdropBlurEnabledAtom);
  const [particlesEnabled] = useAtom(particlesEnabledAtom);

  useEffect(() => {
    document.documentElement.classList.toggle('no-modal-blur', !modalBackdropBlurEnabled);
  }, [modalBackdropBlurEnabled]);

  const { data: systemStatus = null } = useSystemStatusQuery({ refetchInterval: 15000 });

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-studio-950 text-slate-900 dark:text-slate-100 font-sans selection:bg-indigo-600 selection:text-white transition-colors duration-150">
      {particlesEnabled && <AntigravityParticles />}

      {/* Mobile Sidebar Backdrop */}
      {isMobileSidebarOpen && (
        <div
          onClick={() => setIsMobileSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
          aria-hidden="true"
        />
      )}

      {/* Collapsible Left Sidebar */}
      <Sidebar
        systemStatus={systemStatus}
        onOpenSettings={() => setIsSettingsOpen(true)}
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        isMobileOpen={isMobileSidebarOpen}
        setIsMobileOpen={setIsMobileSidebarOpen}
      />

      {/* Main Content Area with Full-width Header */}
      <div className="flex-1 h-screen overflow-y-auto min-w-0 flex flex-col">
        {/* Full-width sticky Top Header */}
        <FullHeader />

        {/* Dynamic Page Content */}
        <main className="flex-1 pb-16">
          <Outlet />
        </main>
      </div>

      {/* Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        systemStatus={systemStatus}
      />
    </div>
  );
};

export default MainLayout;
