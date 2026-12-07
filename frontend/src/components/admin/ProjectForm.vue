<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import StyledDatePicker from '../StyledDatePicker.vue'
import { UnauthorizedError } from '../../services/auth.service'
import { createCurrentAssociationProject, ProjectCreationUncertainError } from '../../services/project.service'

const emit = defineEmits<{ cancel: [refresh: boolean], created: [] }>()
const router = useRouter()
const heading = ref<HTMLElement | null>(null)
const form = reactive({ name: '', description: '', startDate: '', endDate: '' })
const isSaving = ref(false)
const uncertain = ref(false)
const errorMessage = ref('')

async function submit(): Promise<void> {
  if (isSaving.value || uncertain.value) return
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
    await createCurrentAssociationProject({ ...form, name: form.name.trim(), description: form.description.trim() })
    emit('created')
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    uncertain.value = error instanceof ProjectCreationUncertainError
    errorMessage.value = error instanceof Error ? error.message : 'Projektet kunne ikke oprettes.'
  } finally {
    isSaving.value = false
  }
}

onMounted(() => heading.value?.focus())
</script>

<template>
  <section class="py-10" aria-labelledby="create-project-heading">
    <button type="button" :disabled="isSaving" class="mb-8 font-semibold text-brand hover:underline disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('cancel', uncertain)">
      ← Tilbage til projekter
    </button>
    <h2 id="create-project-heading" ref="heading" tabindex="-1" class="text-2xl font-bold text-brand">
      Opret projekt
    </h2>
    <p class="mt-3 text-gray-medium">Udfyld oplysningerne om foreningens projekt.</p>
    <form class="mt-6 grid max-w-3xl gap-5" @submit.prevent="submit">
      <fieldset :disabled="isSaving || uncertain" class="grid gap-5">
        <div class="grid gap-2">
          <label for="project-name" class="text-base text-gray-medium">Navn</label>
          <input id="project-name" v-model="form.name" required maxlength="120"
            class="h-11 rounded border border-gray-light px-3 text-base focus-visible:outline-2 focus-visible:outline-brand" />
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
        <button type="submit" :disabled="isSaving || uncertain" class="rounded bg-brand px-5 py-3 font-semibold text-white hover:bg-[#7d0202] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          {{ isSaving ? 'Opretter…' : 'Opret projekt' }}
        </button>
        <button type="button" :disabled="isSaving" class="rounded border border-brand px-5 py-3 font-semibold text-brand hover:bg-[#f5eded] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('cancel', uncertain)">
          Annuller
        </button>
      </div>
    </form>
  </section>
</template>
