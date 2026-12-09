import React, { useState, useEffect, useMemo } from 'react';
import { useAtom } from 'jotai';
import {
  activeProjectIdAtom,
  projectSearchQueryAtom,
  projectTypeFilterAtom,
  projectLabelFilterAtom,
  projectScriptTemplateFilterAtom,
  projectStatusFilterAtom,
  projectSortOptionAtom,
  isProjectTypeManagerOpenAtom,
  isProjectLabelManagerOpenAtom,
  isCreateProjectOpenAtom,
} from '../../atoms/index.js';
import {
  IVideoProject,
  IActiveTtsTask,
} from '../../lib/interface/index.js';
import { getTTSTaskStatus } from '../../lib/service/api.js';
import {
  useProjectsQuery,
  useProjectQuery,
  useProjectTypesQuery,
  useProjectLabelsQuery,
  usePromptsQuery,
  useSrtInfoQuery,
  useAuditScenesQuery,
  useSyncProjectMutation,
  useRecreateProjectFolderMutation,
  useToggleStepVerificationMutation,
  useUpdateProjectLabelsMutation,
  useUpdateProjectScriptTemplateMutation,
  useDeleteProjectMutation,
  useOpenFolderMutation,
  useUploadAudioMutation,
  useUploadSrtMutation,
  useUploadSceneImagesMutation,
  useUploadFinalVideoMutation,
  useMuxFinalVideoMutation,
} from '../../lib/hook/queries/index.js';

import { FileEditorModal } from '../../components/FileEditorModal/index.js';
import { SrtPreviewModal } from '../../components/SrtPreviewModal/index.js';
import { ScriptGenModal } from '../../components/ScriptGenModal/index.js';
import { ImagePromptGenModal } from '../../components/ImagePromptGenModal/index.js';
import { CapCutEditorModal } from '../../components/CapCutEditorModal/index.js';
import { FolderRecoveryModal } from '../../components/FolderRecoveryModal/index.js';
import { Step2TTSModal } from '../../components/Step2TTSModal/index.js';
import { ProjectTypeManagerModal } from '../../components/ProjectTypeManagerModal/index.js';
import { ProjectLabelManagerModal } from '../../components/ProjectLabelManagerModal/index.js';
import { extractProjectLabelIds } from '../../components/ProjectLabelBadge/index.js';
import { extractProjectScriptTemplateId } from '../../components/ProjectScriptBadge/index.js';
import { CreateProjectModal } from '../../components/CreateProjectModal/index.js';

import { ProjectListView } from './ProjectListView.js';
import { ProjectDetailView } from './ProjectDetailView.js';
import { calculateCompletedSteps } from '../../components/TabPipelineTracker/pipelineUtils.js';

interface PipelinePageProps {
  initialProjectId?: string | null;
  onSelectProject?: (id: string) => void;
}

export const PipelinePage: React.FC<PipelinePageProps> = ({
  initialProjectId,
  onSelectProject,
}) => {
  // 1. Jotai & Navigation States
  const [globalActiveProjectId, setGlobalActiveProjectId] = useAtom(activeProjectIdAtom);
  const [searchQuery, setSearchQuery] = useAtom(projectSearchQueryAtom);
  const [filterProjectType, setFilterProjectType] = useAtom(projectTypeFilterAtom);
  const [filterProjectLabel, setFilterProjectLabel] = useAtom(projectLabelFilterAtom);
  const [filterScriptTemplate, setFilterScriptTemplate] = useAtom(
    projectScriptTemplateFilterAtom
  );
  const [filterStatus, setFilterStatus] = useAtom(projectStatusFilterAtom);
  const [sortOption, setSortOption] = useAtom(projectSortOptionAtom);
  const [isProjectTypeManagerOpen, setIsProjectTypeManagerOpen] = useAtom(
    isProjectTypeManagerOpenAtom
  );
  const [isProjectLabelManagerOpen, setIsProjectLabelManagerOpen] = useAtom(
    isProjectLabelManagerOpenAtom
  );
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useAtom(isCreateProjectOpenAtom);

  const [viewMode, setViewMode] = useState<'list' | 'detail'>(
    initialProjectId || globalActiveProjectId ? 'detail' : 'list'
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId || globalActiveProjectId || ''
  );
  const [syncingProjectId, setSyncingProjectId] = useState<string | null>(null);

  // UI state
  const [copiedPromptIndex, setCopiedPromptIndex] = useState<string | null>(null);
  const [muxSuccessNotice, setMuxSuccessNotice] = useState<string | null>(null);

  // Modal states
  const [activeEditor, setActiveEditor] = useState<{ filename: string; title: string } | null>(
    null
  );
  const [isScriptGenModalOpen, setIsScriptGenModalOpen] = useState(false);
  const [isSrtModalOpen, setIsSrtModalOpen] = useState(false);
  const [isPromptGenModalOpen, setIsPromptGenModalOpen] = useState(false);
  const [isCapCutEditorOpen, setIsCapCutEditorOpen] = useState(false);
  const [isFolderRecoveryOpen, setIsFolderRecoveryOpen] = useState(false);
  const [isTtsModalOpen, setIsTtsModalOpen] = useState(false);
  const [activeTtsTask, setActiveTtsTask] = useState<IActiveTtsTask | null>(null);

  // Background polling for Active TTS Task
  useEffect(() => {
    if (!activeTtsTask?.taskId) return;
    if (activeTtsTask.status !== 'pending' && activeTtsTask.status !== 'processing') return;

    const interval = setInterval(async () => {
      try {
        const res = await getTTSTaskStatus(activeTtsTask.taskId);
        const data = res.data;
        setActiveTtsTask((prev) => {
          if (!prev || prev.taskId !== data.task_id) return prev;
          return {
            ...prev,
            status: data.status,
            progress: data.progress,
            currentSentence: data.current_sentence,
            totalSentences: data.total_sentences,
            currentChunk: data.current_chunk,
            totalChunks: data.total_chunks,
            chunksInfo: data.chunks_info,
            mp3Url: data.mp3_url,
            durationSeconds: data.duration_seconds ?? undefined,
            error: data.error ?? undefined,
          };
        });
      } catch (err) {
        console.error('[TTS Background Polling Error]:', err);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [activeTtsTask?.taskId, activeTtsTask?.status]);

  // 2. Query Hooks
  const { data: projects = [], isLoading: isLoadingProjects } = useProjectsQuery();
  const { data: projectTypes = [] } = useProjectTypesQuery();
  const { data: projectLabels = [] } = useProjectLabelsQuery();
  const { data: scriptTemplates = [] } = usePromptsQuery('SCRIPT');

  const { data: projectDetailData } = useProjectQuery(
    viewMode === 'detail' && selectedProjectId ? selectedProjectId : null
  );

  const currentProject = projectDetailData?.project || null;
  const folderMissing = projectDetailData?.folderMissing || false;

  const { data: srtInfo = null } = useSrtInfoQuery(
    viewMode === 'detail' && currentProject?.steps.step3_srt.completed
      ? selectedProjectId
      : null
  );

  const { data: sceneAudit = null } = useAuditScenesQuery(
    viewMode === 'detail' && currentProject?.steps.step4_imagePrompts.completed
      ? selectedProjectId
      : null
  );

  const syncProjectMutation = useSyncProjectMutation();
  const recreateFolderMutation = useRecreateProjectFolderMutation();
  const toggleVerifyMutation = useToggleStepVerificationMutation();
  const updateProjectLabelsMutation = useUpdateProjectLabelsMutation();
  const updateProjectScriptTemplateMutation = useUpdateProjectScriptTemplateMutation();
  const deleteProjectMutation = useDeleteProjectMutation();
  const openFolderMutation = useOpenFolderMutation();
  const uploadAudioMutation = useUploadAudioMutation();
  const uploadSrtMutation = useUploadSrtMutation();
  const uploadSceneImagesMutation = useUploadSceneImagesMutation();
  const uploadFinalVideoMutation = useUploadFinalVideoMutation();
  const muxFinalVideoMutation = useMuxFinalVideoMutation();

  // 3. Filter and sort projects list
  const filteredProjects = useMemo(() => {
    return projects
      .filter((p) => {
        const matchesSearch =
          p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.slug.toLowerCase().includes(searchQuery.toLowerCase());
        if (!matchesSearch) return false;

        if (filterProjectType !== 'all') {
          const typeId =
            typeof p.projectTypeId === 'object' && p.projectTypeId
              ? p.projectTypeId._id || p.projectTypeId.code
              : p.projectTypeId;
          if (typeId !== filterProjectType) return false;
        }

        if (filterProjectLabel !== 'all') {
          const pLabelIds = extractProjectLabelIds(p.labelIds);
          if (filterProjectLabel === 'unlabeled') {
            if (pLabelIds.length > 0) return false;
          } else if (!pLabelIds.includes(filterProjectLabel)) {
            return false;
          }
        }

        if (filterScriptTemplate !== 'all') {
          const pScriptId = extractProjectScriptTemplateId(p.scriptPromptTemplateId);
          if (filterScriptTemplate === 'unassigned') {
            if (pScriptId) return false;
          } else if (pScriptId !== filterScriptTemplate) {
            return false;
          }
        }

        const { completed, total } = calculateCompletedSteps(p);
        if (filterStatus === 'completed') return completed === total && total > 0;
        if (filterStatus === 'in_progress') return completed > 0 && completed < total;
        if (filterStatus === 'new') return completed === 0;

        return true;
      })
      .sort((a, b) => {
        if (sortOption === 'newest') {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        if (sortOption === 'oldest') {
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        }
        if (sortOption === 'progress') {
          const pA = calculateCompletedSteps(a).percentage;
          const pB = calculateCompletedSteps(b).percentage;
          return pB - pA;
        }
        if (sortOption === 'name') {
          return a.title.localeCompare(b.title);
        }
        return 0;
      });
  }, [
    projects,
    searchQuery,
    filterProjectType,
    filterProjectLabel,
    filterScriptTemplate,
    filterStatus,
    sortOption,
  ]);

  // 4. Handle initialProjectId
  useEffect(() => {
    if (initialProjectId) {
      setSelectedProjectId(initialProjectId);
      setGlobalActiveProjectId(initialProjectId);
      setViewMode('detail');
    }
  }, [initialProjectId, setGlobalActiveProjectId]);

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0]._id);
      setGlobalActiveProjectId(projects[0]._id);
    }
  }, [projects, selectedProjectId, setGlobalActiveProjectId]);

  // 5. Handlers
  const handleOpenDetail = (projectId: string) => {
    setSelectedProjectId(projectId);
    setGlobalActiveProjectId(projectId);
    if (onSelectProject) onSelectProject(projectId);
    setViewMode('detail');
  };

  const handleQuickSync = async (e: React.MouseEvent, projectId: string) => {
    e.stopPropagation();
    try {
      setSyncingProjectId(projectId);
      await syncProjectMutation.mutateAsync(projectId);
    } catch (err: any) {
      console.error('Quick sync error:', err);
    } finally {
      setSyncingProjectId(null);
    }
  };

  const handleManualSync = async () => {
    if (!selectedProjectId || syncProjectMutation.isPending) return;
    try {
      await syncProjectMutation.mutateAsync(selectedProjectId);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi quét thư mục');
    }
  };

  const handleRecreateFolder = async () => {
    if (!selectedProjectId) return;
    try {
      await recreateFolderMutation.mutateAsync(selectedProjectId);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi tạo lại cấu trúc thư mục');
    }
  };

  const handleToggleVerify = async (stepKey: string, currentVal: boolean) => {
    if (!selectedProjectId) return;
    try {
      await toggleVerifyMutation.mutateAsync({
        id: selectedProjectId,
        stepKey,
        verified: !currentVal,
      });
    } catch (err: any) {
      console.error('Toggle verify error:', err);
    }
  };

  const handleUpdateProjectScriptTemplate = async (
    projectId: string,
    scriptPromptTemplateId: string | null
  ) => {
    try {
      await updateProjectScriptTemplateMutation.mutateAsync({
        id: projectId,
        scriptPromptTemplateId,
      });
    } catch (err: any) {
      alert(err.response?.data?.error || 'Không thể cập nhật kịch bản cho dự án');
    }
  };

  const handleOpenFolder = async (
    e?: React.MouseEvent,
    folderPath?: string,
    subfolder?: string
  ) => {
    if (e) e.stopPropagation();
    let targetPath = folderPath || currentProject?.folderPath;
    if (!targetPath) return;
    if (subfolder) targetPath = `${targetPath}/${subfolder}`;

    try {
      await openFolderMutation.mutateAsync(targetPath);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Không thể mở thư mục Explorer');
    }
  };

  const handleDeleteProject = async (
    e: React.MouseEvent,
    projectId: string,
    projectTitle: string
  ) => {
    e.stopPropagation();
    const confirmed = window.confirm(
      `Bạn có chắc chắn muốn xóa dự án "${projectTitle}" không?\n\nLưu ý: Thao tác này sẽ xóa hồ sơ dự án khỏi hệ thống.`
    );
    if (!confirmed) return;

    const deleteFolder = window.confirm(
      'Bạn có muốn XÓA LUÔN thư mục file vật lý của dự án trên ổ cứng không?\n\n- Nhấn OK để XÓA SẠCH thư mục trên đĩa.\n- Nhấn Cancel để GIỮ LẠI thư mục trên đĩa.'
    );

    try {
      await deleteProjectMutation.mutateAsync({ id: projectId, deleteFolder });
      if (selectedProjectId === projectId) {
        setSelectedProjectId('');
        setGlobalActiveProjectId(null);
        setViewMode('list');
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi xóa dự án');
    }
  };

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedProjectId) return;
    try {
      await uploadAudioMutation.mutateAsync({ projectId: selectedProjectId, file });
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi tải file audio');
    }
  };

  const handleSrtUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedProjectId) return;
    try {
      await uploadSrtMutation.mutateAsync({ projectId: selectedProjectId, file });
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi tải file SRT');
    }
  };

  const handleSceneImagesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !selectedProjectId) return;
    try {
      await uploadSceneImagesMutation.mutateAsync({ projectId: selectedProjectId, files });
      alert(`Đã tải lên ${files.length} ảnh vào scenes/ thành công!`);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi tải ảnh');
    }
  };

  const handleFinalVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedProjectId) return;
    try {
      await uploadFinalVideoMutation.mutateAsync({ projectId: selectedProjectId, file });
      alert('Tải lên video thành phẩm thành công!');
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi tải video');
    }
  };

  const handleMuxVideo = async () => {
    if (!selectedProjectId) return;
    try {
      setMuxSuccessNotice(null);
      const res = await muxFinalVideoMutation.mutateAsync(selectedProjectId);
      setMuxSuccessNotice(
        res.fileName ? `Đã ghép thành công file ${res.fileName}!` : 'Ghép audio thành công!'
      );
      setTimeout(() => setMuxSuccessNotice(null), 5000);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi ghép audio vào video thô');
    }
  };

  const handleUpdateProjectLabels = async (projectId: string, labelIds: string[]) => {
    try {
      await updateProjectLabelsMutation.mutateAsync({ id: projectId, labelIds });
    } catch (err: any) {
      alert(err.response?.data?.error || 'Không thể cập nhật label cho dự án');
    }
  };

  const handleCopyPrompt = (index: string, promptText: string) => {
    navigator.clipboard.writeText(promptText);
    setCopiedPromptIndex(index);
    setTimeout(() => setCopiedPromptIndex(null), 2000);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* 1. LIST VIEW */}
      {viewMode === 'list' && (
        <ProjectListView
          projects={projects}
          filteredProjects={filteredProjects}
          projectTypes={projectTypes}
          projectLabels={projectLabels}
          scriptTemplates={scriptTemplates}
          isLoadingProjects={isLoadingProjects}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          filterStatus={filterStatus}
          setFilterStatus={setFilterStatus}
          filterProjectType={filterProjectType}
          setFilterProjectType={setFilterProjectType}
          filterProjectLabel={filterProjectLabel}
          setFilterProjectLabel={setFilterProjectLabel}
          filterScriptTemplate={filterScriptTemplate}
          setFilterScriptTemplate={setFilterScriptTemplate}
          sortOption={sortOption}
          setSortOption={setSortOption}
          syncingProjectId={syncingProjectId}
          onOpenCreateProject={() => setIsCreateProjectOpen(true)}
          onOpenTypeManager={() => setIsProjectTypeManagerOpen(true)}
          onOpenLabelManager={() => setIsProjectLabelManagerOpen(true)}
          onOpenDetail={handleOpenDetail}
          onQuickSync={handleQuickSync}
          onOpenFolder={(e, path) => handleOpenFolder(e, path)}
          onDeleteProject={handleDeleteProject}
          onUpdateProjectLabels={handleUpdateProjectLabels}
          onUpdateProjectScriptTemplate={handleUpdateProjectScriptTemplate}
        />
      )}

      {/* 2. DETAIL VIEW */}
      {viewMode === 'detail' && currentProject && (
        <ProjectDetailView
          currentProject={currentProject}
          projects={projects}
          projectLabels={projectLabels}
          scriptTemplates={scriptTemplates}
          selectedProjectId={selectedProjectId}
          folderMissing={folderMissing}
          muxSuccessNotice={muxSuccessNotice}
          srtInfo={srtInfo}
          sceneAudit={sceneAudit}
          isSyncing={syncProjectMutation.isPending}
          isMuxing={muxFinalVideoMutation.isPending}
          copiedPromptIndex={copiedPromptIndex}
          activeTtsTask={activeTtsTask}
          onBackToList={() => setViewMode('list')}
          onSelectProject={(id) => {
            setSelectedProjectId(id);
            setGlobalActiveProjectId(id);
            if (onSelectProject) onSelectProject(id);
          }}
          onUpdateLabels={handleUpdateProjectLabels}
          onUpdateScriptTemplate={handleUpdateProjectScriptTemplate}
          onOpenCreateProject={() => setIsCreateProjectOpen(true)}
          onManualSync={handleManualSync}
          onOpenFolder={(e) => handleOpenFolder(e)}
          onRecreateFolder={handleRecreateFolder}
          onOpenFolderRecovery={() => setIsFolderRecoveryOpen(true)}
          onToggleVerify={handleToggleVerify}
          onOpenScriptGen={() => setIsScriptGenModalOpen(true)}
          onOpenFileEditor={(filename, title) => setActiveEditor({ filename, title })}
          onOpenTTSModal={() => setIsTtsModalOpen(true)}
          onAudioUpload={handleAudioUpload}
          onOpenSrtPreview={() => setIsSrtModalOpen(true)}
          onSrtUpload={handleSrtUpload}
          onOpenPromptGen={() => setIsPromptGenModalOpen(true)}
          onOpenScenesFolder={() => handleOpenFolder(undefined, undefined, 'scenes')}
          onCheckScenes={handleManualSync}
          onSceneImagesUpload={handleSceneImagesUpload}
          onCopyPrompt={handleCopyPrompt}
          onOpenCapCutEditor={() => setIsCapCutEditorOpen(true)}
          onMuxVideo={handleMuxVideo}
          onFinalVideoUpload={handleFinalVideoUpload}
        />
      )}

      {/* 3. MODALS */}
      <ProjectTypeManagerModal
        isOpen={isProjectTypeManagerOpen}
        onClose={() => setIsProjectTypeManagerOpen(false)}
      />

      <ProjectLabelManagerModal
        isOpen={isProjectLabelManagerOpen}
        onClose={() => setIsProjectLabelManagerOpen(false)}
      />

      <CreateProjectModal
        isOpen={isCreateProjectOpen}
        onClose={() => setIsCreateProjectOpen(false)}
        onOpenTypeManager={() => {
          setIsCreateProjectOpen(false);
          setIsProjectTypeManagerOpen(true);
        }}
        onOpenLabelManager={() => {
          setIsCreateProjectOpen(false);
          setIsProjectLabelManagerOpen(true);
        }}
        onSuccess={(newProjectId) => {
          setSelectedProjectId(newProjectId);
          setGlobalActiveProjectId(newProjectId);
          if (onSelectProject) onSelectProject(newProjectId);
          setViewMode('detail');
        }}
      />

      {activeEditor && currentProject && (
        <FileEditorModal
          isOpen={true}
          onClose={() => setActiveEditor(null)}
          projectId={currentProject._id}
          filename={activeEditor.filename}
          title={activeEditor.title}
          onSaved={handleManualSync}
        />
      )}

      {isSrtModalOpen && currentProject && (
        <SrtPreviewModal
          isOpen={isSrtModalOpen}
          onClose={() => setIsSrtModalOpen(false)}
          projectId={currentProject._id}
        />
      )}

      {isScriptGenModalOpen && currentProject && (
        <ScriptGenModal
          isOpen={isScriptGenModalOpen}
          onClose={() => setIsScriptGenModalOpen(false)}
          projectId={currentProject._id}
          projectTitle={currentProject.title}
          defaultTemplateId={extractProjectScriptTemplateId(currentProject.scriptPromptTemplateId)}
          onSuccess={handleManualSync}
        />
      )}

      {isPromptGenModalOpen && currentProject && (
        <ImagePromptGenModal
          isOpen={isPromptGenModalOpen}
          onClose={() => setIsPromptGenModalOpen(false)}
          projectId={currentProject._id}
          projectTitle={currentProject.title}
          onSuccess={handleManualSync}
        />
      )}

      {isCapCutEditorOpen && currentProject && (
        <CapCutEditorModal
          isOpen={isCapCutEditorOpen}
          onClose={() => setIsCapCutEditorOpen(false)}
          projectId={currentProject._id}
          projectTitle={currentProject.title}
          targetStep="final_video"
          onSuccess={handleManualSync}
        />
      )}

      {isFolderRecoveryOpen && currentProject && (
        <FolderRecoveryModal
          isOpen={isFolderRecoveryOpen}
          onClose={() => setIsFolderRecoveryOpen(false)}
          projectId={currentProject._id}
          currentPath={currentProject.folderPath}
          onUpdated={handleManualSync}
        />
      )}

      {isTtsModalOpen && currentProject && (
        <Step2TTSModal
          isOpen={isTtsModalOpen}
          onClose={() => setIsTtsModalOpen(false)}
          projectId={currentProject._id}
          projectTitle={currentProject.title}
          activeTask={activeTtsTask}
          setActiveTask={setActiveTtsTask}
          onSuccessSaved={async () => {
            await handleManualSync();
            setActiveTtsTask(null);
          }}
        />
      )}
    </div>
  );
};

export default PipelinePage;
