<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import ProjectForm from '../../components/admin/ProjectForm.vue'
import CompleteProjectDialog from '../../components/admin/CompleteProjectDialog.vue'
import ProjectPropsView from '../../components/admin/ProjectPropsView.vue'
import { formatProjectDate } from '../../composables/admin/projectDate'
import { useDanishToday } from '../../composables/useDanishToday'
import { UnauthorizedError } from '../../services/auth.service'
import { completeCurrentAssociationProject, reactivateCurrentAssociationProject, getCurrentAssociationProjects, ProjectCompletionConflictError, ProjectCompletionUncertainError, ProjectReactivationConflictError, ProjectReactivationUncertainError, type AssociationProject } from '../../services/project.service'

defineProps<{ associationName?: string }>()
const router = useRouter()
const { today } = useDanishToday()
const projects = ref<AssociationProject[]>([])
const selectedStatus = ref<AssociationProject['status']>('Aktivt')
const isLoading = ref(true)
const errorMessage = ref('')
const successMessage = ref('')
const isCreating = ref(false)
const editingId = ref<string | null>(null)
const selectedProjectId = ref<string | null>(null)
const detailVersion = ref(0)
const overviewNeedsRefresh = ref(false)
const projectsHeading = ref<HTMLElement | null>(null)
const completingProject = ref<AssociationProject | null>(null)
const isCompleting = ref(false)
const completionError = ref('')
const mustRefresh = ref(false)
const completionTrigger = ref<HTMLButtonElement | null>(null)
const createButton = ref<HTMLButtonElement | null>(null)
let loadRequest = 0
const visibleProjects = computed(() => {
  const visible = projects.value.filter((project) => project.status === selectedStatus.value)
  if (selectedStatus.value !== 'Aktivt') return visible
  return visible.sort((a, b) => Number(b.endDate < today.value) - Number(a.endDate < today.value))
})

async function closeForm(refresh = false): Promise<void> {
  isCreating.value = false
  editingId.value = null
  if (selectedProjectId.value) {
    if (refresh) overviewNeedsRefresh.value = true
    return
  }
  await nextTick()
  createButton.value?.focus()
  if (refresh) await loadProjects()
}

async function projectCreated(): Promise<void> {
  selectedStatus.value = 'Aktivt'
  successMessage.value = 'Projektet er oprettet.'
  await closeForm(true)
}

function openForm(): void {
  successMessage.value = ''
  isCreating.value = true
}

function editProject(id: string): void {
  successMessage.value = ''
  editingId.value = id
}

async function closeProjectProps(): Promise<void> {
  selectedProjectId.value = null
  successMessage.value = ''
  if (overviewNeedsRefresh.value) {
    overviewNeedsRefresh.value = false
    await loadProjects()
  }
  await nextTick()
  projectsHeading.value?.focus()
}

function showProject(project: AssociationProject): void {
  successMessage.value = ''
  selectedProjectId.value = project.id
}

function projectLoaded(project: AssociationProject): void {
  const listed = projects.value.find((entry) => entry.id === project.id)
  if (!listed || listed.name !== project.name || listed.startDate !== project.startDate
    || listed.endDate !== project.endDate || listed.status !== project.status) {
    overviewNeedsRefresh.value = true
  }
  selectedStatus.value = project.status
}

function openCompletion(project: AssociationProject, event: MouseEvent): void {
  completionTrigger.value = event.currentTarget instanceof HTMLButtonElement ? event.currentTarget : null
  completionError.value = ''
  mustRefresh.value = false
  successMessage.value = ''
  completingProject.value = project
}

async function closeCompletion(refresh = false): Promise<void> {
  if (isCompleting.value) return
  completingProject.value = null
  if (refresh) {
    overviewNeedsRefresh.value = true
    detailVersion.value++
  }
  await nextTick()
  if (completionTrigger.value?.isConnected) completionTrigger.value.focus()
  else projectsHeading.value?.focus()
}

async function completeProject(): Promise<void> {
  if (!completingProject.value || isCompleting.value || mustRefresh.value) return
  isCompleting.value = true
  completionError.value = ''
  try {
    const reactivate = completingProject.value.status === 'Afsluttet'
    if (reactivate) await reactivateCurrentAssociationProject(completingProject.value.id)
    else await completeCurrentAssociationProject(completingProject.value.id)
    completingProject.value = null
    successMessage.value = reactivate ? 'Projektet er genaktiveret.' : 'Projektet er afsluttet.'
    overviewNeedsRefresh.value = true
    detailVersion.value++
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    mustRefresh.value = error instanceof ProjectCompletionUncertainError || error instanceof ProjectCompletionConflictError
      || error instanceof ProjectReactivationUncertainError || error instanceof ProjectReactivationConflictError
    completionError.value = error instanceof Error ? error.message : 'Projektets status kunne ikke ændres.'
  } finally {
    isCompleting.value = false
  }
}

async function projectUpdated(): Promise<void> {
  successMessage.value = 'Projektet er opdateret.'
  overviewNeedsRefresh.value = true
  await closeForm()
}

async function loadProjects(): Promise<void> {
  const requestId = ++loadRequest
  isLoading.value = true
  errorMessage.value = ''
  try {
    const result = await getCurrentAssociationProjects()
    if (requestId === loadRequest) projects.value = result
  } catch (error) {
    if (requestId !== loadRequest) return
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    errorMessage.value = error instanceof Error ? error.message : 'Projekterne kunne ikke hentes.'
  } finally {
    if (requestId === loadRequest) isLoading.value = false
  }
}

onMounted(loadProjects)
</script>

<template>
  <ProjectForm v-if="isCreating || editingId" :project-id="editingId ?? undefined" @cancel="closeForm" @created="projectCreated" @updated="projectUpdated" />
  <ProjectPropsView v-else-if="selectedProjectId" :key="detailVersion" :project-id="selectedProjectId" :association-name="associationName"
    :success-message="successMessage" @back="closeProjectProps" @edit="editProject" @complete="openCompletion" @reactivate="openCompletion" @loaded="projectLoaded" />
  <section v-else class="py-10" aria-labelledby="projects-heading">
    <div class="flex flex-wrap items-center justify-between gap-5">
      <div>
        <h2 id="projects-heading" ref="projectsHeading" tabindex="-1" class="text-xl font-bold text-brand">Projekter</h2>
        <p class="mt-3 text-base text-gray-medium">Saml rekvisitter til foreningens forestillinger og andre projekter.</p>
      </div>
      <button ref="createButton" type="button" class="action-button rounded bg-brand font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="openForm">
        + Opret projekt
      </button>
    </div>
    <p v-if="successMessage" class="mt-5" role="status">{{ successMessage }}</p>

    <div class="mt-10 flex flex-wrap gap-7 border-b border-[#e2e0e0]" aria-label="Projektstatus">
      <button v-for="status in (['Aktivt', 'Afsluttet'] as const)" :key="status" type="button"
        class="border-b-2 py-4 text-base focus-visible:outline-2 focus-visible:outline-brand"
        :class="selectedStatus === status ? 'border-brand font-bold text-brand' : 'border-transparent text-gray-medium'"
        :aria-pressed="selectedStatus === status" @click="selectedStatus = status">
        {{ status === 'Aktivt' ? 'Aktive projekter' : 'Afsluttede projekter' }}
      </button>
    </div>
    <p v-if="isLoading" class="py-8 text-gray-medium" role="status">Henter projekter…</p>
    <div v-else-if="errorMessage" class="py-8 text-brand" role="alert">
      <p>{{ errorMessage }}</p>
      <button type="button" class="mt-3 underline" @click="loadProjects">Prøv igen</button>
    </div>
    <p v-else-if="!visibleProjects.length" class="py-8 text-gray-medium">
      {{ selectedStatus === 'Aktivt' ? 'Der er ingen aktive projekter.' : 'Der er ingen afsluttede projekter.' }}
    </p>
    <ul v-else>
      <li v-for="project in visibleProjects" :key="project.id" class="grid items-center gap-4 border-b border-[#e2e0e0] py-7 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
        <h3 class="min-w-0 text-lg font-bold">
          <button type="button" class="max-w-full cursor-pointer break-words text-left hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="showProject(project)">
            {{ project.name }}
          </button>
        </h3>
        <div>
          <p class="text-sm text-gray-medium">Projektperiode</p>
          <p class="mt-1">{{ formatProjectDate(project.startDate) }} – {{ formatProjectDate(project.endDate) }}</p>
          <p v-if="project.status === 'Aktivt' && project.endDate < today" class="mt-2 text-sm text-amber-900" role="status">
            Projektperioden er udløbet, men projektet er stadig aktivt.
          </p>
        </div>
        <button type="button" class="text-brand underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" :aria-label="`Se projekt ${project.name}`" @click="showProject(project)">
          Se projekt <span aria-hidden="true">→</span>
        </button>
      </li>
    </ul>
  </section>
  <CompleteProjectDialog v-if="completingProject" :name="completingProject.name" :is-saving="isCompleting"
    :error="completionError" :must-refresh="mustRefresh" :reactivate="completingProject.status === 'Afsluttet'" @cancel="closeCompletion()" @refresh="closeCompletion(true)" @confirm="completeProject" />
</template>
