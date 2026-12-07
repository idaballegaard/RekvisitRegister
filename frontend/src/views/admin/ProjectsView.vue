<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import ProjectForm from '../../components/admin/ProjectForm.vue'
import { UnauthorizedError } from '../../services/auth.service'
import { getCurrentAssociationProjects, type AssociationProject } from '../../services/project.service'

const router = useRouter()
const projects = ref<AssociationProject[]>([])
const selectedStatus = ref<AssociationProject['status']>('Aktivt')
const isLoading = ref(true)
const errorMessage = ref('')
const successMessage = ref('')
const isCreating = ref(false)
const editingId = ref<string | null>(null)
const createButton = ref<HTMLButtonElement | null>(null)
let loadRequest = 0
const visibleProjects = computed(() => projects.value.filter((project) => project.status === selectedStatus.value))

async function closeForm(refresh = false): Promise<void> {
  isCreating.value = false
  editingId.value = null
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

async function projectUpdated(): Promise<void> {
  successMessage.value = 'Projektet er opdateret.'
  await closeForm(true)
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

function formatDate(date: string): string {
  return new Intl.DateTimeFormat('da-DK', {
    day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00.000Z`))
}

onMounted(loadProjects)
</script>

<template>
  <ProjectForm v-if="isCreating || editingId" :project-id="editingId ?? undefined" @cancel="closeForm" @created="projectCreated" @updated="projectUpdated" />
  <section v-else class="py-10" aria-labelledby="projects-heading">
    <div class="flex flex-wrap items-center justify-between gap-5">
      <div>
        <h2 id="projects-heading" class="text-xl font-bold text-brand">Projekter</h2>
        <p class="mt-3 text-base text-gray-medium">Saml rekvisitter til foreningens forestillinger og andre projekter.</p>
      </div>
      <button ref="createButton" type="button" class="rounded bg-brand px-5 py-3 font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="openForm">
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
        <h3 class="break-words text-lg font-bold">{{ project.name }}</h3>
        <div>
          <p class="text-sm text-gray-medium">Projektperiode</p>
          <p class="mt-1">{{ formatDate(project.startDate) }} – {{ formatDate(project.endDate) }}</p>
        </div>
        <div class="flex flex-wrap gap-5">
          <button type="button" class="text-brand underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" :aria-label="`Redigér projekt ${project.name}`" @click="editProject(project.id)">Redigér</button>
          <button type="button" disabled title="Rekvisitlisten kommer senere" class="text-gray-medium underline disabled:cursor-not-allowed">
            Se rekvisitliste <span aria-hidden="true">→</span>
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>
