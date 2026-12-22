import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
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
  useProjectsQuery,
  useProjectTypesQuery,
  useProjectLabelsQuery,
  usePromptsQuery,
  useSyncProjectMutation,
  useUpdateProjectLabelsMutation,
  useUpdateProjectScriptTemplateMutation,
  useDeleteProjectMutation,
  useOpenFolderMutation,
} from '../../lib/hook/queries/index.js';
import { ProjectListView } from '../PipelinePage/ProjectListView.js';
import { ProjectTypeManagerModal } from '../../components/ProjectTypeManagerModal/index.js';
import { ProjectLabelManagerModal } from '../../components/ProjectLabelManagerModal/index.js';
import { extractProjectLabelIds } from '../../components/ProjectLabelBadge/index.js';
import { extractProjectScriptTemplateId } from '../../components/ProjectScriptBadge/index.js';
import { CreateProjectModal } from '../../components/CreateProjectModal/index.js';
import { calculateCompletedSteps } from '../../components/TabPipelineTracker/pipelineUtils.js';

export const ProjectsPage: React.FC = () => {
  const navigate = useNavigate();

  // Jotai Filter States
  const [, setGlobalActiveProjectId] = useAtom(activeProjectIdAtom);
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

  const [syncingProjectId, setSyncingProjectId] = useState<string | null>(null);

  // Queries & Mutations
  const { data: projects = [], isLoading: isLoadingProjects } = useProjectsQuery();
  const { data: projectTypes = [] } = useProjectTypesQuery();
  const { data: projectLabels = [] } = useProjectLabelsQuery();
  const { data: scriptTemplates = [] } = usePromptsQuery('SCRIPT');

  const syncProjectMutation = useSyncProjectMutation();
  const updateProjectLabelsMutation = useUpdateProjectLabelsMutation();
  const updateProjectScriptTemplateMutation = useUpdateProjectScriptTemplateMutation();
  const deleteProjectMutation = useDeleteProjectMutation();
  const openFolderMutation = useOpenFolderMutation();

  // Filter & Sort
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

  const handleUpdateProjectLabels = async (projectId: string, labelIds: string[]) => {
    try {
      await updateProjectLabelsMutation.mutateAsync({ id: projectId, labelIds });
    } catch (err: any) {
      alert(err.response?.data?.error || 'Không thể cập nhật label cho dự án');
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

  const handleOpenDetail = (projectId: string) => {
    setGlobalActiveProjectId(projectId);
    navigate(`/project/detail/${projectId}`);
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

  const handleOpenFolder = async (e: React.MouseEvent, folderPath: string) => {
    e.stopPropagation();
    try {
      await openFolderMutation.mutateAsync(folderPath);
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
    } catch (err: any) {
      alert(err.response?.data?.error || 'Lỗi khi xóa dự án');
    }
  };

  return (
    <div className="w-full max-w-[1680px] mx-auto px-5 py-4 space-y-4">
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
        onOpenFolder={handleOpenFolder}
        onDeleteProject={handleDeleteProject}
        onUpdateProjectLabels={handleUpdateProjectLabels}
        onUpdateProjectScriptTemplate={handleUpdateProjectScriptTemplate}
      />

      {/* Project Type Manager Modal */}
      <ProjectTypeManagerModal
        isOpen={isProjectTypeManagerOpen}
        onClose={() => setIsProjectTypeManagerOpen(false)}
      />

      {/* Project Label Manager Modal */}
      <ProjectLabelManagerModal
        isOpen={isProjectLabelManagerOpen}
        onClose={() => setIsProjectLabelManagerOpen(false)}
      />

      {/* Create Project Modal */}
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
          setGlobalActiveProjectId(newProjectId);
          navigate(`/project/detail/${newProjectId}`);
        }}
      />
    </div>
  );
};

export default ProjectsPage;
