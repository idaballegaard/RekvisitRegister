<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { formatProjectDate } from '../../../composables/admin/projectDate'
import { UnauthorizedError } from '../../../services/auth.service'
import { getCurrentAssociationProjects, type AssociationProject } from '../../../services/project.service'
import { addProjectProp, getProjectProps } from '../../../services/project-prop.service'
import type { ProjectProp } from '../../../services/project-prop.service'
import ProjectReservationControl from '../ProjectReservationControl.vue'
import StyledDropdown from '../../StyledDropdown.vue'

const props = defineProps<{ propId: string }>()
const router = useRouter()
const projects = ref<AssociationProject[]>([])
const selected = ref('')
const loading = ref(true)
const checking = ref(false)
const saving = ref(false)
const alreadyAdded = ref(false)
const selectedProp = ref<ProjectProp | undefined>()
const projectsError = ref('')
const listError = ref('')
const saveError = ref('')
const success = ref('')
const activeProjects = computed(() => projects.value.filter((project) => project.status === 'Aktivt'))
const projectOptions = computed(() => [
  { value: '', label: 'Vælg projekt', disabled: true },
  ...activeProjects.value.map((project) => ({
    value: project.id,
    label: `${project.name} (${formatProjectDate(project.startDate)} – ${formatProjectDate(project.endDate)})`,
  })),
])
let checkVersion = 0

async function errorMessage(error: unknown, fallback: string): Promise<string> {
  if (error instanceof UnauthorizedError) {
    await router.replace({ name: 'login' })
    return ''
  }
  return error instanceof Error ? error.message : fallback
}

async function loadProjects(): Promise<void> {
  loading.value = true
  projectsError.value = ''
  try {
    projects.value = await getCurrentAssociationProjects()
  } catch (error) {
    projectsError.value = await errorMessage(error, 'Projekterne kunne ikke hentes.')
  } finally {
    loading.value = false
  }
}

async function checkList(): Promise<void> {
  const projectId = selected.value
  const version = ++checkVersion
  alreadyAdded.value = false
  selectedProp.value = undefined
  listError.value = ''
  saveError.value = ''
  success.value = ''
  if (!projectId) {
    checking.value = false
    return
  }
  checking.value = true
  try {
    const list = await getProjectProps(projectId)
    if (version === checkVersion) {
      selectedProp.value = list.find((item) => item.propId === props.propId)
      alreadyAdded.value = !!selectedProp.value
    }
  } catch (error) {
    if (version === checkVersion) listError.value = await errorMessage(error, 'Projektlisten kunne ikke hentes.')
  } finally {
    if (version === checkVersion) checking.value = false
  }
}

async function add(): Promise<void> {
  if (!selected.value || checking.value || saving.value || listError.value || alreadyAdded.value) return
  saving.value = true
  saveError.value = ''
  try {
    await addProjectProp(selected.value, props.propId)
    await checkList()
    if (!listError.value) success.value = 'Rekvisitten er tilføjet til projektets rekvisitliste.'
  } catch (error) {
    saveError.value = await errorMessage(error, 'Rekvisitten kunne ikke tilføjes.')
    if (saveError.value) listError.value = 'Opdatér projektlisten, før du prøver igen.'
  } finally {
    saving.value = false
  }
}

watch(selected, () => { void checkList() })
onMounted(loadProjects)
</script>

<template>
  <section class="mt-8 border-t border-[#e2e0e0] pt-6" aria-labelledby="prop-project-heading">
    <h2 id="prop-project-heading" class="text-xl font-bold text-brand">Tilføj til rekvisitliste</h2>
    <p class="mt-3 text-sm text-gray-medium">Vælg et aktivt projekt for at planlægge brugen af rekvisitten. Det opretter ikke en reservation.</p>
    <p v-if="loading" class="mt-3 text-sm text-gray-medium" role="status">Henter projekter…</p>
    <div v-else-if="projectsError" class="mt-3 text-sm text-brand" role="alert">
      <p>{{ projectsError }}</p>
      <button type="button" class="mt-2 underline" @click="loadProjects">Prøv igen</button>
    </div>
    <p v-else-if="!activeProjects.length" class="mt-3 text-sm text-gray-medium">Der er ingen aktive projekter.</p>
    <div v-else class="mt-4 grid max-w-xl gap-3">
      <label for="prop-project-choice" class="text-sm text-gray-medium">Vælg aktivt projekt</label>
      <StyledDropdown id="prop-project-choice" v-model="selected" label="Vælg aktivt projekt" :options="projectOptions" :disabled="saving" />
      <p v-if="checking" class="text-sm text-gray-medium" role="status">Kontrollerer projektlisten…</p>
      <p v-if="alreadyAdded && !success" class="text-sm text-gray-medium" role="status">Rekvisitten er allerede på projektlisten.</p>
      <p v-if="success" class="text-sm text-green-800" role="status">{{ success }}</p>
      <ProjectReservationControl v-if="selectedProp && !selectedProp.deleted && activeProjects.find((project) => project.id === selected)"
        :key="`${selected}-${selectedProp.reservation?.id ?? 'unreserved'}`" :project-id="selected" :prop-id="propId"
        :start-date="activeProjects.find((project) => project.id === selected)!.startDate"
        :end-date="activeProjects.find((project) => project.id === selected)!.endDate"
        :reservation="selectedProp.reservation" @refresh="checkList" />
      <p v-if="saveError" class="text-sm text-brand" role="alert">{{ saveError }}</p>
      <div v-if="listError" class="text-sm text-brand" role="alert">
        <p>{{ listError }}</p>
        <button type="button" class="mt-2 underline" @click="checkList">Opdatér projektlisten</button>
      </div>
      <button type="button" :disabled="!selected || checking || saving || !!listError || alreadyAdded" class="justify-self-start rounded bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-[#7d0202] disabled:cursor-not-allowed disabled:opacity-50" @click="add">{{ saving ? 'Tilføjer…' : 'Tilføj til rekvisitliste' }}</button>
    </div>
  </section>
</template>
