<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { UnauthorizedError } from '../../services/auth.service'
import { getCurrentAssociationProject, type AssociationProjectDetail } from '../../services/project.service'
import { formatProjectDate } from '../../composables/admin/projectDate'

const props = defineProps<{ projectId: string, successMessage: string }>()
const emit = defineEmits<{
  back: []
  edit: [id: string]
  complete: [project: AssociationProjectDetail, event: MouseEvent]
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
        </div>
      </div>
      <p class="mt-3 text-gray-medium">Projektperiode</p>
      <p class="mt-1">{{ formatProjectDate(project.startDate) }} – {{ formatProjectDate(project.endDate) }}</p>
      <p class="mt-5 text-gray-medium">Beskrivelse</p>
      <p class="mt-1 whitespace-pre-wrap break-words">{{ project.description.trim() ? project.description : 'Ingen beskrivelse' }}</p>
      <p class="mt-5 text-gray-medium">Status</p>
      <p class="mt-1">{{ project.status }}</p>
      <div class="mt-8 border-t border-[#e2e0e0] py-6">
        <h3 class="mb-3 text-xl font-bold">Rekvisitliste</h3>
        <p class="text-gray-medium">Rekvisitlisten er endnu ikke tilgængelig. Tilknytning af rekvisitter kommer senere.</p>
      </div>
    </div>
  </section>
</template>
