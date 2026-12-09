import React, { useState } from 'react';
import {
  Plus,
  RefreshCw,
  FolderOpen,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import {
  IVideoProject,
  IProjectLabel,
  IPromptTemplate,
  IProjectStepConfig,
  IActiveTtsTask,
  ISrtParseResult,
  ISceneAuditResult,
} from '../../lib/interface/index.js';
import { getMediaStreamUrl } from '../../lib/service/api.js';
import { ProjectTypeBadge } from '../../components/ProjectTypeBadge/index.js';
import {
  ProjectLabelBadge,
  ProjectLabelPicker,
  resolveProjectLabels,
  extractProjectLabelIds,
} from '../../components/ProjectLabelBadge/index.js';
import {
  ProjectScriptBadge,
  ProjectScriptPicker,
  resolveProjectScriptTemplate,
  extractProjectScriptTemplateId,
} from '../../components/ProjectScriptBadge/index.js';
import {
  getProjectConfiguredSteps,
  calculateCompletedSteps,
} from '../../components/TabPipelineTracker/pipelineUtils.js';

import {
  StepScriptCard,
  StepAudioCard,
  StepSrtCard,
  StepImagePromptsCard,
  StepScenesCard,
  StepAssembleCard,
  StepFinalVideoCard,
  StepVideoInfoCard,
} from './components/steps/index.js';
import { WatermarkRemoverModal } from '../../components/WatermarkRemoverModal/index.js';

interface ProjectDetailViewProps {
  currentProject: IVideoProject;
  projects: IVideoProject[];
  projectLabels: IProjectLabel[];
  scriptTemplates: IPromptTemplate[];
  selectedProjectId: string;
  folderMissing: boolean;
  muxSuccessNotice: string | null;
  srtInfo: ISrtParseResult | null;
  sceneAudit: ISceneAuditResult | null;
  isSyncing: boolean;
  isMuxing: boolean;
  copiedPromptIndex: string | null;
  activeTtsTask: IActiveTtsTask | null;
  onBackToList?: () => void;
  onSelectProject: (id: string) => void;
  onUpdateLabels: (projectId: string, labelIds: string[]) => void;
  onUpdateScriptTemplate: (
    projectId: string,
    scriptPromptTemplateId: string | null
  ) => void;
  onOpenCreateProject: () => void;
  onManualSync: () => void;
  onOpenFolder: (e?: React.MouseEvent) => void;
  onRecreateFolder: () => void;
  onOpenFolderRecovery: () => void;
  onToggleVerify: (stepKey: string, currentVal: boolean) => void;
  onOpenScriptGen: () => void;
  onOpenFileEditor: (filename: string, title: string) => void;
  onOpenTTSModal: () => void;
  onAudioUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenSrtPreview: () => void;
  onSrtUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenPromptGen: () => void;
  onOpenScenesFolder: () => void;
  onCheckScenes: () => void;
  onSceneImagesUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onCopyPrompt: (index: string, promptText: string) => void;
  onOpenCapCutEditor?: () => void;
  onMuxVideo: () => void;
  onFinalVideoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const ProjectDetailView: React.FC<ProjectDetailViewProps> = ({
  currentProject,
  projects,
  projectLabels,
  scriptTemplates,
  selectedProjectId,
  folderMissing,
  muxSuccessNotice,
  srtInfo,
  sceneAudit,
  isSyncing,
  isMuxing,
  copiedPromptIndex,
  activeTtsTask,
  onSelectProject,
  onUpdateLabels,
  onUpdateScriptTemplate,
  onOpenCreateProject,
  onManualSync,
  onOpenFolder,
  onRecreateFolder,
  onOpenFolderRecovery,
  onToggleVerify,
  onOpenScriptGen,
  onOpenFileEditor,
  onOpenTTSModal,
  onAudioUpload,
  onOpenSrtPreview,
  onSrtUpload,
  onOpenPromptGen,
  onOpenScenesFolder,
  onCheckScenes,
  onSceneImagesUpload,
  onCopyPrompt,
  onOpenCapCutEditor,
  onMuxVideo,
  onFinalVideoUpload,
}) => {
  const [isWatermarkModalOpen, setIsWatermarkModalOpen] = useState(false);
  const currentProjectMetrics = calculateCompletedSteps(currentProject);
  const configuredSteps = getProjectConfiguredSteps(currentProject);
  const resolvedScriptTemplate = resolveProjectScriptTemplate(
    currentProject.scriptPromptTemplateId,
    scriptTemplates
  );
  const selectedScriptTemplateId = extractProjectScriptTemplateId(
    currentProject.scriptPromptTemplateId
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Detail View Header Bar */}
      <div className="bg-studio-900 border border-studio-800 rounded-2xl p-3.5 sm:p-4 shadow-xl space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Project Switcher & Type */}
          <div className="flex items-center flex-wrap gap-2 flex-1 min-w-0">
            <div className="flex-1 min-w-[200px] max-w-md flex items-center gap-1.5">
              <select
                value={selectedProjectId}
                onChange={(e) => onSelectProject(e.target.value)}
                className="w-full bg-studio-950 border border-studio-700 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-100 focus:outline-none focus:border-indigo-500 cursor-pointer truncate"
              >
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.title} ({p.slug})
                  </option>
                ))}
              </select>

              <button
                onClick={onOpenCreateProject}
                title="Tạo dự án mới"
                className="p-1.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-300 hover:text-white transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {/* Project Type Badge */}
            <ProjectTypeBadge
              projectType={currentProject.projectTypeId}
              showStepCount={true}
              className="shrink-0"
            />

            {/* Project Script Badge & Picker */}
            {resolvedScriptTemplate && (
              <ProjectScriptBadge template={resolvedScriptTemplate} size="md" />
            )}
            <ProjectScriptPicker
              selectedId={selectedScriptTemplateId}
              allTemplates={scriptTemplates}
              onChange={(nextId) => onUpdateScriptTemplate(currentProject._id, nextId)}
              buttonLabel="Kịch bản"
              buttonTitle="Cập nhật kịch bản cho dự án"
            />

            {/* Project Labels & Picker */}
            {resolveProjectLabels(currentProject.labelIds, projectLabels).map((lbl) => (
              <ProjectLabelBadge key={lbl._id} label={lbl} size="md" />
            ))}
            <ProjectLabelPicker
              selectedIds={extractProjectLabelIds(currentProject.labelIds)}
              allLabels={projectLabels}
              onChange={(nextIds) => onUpdateLabels(currentProject._id, nextIds)}
              buttonLabel="Label"
              buttonTitle="Cập nhật label cho dự án"
            />
          </div>

          {/* Quick Actions in Detail View */}
          <div className="flex items-center flex-wrap gap-2 shrink-0">
            <button
              onClick={onManualSync}
              disabled={isSyncing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-850 hover:bg-studio-800 text-slate-200 text-xs font-medium border border-studio-700/60 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-indigo-400' : ''}`}
              />
              <span>Quét lại thư mục</span>
            </button>

            <button
              onClick={onOpenFolder}
              disabled={folderMissing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-850 hover:bg-studio-800 text-slate-200 text-xs font-medium border border-studio-700/60 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
              <span>Mở thư mục</span>
            </button>
          </div>
        </div>

        {/* Dynamic Progress Bar & Path Header */}
        <div className="pt-2.5 border-t border-studio-800/80 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-semibold text-slate-200 whitespace-nowrap">
              Tiến độ:{' '}
              <span className="text-indigo-400 font-bold">
                {currentProjectMetrics.completed}/{currentProjectMetrics.total} bước
              </span>{' '}
              ({currentProjectMetrics.percentage}%)
            </span>
            <div className="flex-1 sm:w-44 sm:flex-none bg-studio-950 rounded-full h-2 overflow-hidden border border-studio-800">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  currentProjectMetrics.completed === currentProjectMetrics.total
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                    : 'bg-gradient-to-r from-indigo-500 to-sky-400'
                }`}
                style={{ width: `${currentProjectMetrics.percentage}%` }}
              />
            </div>
          </div>

          <div className="text-[11px] text-slate-400 font-mono truncate max-w-md">
            Đường dẫn: <span className="text-slate-300">{currentProject.folderPath}</span>
          </div>
        </div>
      </div>

      {/* Broken Folder Alert Banner */}
      {folderMissing && (
        <div className="p-4 bg-rose-950/40 border border-rose-500/40 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-in fade-in">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="text-xs font-semibold text-rose-300">
                Thư mục dự án không tồn tại tại đường dẫn:
              </h4>
              <p className="text-[11px] text-slate-300 font-mono bg-rose-950/60 px-2 py-1 rounded-md inline-block">
                {currentProject.folderPath}
              </p>
              <p className="text-[11px] text-slate-400">
                Thư mục có thể đã bị xóa hoặc đổi tên ngoài Windows Explorer.
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2 shrink-0">
            <button
              onClick={onRecreateFolder}
              className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-md transition-colors"
            >
              Tạo lại cấu trúc thư mục
            </button>
            <button
              onClick={onOpenFolderRecovery}
              className="px-3.5 py-1.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-slate-200 text-xs font-medium border border-studio-700 transition-colors"
            >
              Cập nhật đường dẫn mới
            </button>
          </div>
        </div>
      )}

      {/* Mux Success Banner */}
      {muxSuccessNotice && (
        <div className="p-3 bg-emerald-950/50 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{muxSuccessNotice}</span>
        </div>
      )}

      {/* Dynamic Production Pipeline Steps Checklist */}
      <div className="space-y-4">
        {configuredSteps.map((stepConfig, stepIdx) => {
          const stepNumber = stepIdx + 1;

          if (stepConfig.key === 'step1_script') {
            return (
              <StepScriptCard
                key={stepConfig.key}
                stepNumber={stepNumber}
                stepConfig={stepConfig}
                completed={currentProject.steps.step1_script.completed}
                verifiedByUser={currentProject.steps.step1_script.verifiedByUser}
                onToggleVerify={() =>
                  onToggleVerify('step1_script', currentProject.steps.step1_script.verifiedByUser)
                }
                onOpenScriptGen={onOpenScriptGen}
                onOpenFileEditor={() =>
                  onOpenFileEditor('script.txt', 'Biên tập File Kịch Bản (script.txt)')
                }
              />
            );
          }

          if (stepConfig.key === 'step2_audio') {
            return (
              <StepAudioCard
                key={stepConfig.key}
                stepNumber={stepNumber}
                stepConfig={stepConfig}
                completed={currentProject.steps.step2_audio.completed}
                verifiedByUser={currentProject.steps.step2_audio.verifiedByUser}
                fileName={currentProject.steps.step2_audio.fileName || 'audio.mp3'}
                streamUrl={getMediaStreamUrl(
                  currentProject._id,
                  currentProject.steps.step2_audio.fileName || 'audio.mp3'
                )}
                isScriptCompleted={currentProject.steps.step1_script.completed}
                activeTtsTask={activeTtsTask}
                projectId={currentProject._id}
                onToggleVerify={() =>
                  onToggleVerify('step2_audio', currentProject.steps.step2_audio.verifiedByUser)
                }
                onOpenTTSModal={onOpenTTSModal}
                onAudioUpload={onAudioUpload}
              />
            );
          }

          if (stepConfig.key === 'step3_srt') {
            return (
              <StepSrtCard
                key={stepConfig.key}
                stepNumber={stepNumber}
                stepConfig={stepConfig}
                completed={currentProject.steps.step3_srt.completed}
                verifiedByUser={currentProject.steps.step3_srt.verifiedByUser}
                srtInfo={srtInfo}
                onToggleVerify={() =>
                  onToggleVerify('step3_srt', currentProject.steps.step3_srt.verifiedByUser)
                }
                onOpenSrtPreview={onOpenSrtPreview}
                onSrtUpload={onSrtUpload}
              />
            );
          }

          if (stepConfig.key === 'step4_imagePrompts') {
            return (
              <StepImagePromptsCard
                key={stepConfig.key}
                stepNumber={stepNumber}
                stepConfig={stepConfig}
                completed={currentProject.steps.step4_imagePrompts.completed}
                verifiedByUser={currentProject.steps.step4_imagePrompts.verifiedByUser}
                totalExpectedScenes={currentProject.steps.step4_imagePrompts.totalExpectedScenes}
                isSrtCompleted={currentProject.steps.step3_srt.completed}
                onToggleVerify={() =>
                  onToggleVerify(
                    'step4_imagePrompts',
                    currentProject.steps.step4_imagePrompts.verifiedByUser
                  )
                }
                onOpenPromptGen={onOpenPromptGen}
                onOpenFileEditor={() =>
                  onOpenFileEditor(
                    'image_prompts.txt',
                    'Biên tập File Prompt Ảnh (image_prompts.txt)'
                  )
                }
              />
            );
          }

          if (stepConfig.key === 'step5_scenesFolder') {
            return (
              <StepScenesCard
                key={stepConfig.key}
                projectId={currentProject._id}
                flowProjectId={currentProject.flowProjectId}
                flowProjectUrl={currentProject.flowProjectUrl}
                stepNumber={stepNumber}
                stepConfig={stepConfig}
                completed={currentProject.steps.step5_scenesFolder.completed}
                verifiedByUser={currentProject.steps.step5_scenesFolder.verifiedByUser}
                sceneAudit={sceneAudit}
                isSyncing={isSyncing}
                copiedPromptIndex={copiedPromptIndex}
                onToggleVerify={() =>
                  onToggleVerify(
                    'step5_scenesFolder',
                    currentProject.steps.step5_scenesFolder.verifiedByUser
                  )
                }
                onOpenScenesFolder={onOpenScenesFolder}
                onCheckScenes={onCheckScenes}
                onSceneImagesUpload={onSceneImagesUpload}
                onCopyPrompt={onCopyPrompt}
                onOpenWatermarkRemover={() => setIsWatermarkModalOpen(true)}
              />
            );
          }

          if (stepConfig.key === 'step6_assembledVideo') {
            return (
              <StepAssembleCard
                key={stepConfig.key}
                projectId={currentProject._id}
                stepNumber={stepNumber}
                stepConfig={stepConfig}
                completed={currentProject.steps.step6_assembledVideo.completed}
                verifiedByUser={currentProject.steps.step6_assembledVideo.verifiedByUser}
                fileName={currentProject.steps.step6_assembledVideo.fileName}
                hasBlackPlaceholders={
                  currentProject.steps.step6_assembledVideo.hasBlackPlaceholders
                }
                onToggleVerify={() =>
                  onToggleVerify(
                    'step6_assembledVideo',
                    currentProject.steps.step6_assembledVideo.verifiedByUser
                  )
                }
                onSavedToProject={onManualSync}
              />
            );
          }

          if (stepConfig.key === 'step7_finalVideo') {
            const canFastMux =
              currentProject.steps.step2_audio.completed &&
              currentProject.steps.step6_assembledVideo.completed;

            return (
              <StepFinalVideoCard
                key={stepConfig.key}
                stepNumber={stepNumber}
                stepConfig={stepConfig}
                completed={currentProject.steps.step7_finalVideo.completed}
                verifiedByUser={currentProject.steps.step7_finalVideo.verifiedByUser}
                canFastMux={canFastMux}
                isMuxing={isMuxing}
                videoStreamUrl={getMediaStreamUrl(currentProject._id, 'final_video.mp4')}
                onToggleVerify={() =>
                  onToggleVerify(
                    'step7_finalVideo',
                    currentProject.steps.step7_finalVideo.verifiedByUser
                  )
                }
                onMuxVideo={onMuxVideo}
                onFinalVideoUpload={onFinalVideoUpload}
                onOpenCapCutEditor={onOpenCapCutEditor}
              />
            );
          }

          if (stepConfig.key === 'step8_videoInfo') {
            return (
              <StepVideoInfoCard
                key={stepConfig.key}
                projectId={currentProject._id}
                stepNumber={stepNumber}
                stepConfig={stepConfig}
                videoInfo={currentProject.steps.step8_videoInfo}
                onToggleVerify={() =>
                  onToggleVerify(
                    'step8_videoInfo',
                    Boolean(currentProject.steps.step8_videoInfo?.verifiedByUser)
                  )
                }
              />
            );
          }

          return null;
        })}
      </div>

      <WatermarkRemoverModal
        isOpen={isWatermarkModalOpen}
        onClose={() => setIsWatermarkModalOpen(false)}
        projectId={currentProject._id}
        projectTitle={currentProject.title}
        onCompleted={onCheckScenes}
      />
    </div>
  );
};
