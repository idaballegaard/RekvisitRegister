<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import StyledDatePicker from '../StyledDatePicker.vue'
import { UnauthorizedError } from '../../services/auth.service'
import { createCurrentAssociationProject, getCurrentAssociationProject, updateCurrentAssociationProject, ProjectCreationUncertainError, ProjectUpdateUncertainError } from '../../services/project.service'

const props = defineProps<{ projectId?: string }>()
const emit = defineEmits<{ cancel: [refresh: boolean], created: [], updated: [] }>()
const router = useRouter()
const heading = ref<HTMLElement | null>(null)
const form = reactive({ name: '', description: '', startDate: '', endDate: '' })
const isSaving = ref(false)
const isLoading = ref(!!props.projectId)
const loadError = ref('')
const uncertain = ref(false)
const errorMessage = ref('')

async function loadProject(): Promise<void> {
  if (!props.projectId) return
  isLoading.value = true
  loadError.value = ''
  try {
    const project = await getCurrentAssociationProject(props.projectId)
    Object.assign(form, { name: project.name, description: project.description, startDate: project.startDate, endDate: project.endDate })
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    loadError.value = error instanceof Error ? error.message : 'Projektet kunne ikke hentes.'
  } finally {
    isLoading.value = false
  }
}

async function submit(): Promise<void> {
  if (isSaving.value || uncertain.value || isLoading.value || loadError.value) return
  if (!form.name.trim()) {
    errorMessage.value = 'Angiv et projektnavn.'
    return
  }
  if (!form.startDate || !form.endDate || form.startDate > form.endDate) {
    errorMessage.value = 'Angiv en gyldig start- og slutdato, hvor slutdatoen ikke ligger før startdatoen.'
    return
  }
  isSaving.value = true
  errorMessage.value = ''
  try {
    const input = { ...form, name: form.name.trim(), description: form.description.trim() }
    if (props.projectId) {
      await updateCurrentAssociationProject(props.projectId, input)
      emit('updated')
    } else {
      await createCurrentAssociationProject(input)
      emit('created')
    }
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    uncertain.value = error instanceof ProjectCreationUncertainError || error instanceof ProjectUpdateUncertainError
    errorMessage.value = error instanceof Error ? error.message : 'Projektet kunne ikke gemmes.'
  } finally {
    isSaving.value = false
  }
}

onMounted(() => {
  heading.value?.focus()
  void loadProject()
})
</script>

<template>
  <section class="py-10" aria-labelledby="create-project-heading">
    <button type="button" :disabled="isSaving" class="mb-8 font-semibold text-brand hover:underline disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('cancel', uncertain)">
      {{ projectId ? '← Tilbage til projekt' : '← Tilbage til projekter' }}
    </button>
    <h2 id="create-project-heading" ref="heading" tabindex="-1" class="text-xl font-bold text-brand">
      {{ projectId ? 'Redigér projekt' : 'Opret projekt' }}
    </h2>
    <p class="mt-3 text-gray-medium">Udfyld oplysningerne om foreningens projekt.</p>
    <p v-if="projectId" class="mt-2 text-sm text-gray-medium">Ændres perioden, opdateres projektets reservationer, hvis rekvisitterne er ledige i den nye periode.</p>
    <p v-if="isLoading" class="mt-6 text-gray-medium" role="status">Henter projekt…</p>
    <div v-else-if="loadError" class="mt-6 text-brand" role="alert">
      <p>{{ loadError }}</p>
      <button type="button" class="mt-3 underline" @click="loadProject">Prøv igen</button>
    </div>
    <form v-else class="mt-6 grid max-w-3xl gap-5" @submit.prevent="submit">
      <fieldset :disabled="isSaving || uncertain" class="grid gap-5">
        <div class="grid gap-2">
          <label for="project-name" class="text-base text-gray-medium">Navn</label>
          <input id="project-name" v-model="form.name" required maxlength="120"
            class="h-control rounded border border-gray-light px-3 text-base focus-visible:outline-2 focus-visible:outline-brand" />
        </div>
        <div class="grid gap-2">
          <label for="project-description" class="text-base text-gray-medium">Beskrivelse</label>
          <textarea id="project-description" v-model="form.description" maxlength="2000"
            class="min-h-24 rounded border border-gray-light p-3 text-base focus-visible:outline-2 focus-visible:outline-brand" />
        </div>
        <div class="grid grid-cols-2 gap-4 max-[540px]:grid-cols-1">
          <div class="grid gap-2">
            <label for="project-start-date" class="text-base text-gray-medium">Startdato</label>
            <StyledDatePicker id="project-start-date" v-model="form.startDate" label="Startdato" required />
          </div>
          <div class="grid gap-2">
            <label for="project-end-date" class="text-base text-gray-medium">Slutdato</label>
            <StyledDatePicker id="project-end-date" v-model="form.endDate" label="Slutdato" :min="form.startDate" required />
          </div>
        </div>
      </fieldset>
      <p v-if="errorMessage" class="text-brand" role="alert">{{ errorMessage }}</p>
      <div class="flex flex-wrap gap-3">
        <button type="submit" :disabled="isSaving || uncertain" class="action-button rounded bg-brand font-semibold text-white hover:bg-[#7d0202] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          {{ isSaving ? (projectId ? 'Gemmer…' : 'Opretter…') : (projectId ? 'Gem ændringer' : 'Opret projekt') }}
        </button>
        <button type="button" :disabled="isSaving" class="action-button rounded border border-brand font-semibold text-brand hover:bg-[#f5eded] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('cancel', uncertain)">
          Annuller
        </button>
      </div>
    </form>
  </section>
</template>
