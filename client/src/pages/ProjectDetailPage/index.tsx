import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAtom } from 'jotai';
import { activeProjectIdAtom, activeProjectTitleAtom } from '../../atoms/index.js';
import { IActiveTtsTask } from '../../lib/interface/index.js';
import { getTTSTaskStatus } from '../../lib/service/api.js';
import {
  useProjectsQuery,
  useProjectQuery,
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

import { ProjectDetailView } from '../PipelinePage/ProjectDetailView.js';
import { NotFoundPage } from '../NotFoundPage/index.js';
import { FileEditorModal } from '../../components/FileEditorModal/index.js';
import { SrtPreviewModal } from '../../components/SrtPreviewModal/index.js';
import { ScriptGenModal } from '../../components/ScriptGenModal/index.js';
import { ImagePromptGenModal } from '../../components/ImagePromptGenModal/index.js';
import { CapCutEditorModal } from '../../components/CapCutEditorModal/index.js';
import { FolderRecoveryModal } from '../../components/FolderRecoveryModal/index.js';
import { Step2TTSModal } from '../../components/Step2TTSModal/index.js';
import { CreateProjectModal } from '../../components/CreateProjectModal/index.js';
import { extractProjectScriptTemplateId } from '../../components/ProjectScriptBadge/index.js';

export const ProjectDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [, setGlobalActiveProjectId] = useAtom(activeProjectIdAtom);
  const [, setGlobalActiveProjectTitle] = useAtom(activeProjectTitleAtom);

  // Synchronize global active project id
  useEffect(() => {
    if (id) {
      setGlobalActiveProjectId(id);
    }
  }, [id, setGlobalActiveProjectId]);

  // Project query
  const {
    data: projectDetailData,
    isLoading: isLoadingProject,
    isError,
  } = useProjectQuery(id || null);

  const { data: projects = [] } = useProjectsQuery();
  const { data: projectLabels = [] } = useProjectLabelsQuery();
  const { data: scriptTemplates = [] } = usePromptsQuery('SCRIPT');

  const currentProject = projectDetailData?.project || null;
  const folderMissing = projectDetailData?.folderMissing || false;

  // Synchronize active project title to header
  useEffect(() => {
    setGlobalActiveProjectTitle(currentProject?.title || null);
    return () => setGlobalActiveProjectTitle(null);
  }, [currentProject?.title, setGlobalActiveProjectTitle]);

  // SRT and Scene Audit
  const { data: srtInfo = null } = useSrtInfoQuery(
    id && currentProject?.steps?.step3_srt?.completed ? id : null
  );

  const { data: sceneAudit = null } = useAuditScenesQuery(
    id && currentProject?.steps?.step4_imagePrompts?.completed ? id : null
  );

  // Mutations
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

  // Local UI State
  const [copiedPromptIndex, setCopiedPromptIndex] = useState<string | null>(null);
  const [muxSuccessNotice, setMuxSuccessNotice] = useState<string | null>(null);

  // Modal states
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);
  const [activeEditor, setActiveEditor] = useState<{ filename: string; title: string } | null>(null);
  const [isScriptGenModalOpen, setIsScriptGenModalOpen] = useState(false);
  const [isSrtModalOpen, setIsSrtModalOpen] = useState(false);
  const [isPromptGenModalOpen, setIsPromptGenModalOpen] = useState(false);
  const [isCapCutEditorOpen, setIsCapCutEditorOpen] = useState(false);
  const [isFolderRecoveryOpen, setIsFolderRecoveryOpen] = useState(false);
  const [isTtsModalOpen, setIsTtsModalOpen] = useState(false);
  const [activeTtsTask, setActiveTtsTask] = useState<IActiveTtsTask | null>(null);

  // Background polling for TTS task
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

  // Handlers
  const handleManualSync = async () => {
    if (!id || syncProjectMutation.isPending) return;
    try {
      await syncProjectMutation.mutateAsync(id);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi quét thư mục');
    }
  };

  const handleRecreateFolder = async () => {
    if (!id) return;
    try {
      await recreateFolderMutation.mutateAsync(id);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi tạo lại cấu trúc thư mục');
    }
  };

  const handleToggleVerify = async (stepKey: string, currentVal: boolean) => {
    if (!id) return;
    try {
      await toggleVerifyMutation.mutateAsync({
        id,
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
      navigate('/project');
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi xóa dự án');
    }
  };

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    try {
      await uploadAudioMutation.mutateAsync({ projectId: id, file });
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi tải file audio');
    }
  };

  const handleSrtUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    try {
      await uploadSrtMutation.mutateAsync({ projectId: id, file });
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi tải file SRT');
    }
  };

  const handleSceneImagesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !id) return;
    try {
      await uploadSceneImagesMutation.mutateAsync({ projectId: id, files });
      alert(`Đã tải lên ${files.length} ảnh vào scenes/ thành công!`);
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi tải ảnh');
    }
  };

  const handleFinalVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    try {
      await uploadFinalVideoMutation.mutateAsync({ projectId: id, file });
      alert('Tải lên video thành phẩm thành công!');
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi tải video');
    }
  };

  const handleMuxVideo = async () => {
    if (!id) return;
    try {
      setMuxSuccessNotice(null);
      const res = await muxFinalVideoMutation.mutateAsync(id);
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

  // 1. Check if ID is completely missing
  if (!id) {
    return <NotFoundPage message="Không có mã định danh ID của dự án." />;
  }

  // 2. Loading state
  if (isLoadingProject) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3 text-slate-400">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        <span className="text-sm font-medium">Đang tải thông tin chi tiết dự án...</span>
      </div>
    );
  }

  // 3. Error or Project Not Found => 404
  if (isError || !currentProject) {
    return (
      <NotFoundPage
        message={`Không tìm thấy dự án với ID "${id}". Dự án này có thể đã bị xóa hoặc đường dẫn không hợp lệ.`}
      />
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <ProjectDetailView
        currentProject={currentProject}
        projects={projects}
        projectLabels={projectLabels}
        scriptTemplates={scriptTemplates}
        selectedProjectId={id}
        folderMissing={folderMissing}
        muxSuccessNotice={muxSuccessNotice}
        srtInfo={srtInfo}
        sceneAudit={sceneAudit}
        isSyncing={syncProjectMutation.isPending}
        isMuxing={muxFinalVideoMutation.isPending}
        copiedPromptIndex={copiedPromptIndex}
        activeTtsTask={activeTtsTask}
        onBackToList={() => navigate('/project')}
        onSelectProject={(newId) => navigate(`/project/detail/${newId}`)}
        onUpdateLabels={handleUpdateProjectLabels}
        onUpdateScriptTemplate={handleUpdateProjectScriptTemplate}
        onOpenCreateProject={() => setIsCreateProjectOpen(true)}
        onManualSync={handleManualSync}
        onOpenFolder={(e) => handleOpenFolder(e)}
        onRecreateFolder={handleRecreateFolder}
        onOpenFolderRecovery={() => setIsFolderRecoveryOpen(true)}
        onToggleVerify={handleToggleVerify}
        onOpenScriptGen={() => setIsScriptGenModalOpen(true)}
        onOpenFileEditor={(filename: string, title: string) =>
          setActiveEditor({ filename, title })
        }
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

      {/* Modals */}
      <CreateProjectModal
        isOpen={isCreateProjectOpen}
        onClose={() => setIsCreateProjectOpen(false)}
        onSuccess={(newId) => navigate(`/project/detail/${newId}`)}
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

export default ProjectDetailPage;
