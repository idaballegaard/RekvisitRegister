<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getCurrentAssociationProps, type AssociationProp } from '../../services/association.service'
import { UnauthorizedError } from '../../services/auth.service'
import { addProjectProp, getProjectProps, type ProjectProp } from '../../services/project-prop.service'

const props = defineProps<{ projectId: string }>()
const router = useRouter()
const list = ref<ProjectProp[]>([])
const available = ref<AssociationProp[]>([])
const isLoading = ref(true)
const isSelecting = ref(false)
const isLoadingOptions = ref(false)
const isSaving = ref(false)
const selectedId = ref('')
const error = ref('')
const optionError = ref('')
const saveError = ref('')
const success = ref('')
const needsRefresh = ref(false)
const choices = computed(() => {
  const ids = new Set(list.value.map((prop) => prop.propId))
  return available.value.filter((prop) => !ids.has(prop.id))
})

async function handleError(value: unknown, fallback: string): Promise<string> {
  if (value instanceof UnauthorizedError) {
    await router.replace({ name: 'login' })
    return ''
  }
  return value instanceof Error ? value.message : fallback
}

async function loadList(): Promise<void> {
  isLoading.value = true
  error.value = ''
  try {
    list.value = await getProjectProps(props.projectId)
    if (list.value.some((prop) => prop.propId === selectedId.value)) selectedId.value = ''
    needsRefresh.value = false
    saveError.value = ''
  } catch (value) {
    error.value = await handleError(value, 'Rekvisitlisten kunne ikke hentes.')
  } finally {
    isLoading.value = false
  }
}

async function loadOptions(): Promise<void> {
  isSelecting.value = true
  isLoadingOptions.value = true
  optionError.value = ''
  success.value = ''
  try {
    available.value = await getCurrentAssociationProps()
  } catch (value) {
    optionError.value = await handleError(value, 'Foreningens rekvisitter kunne ikke hentes.')
  } finally {
    isLoadingOptions.value = false
  }
}

async function add(): Promise<void> {
  if (!selectedId.value || isSaving.value || needsRefresh.value) return
  isSaving.value = true
  saveError.value = ''
  try {
    await addProjectProp(props.projectId, selectedId.value)
    selectedId.value = ''
    isSelecting.value = false
    success.value = 'Rekvisitten er tilføjet til projektlisten.'
    await loadList()
  } catch (value) {
    needsRefresh.value = true
    saveError.value = await handleError(value, 'Rekvisitten kunne ikke tilføjes.')
  } finally {
    isSaving.value = false
  }
}

onMounted(loadList)
</script>

<template>
  <section class="mt-8 border-t border-[#e2e0e0] py-6" aria-labelledby="project-list-heading">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <h3 id="project-list-heading" class="text-xl font-bold">Rekvisitliste</h3>
      <button v-if="!isSelecting" type="button" class="rounded bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="loadOptions">+ Tilføj rekvisit</button>
    </div>
    <p class="mt-3 text-gray-medium">Listen er til planlægning og reserverer ikke rekvisitter.</p>
    <p v-if="success" class="mt-4" role="status">{{ success }}</p>
    <p v-if="isLoading" class="mt-4 text-gray-medium" role="status">Henter rekvisitliste…</p>
    <div v-else-if="error" class="mt-4 text-brand" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="mt-2 underline" @click="loadList">Prøv igen</button>
    </div>
    <p v-else-if="!list.length" class="mt-4 text-gray-medium">Der er endnu ingen rekvisitter på projektlisten.</p>
    <ul v-else class="mt-4">
      <li v-for="prop in list" :key="prop.propId" class="flex flex-wrap gap-2 border-b border-[#e2e0e0] py-3">
        <span class="break-words font-semibold">{{ prop.name }}</span>
        <span v-if="prop.deleted" class="text-gray-medium">(slettet rekvisit)</span>
      </li>
    </ul>
    <div v-if="isSelecting" class="mt-6 grid max-w-xl gap-3">
      <p v-if="isLoadingOptions" role="status">Henter foreningens rekvisitter…</p>
      <div v-else-if="optionError" class="text-brand" role="alert">
        <p>{{ optionError }}</p>
        <button type="button" class="mt-2 underline" @click="loadOptions">Prøv igen</button>
      </div>
      <template v-else>
        <label for="project-prop-choice" class="text-gray-medium">Vælg en af foreningens rekvisitter</label>
        <select id="project-prop-choice" v-model="selectedId" :disabled="isSaving || needsRefresh || isLoading || !!error" class="h-11 rounded border border-gray-light bg-white px-3 focus-visible:outline-2 focus-visible:outline-brand">
          <option value="" disabled>Vælg rekvisit</option>
          <option v-for="prop in choices" :key="prop.id" :value="prop.id">{{ prop.name }}</option>
        </select>
        <p v-if="!choices.length" class="text-gray-medium">Der er ingen flere rekvisitter at tilføje.</p>
      </template>
      <p v-if="saveError" class="text-brand" role="alert">{{ saveError }}</p>
      <button v-if="needsRefresh" type="button" class="justify-self-start text-brand underline" @click="loadList">Opdatér rekvisitlisten</button>
      <div class="flex flex-wrap gap-3">
        <button v-if="!optionError && !isLoadingOptions" type="button" :disabled="!choices.some((prop) => prop.id === selectedId) || isSaving || needsRefresh || isLoading || !!error" class="rounded bg-brand px-4 py-2 font-semibold text-white disabled:opacity-50" @click="add">{{ isSaving ? 'Tilføjer…' : 'Tilføj til projekt' }}</button>
        <button type="button" :disabled="isSaving" class="rounded border border-brand px-4 py-2 font-semibold text-brand disabled:opacity-50" @click="isSelecting = false">Annuller</button>
      </div>
    </div>
  </section>
</template>
