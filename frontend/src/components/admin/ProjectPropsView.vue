<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { UnauthorizedError } from '../../services/auth.service'
import { getCurrentAssociationProject, type AssociationProjectDetail } from '../../services/project.service'
import { formatProjectDate } from '../../composables/admin/projectDate'
import ProjectPropsList from './ProjectPropsList.vue'

const props = defineProps<{ projectId: string, successMessage: string, associationName?: string }>()
const emit = defineEmits<{
  back: []
  edit: [id: string]
  complete: [project: AssociationProjectDetail, event: MouseEvent]
  reactivate: [project: AssociationProjectDetail, event: MouseEvent]
  loaded: [project: AssociationProjectDetail]
}>()
const router = useRouter()
const section = ref<HTMLElement | null>(null)
const project = ref<AssociationProjectDetail | null>(null)
const isLoading = ref(true)
const errorMessage = ref('')

async function loadProject(): Promise<void> {
  isLoading.value = true
  errorMessage.value = ''
  try {
    project.value = await getCurrentAssociationProject(props.projectId)
    emit('loaded', project.value)
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    errorMessage.value = error instanceof Error ? error.message : 'Projektet kunne ikke hentes.'
  } finally {
    isLoading.value = false
  }
}

onMounted(() => {
  section.value?.focus()
  void loadProject()
})
</script>

<template>
  <section ref="section" tabindex="-1" class="py-10" aria-label="Projektoplysninger">
    <button type="button" class="mb-8 font-semibold text-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('back')">
      ← Tilbage til projekter
    </button>
    <p v-if="successMessage" class="mt-5" role="status">{{ successMessage }}</p>
    <p v-if="isLoading" class="py-8 text-gray-medium" role="status">Henter projekt…</p>
    <div v-else-if="errorMessage" class="py-8 text-brand" role="alert">
      <p>{{ errorMessage }}</p>
      <button type="button" class="mt-3 underline" @click="loadProject">Prøv igen</button>
    </div>
    <div v-else-if="project">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <h2 class="min-w-0 break-words text-2xl font-bold">{{ project.name }}</h2>
        <div class="ml-auto flex flex-wrap justify-end gap-3">
          <button type="button" class="h-10 rounded border border-brand px-4 text-sm font-semibold text-brand hover:bg-[#f5eded] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('edit', project.id)">Redigér projekt</button>
          <button v-if="project.status === 'Aktivt'" type="button" class="h-10 rounded bg-brand px-4 text-sm font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('complete', project, $event)">Afslut projekt</button>
          <button v-else type="button" class="h-10 rounded bg-brand px-4 text-sm font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('reactivate', project, $event)">Genaktivér projekt</button>
        </div>
      </div>
      <dl class="mt-6 grid grid-cols-[minmax(0,200px)_minmax(0,1fr)] gap-x-6 gap-y-5">
        <div>
          <dt class="text-[12px] leading-4 text-gray-medium">Projektperiode</dt>
          <dd class="mt-1 text-[14px] leading-5">{{ formatProjectDate(project.startDate) }} – {{ formatProjectDate(project.endDate) }}</dd>
        </div>
        <div>
          <dt class="text-[12px] leading-4 text-gray-medium">Status</dt>
          <dd class="mt-1 text-[14px] leading-5">{{ project.status }}</dd>
        </div>
        <div class="col-span-2 min-w-0">
          <dt class="text-[12px] leading-4 text-gray-medium">Beskrivelse</dt>
          <dd class="mt-1 whitespace-pre-wrap break-words text-[14px] leading-5">{{ project.description.trim() ? project.description : 'Ingen beskrivelse' }}</dd>
        </div>
      </dl>
      <ProjectPropsList :project-id="project.id" :status="project.status" :association-name="associationName" :start-date="project.startDate" :end-date="project.endDate" />
    </div>
  </section>
</template>
